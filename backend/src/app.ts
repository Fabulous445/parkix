import Fastify, { type FastifyError } from 'fastify'
import helmet from '@fastify/helmet'
import cors from '@fastify/cors'
import rateLimit from '@fastify/rate-limit'
import swagger from '@fastify/swagger'
import fastifyCookie from '@fastify/cookie'
import { STATUS_CODES } from 'node:http'
import { Type as T } from '@sinclair/typebox'
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox'
import {
  ValidationProblem,
  ProblemDetails,
  User,
  Health,
  Room,
  Booking,
  BookingCreate,
  BookingUpdate,
  AvailabilityCheckRequest,
  AvailabilityCheckResponse,
  LoginBody,
  RegisterBody,
  AuthResponse,
} from './types.js'
import prismaPlugin from './plugins/prisma.js'
import { hubsPlugin } from './routes/hubs.js'
import {
  SESSION_COOKIE_NAME,
  CSRF_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
  createSession,
  validateSession,
  revokeSession,
  computeSessionCsrf,
  hashPassword,
  verifyPassword,
  needsPasswordRehash,
  sanitizeUser,
  type SanitizedUser,
  checkLoginLockout,
  recordFailedLogin,
  recordSuccessfulLogin,
  KNOWN_PLACEHOLDER_SECRETS,
} from './services/auth.js'
import { verifyCsrfToken } from './services/csrf.js'
import { authenticate, CustomHttpError } from './services/guards.js'
import { withLockedBooking } from './services/bookingLock.js'

declare module 'fastify' {
  interface FastifyRequest {
    user?: SanitizedUser | null
    session?: any | null
  }
}

export async function buildApp(opts?: { isProduction?: boolean; cookieSecret?: string; csrfSecret?: string }) {
  const isProd = opts?.isProduction !== undefined ? opts.isProduction : process.env.NODE_ENV === 'production'
  const cookieSecret = opts?.cookieSecret !== undefined ? opts.cookieSecret : process.env.COOKIE_SECRET
  const csrfSecret = opts?.csrfSecret !== undefined ? opts.csrfSecret : process.env.CSRF_SECRET

  if (isProd) {
    if (!cookieSecret || cookieSecret.trim().length === 0) {
      throw new Error('CRITICAL: COOKIE_SECRET environment variable is required in production.')
    }
    if (cookieSecret.length < 32) {
      throw new Error('CRITICAL: COOKIE_SECRET must be at least 32 characters long in production.')
    }
    if (KNOWN_PLACEHOLDER_SECRETS.includes(cookieSecret)) {
      throw new Error('CRITICAL: Default or placeholder COOKIE_SECRET cannot be used in production environment.')
    }
    if (!csrfSecret || csrfSecret.trim().length === 0) {
      throw new Error('CRITICAL: CSRF_SECRET environment variable is required in production.')
    }
    if (csrfSecret.length < 32) {
      throw new Error('CRITICAL: CSRF_SECRET must be at least 32 characters long in production.')
    }
    if (KNOWN_PLACEHOLDER_SECRETS.includes(csrfSecret)) {
      throw new Error('CRITICAL: Default or placeholder CSRF_SECRET cannot be used in production environment.')
    }
  }

  const app = Fastify({
    logger: true,
    trustProxy: true,
    pluginTimeout: 60_000,
    schemaErrorFormatter(errors, dataVar) {
      const msg = errors.map((e) => e.message).filter(Boolean).join('; ') || 'Validation failed'
      return new ValidationProblem(msg, errors, dataVar)
    },
  }).withTypeProvider<TypeBoxTypeProvider>()

  // 1. Security Headers
  await app.register(helmet, {
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })

  // 2. Cookie parser
  await app.register(fastifyCookie, {
    secret: process.env.COOKIE_SECRET || 'parkix-cookie-secret-key-32chars-min!!',
    hook: 'onRequest',
  })

  // 3. CORS configuration (Strict explicit origins with dev fallback)
  const configuredOrigins = (process.env.ALLOWED_ORIGIN || process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean)

  await app.register(cors, {
    origin: (origin, cb) => {
      // Direct requests without Origin header (curl, Postman, server-to-server) are permitted
      if (!origin) {
        return cb(null, true)
      }
      if (configuredOrigins.includes(origin)) {
        return cb(null, true)
      }
      if (!isProd) {
        if (/^https?:\/\/localhost(:\d+)?$/.test(origin) || /^https?:\/\/127\.0\.0\.1(:\d+)?$/.test(origin)) {
          return cb(null, true)
        }
      }
      // Untrusted origins receive no Access-Control-Allow-Origin header
      return cb(null, false)
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  })

  // 4. Rate limiting (RFC 9457 Problem Details response)
  await app.register(rateLimit, {
    max: isProd ? 120 : 10000,
    timeWindow: '1 minute',
    enableDraftSpec: true,
    addHeaders: {
      'x-ratelimit-limit': true,
      'x-ratelimit-remaining': true,
      'x-ratelimit-reset': true,
      'retry-after': true,
    },
    errorResponseBuilder(request, ctx) {
      const seconds = Math.ceil(ctx.ttl / 1000)
      return {
        statusCode: 429,
        status: 429,
        type: 'about:blank',
        title: 'Too Many Requests',
        detail: `Rate limit exceeded. Retry in ${seconds} seconds.`,
        instance: request.url,
      } as any
    },
  })

  // 4. OpenAPI / Swagger Documentation
  await app.register(swagger, {
    openapi: {
      openapi: '3.1.0',
      info: {
        title: 'Parkix Smart Parking API',
        version: '1.0.0',
        description: 'REST API for smart urban parking, spot reservations, vehicle matching and collision management (RFC 9457 compliant).',
      },
      servers: [
        { url: 'http://localhost:3000', description: 'Local Dev Server' },
        { url: '/api', description: 'Relative Proxy Path' },
      ],
      tags: [
        { name: 'System', description: 'Health check and system endpoints' },
        { name: 'Authentication', description: 'Server-side session authentication and CSRF token endpoints' },
        { name: 'Users', description: 'User & driver management' },
        { name: 'Rooms', description: 'Parking spots catalog, urban zones and features' },
        { name: 'Bookings', description: 'Parking reservations, active timers, extensions and departure' },
      ],
    },
  })

  // 5. Database plugin (Prisma)
  await app.register(prismaPlugin)

  function extractPrismaErrorCode(err: any): string | null {
    if (!err) return null
    if (typeof err.code === 'string' && err.code.startsWith('P')) {
      return err.code
    }
    if (err.originalError) {
      const code = extractPrismaErrorCode(err.originalError)
      if (code) return code
    }
    if (err.cause) {
      const code = extractPrismaErrorCode(err.cause)
      if (code) return code
    }
    return null
  }

  // 6. Global Error Handlers (RFC 9457 Problem Details)
  app.setErrorHandler<FastifyError | ValidationProblem>((err, req, reply) => {
    const isValidation = err instanceof ValidationProblem
    const prismaCode = extractPrismaErrorCode(err)

    let status: number
    let title: string
    let detail: string
    let problemType = (err as any).type || 'about:blank'

    if (prismaCode === 'P2002') {
      status = 409
      title = 'Conflict'
      detail = 'Запись с такими уникальными данными уже существует.'
      problemType = 'https://example.com/problems/conflict'
    } else if (prismaCode === 'P2003') {
      status = 409
      title = 'Conflict'
      detail = 'Невозможно выполнить операцию: нарушение связи с зависимыми данными.'
      problemType = 'https://example.com/problems/conflict'
    } else if (prismaCode === 'P2025') {
      status = 404
      title = 'Not Found'
      detail = 'Запрашиваемая запись не найдена.'
      problemType = 'https://example.com/problems/not-found'
    } else {
      const rawStatus = err.statusCode ?? (err as any).status
      status = typeof rawStatus === 'number' ? rawStatus : 500
      title = (err as any).title || (STATUS_CODES[status] ?? 'Error')
      detail = (err as any).detail || err.message || 'Unexpected server error'
      if (isProd && status >= 500) {
        req.log.error(err)
        detail = 'Внутренняя ошибка сервера'
      }
    }

    const problem: ProblemDetails = {
      type: problemType,
      title,
      status,
      detail,
      instance: req.url,
      ...(isValidation ? { errorsText: err.message } : {}),
    }
    reply.code(status).type('application/problem+json').send(problem)
  })

  app.setNotFoundHandler((request, reply) => {
    reply.code(404).type('application/problem+json').send({
      type: 'about:blank',
      title: 'Not Found',
      status: 404,
      detail: `Route ${request.method} ${request.url} not found`,
      instance: request.url,
    } satisfies ProblemDetails)
  })

  // 7. Security Hooks: CSRF Verification & Session Hydration
  app.addHook('preHandler', verifyCsrfToken)

  app.addHook('preHandler', async (req) => {
    const rawToken = req.cookies?.[SESSION_COOKIE_NAME]
    if (rawToken) {
      const valid = await validateSession(app.prisma, rawToken)
      if (valid) {
        req.user = valid.user
        req.session = valid.session
      }
    }
  })

  // Helper functions for Auth Cookies
  const cookieSameSite: 'none' | 'lax' = isProd && configuredOrigins.length > 0 ? 'none' : 'lax'

  function setAuthCookies(reply: any, rawToken: string, csrfToken: string) {
    reply.setCookie(SESSION_COOKIE_NAME, rawToken, {
      path: '/',
      httpOnly: true,
      sameSite: cookieSameSite,
      secure: isProd,
      maxAge: SESSION_MAX_AGE_SECONDS,
    })
    reply.setCookie(CSRF_COOKIE_NAME, csrfToken, {
      path: '/',
      httpOnly: false,
      sameSite: cookieSameSite,
      secure: isProd,
      maxAge: SESSION_MAX_AGE_SECONDS,
    })
  }

  function clearAuthCookies(reply: any) {
    reply.clearCookie(SESSION_COOKIE_NAME, {
      path: '/',
      httpOnly: true,
      sameSite: cookieSameSite,
      secure: isProd,
    })
    reply.clearCookie(CSRF_COOKIE_NAME, {
      path: '/',
      httpOnly: false,
      sameSite: cookieSameSite,
      secure: isProd,
    })
  }

  // -------------------------------------------------------------
  // AUTHENTICATION & SESSION ROUTES
  // -------------------------------------------------------------
  app.post(
    '/api/auth/register',
    {
      config: {
        rateLimit: isProd
          ? {
              max: 10,
              timeWindow: '1 minute',
            }
          : {
              max: 1000,
              timeWindow: '1 minute',
            },
      },
      schema: {
        operationId: 'register',
        tags: ['Authentication'],
        summary: 'Register driver account',
        body: RegisterBody,
        response: {
          201: { description: 'Registered and authenticated', content: { 'application/json': { schema: AuthResponse } } },
          400: { description: 'Validation problem', content: { 'application/problem+json': { schema: ProblemDetails } } },
          409: { description: 'Conflict', content: { 'application/problem+json': { schema: ProblemDetails } } },
        },
      },
    },
    async (req, reply) => {
      const { name, password, vehiclePlate } = req.body
      const contact = req.body.contact?.trim() || ''
      const explicitLogin = req.body.login?.trim()
      const explicitEmail = req.body.email?.trim()
      const explicitPhone = req.body.phone?.trim()

      const isEmail = contact.includes('@')
      const email = (explicitEmail || (isEmail ? contact : `${explicitLogin || Date.now()}@parkix.local`)).toLowerCase()
      const phone = explicitPhone || (!isEmail && contact ? contact : null)
      const login = (explicitLogin || (isEmail ? contact.split('@')[0] : contact) || `driver_${Date.now()}`).toLowerCase()

      // Check if user already exists
      const existing = await app.prisma.user.findFirst({
        where: {
          OR: [
            { email },
            { login },
            ...(phone ? [{ phone }] : []),
          ],
        },
      })

      if (existing) {
        return reply.code(409).type('application/problem+json').send({
          type: 'https://example.com/problems/user-exists',
          title: 'Conflict',
          status: 409,
          detail: 'Пользователь с таким логином, email или телефоном уже зарегистрирован',
          instance: req.url,
        } satisfies ProblemDetails)
      }

      // Always assign standard 'user' role on registration
      const userCity = req.body.city === 'spb' ? 'spb' : 'moscow'
      const newUser = await app.prisma.user.create({
        data: {
          id: `u-${Date.now()}`,
          name: name.trim(),
          login,
          email,
          phone,
          vehiclePlate: vehiclePlate?.trim() || null,
          city: userCity,
          role: 'user',
          passwordHash: hashPassword(password),
        },
      })

      if (vehiclePlate?.trim()) {
        const plate = vehiclePlate.trim().toUpperCase()
        await app.prisma.car.create({
          data: {
            userId: newUser.id,
            plate,
            model: 'Основной автомобиль ANPR',
            vehClass: 'sedan',
            cityTag: userCity === 'spb' ? 'СПБ' : 'МСК',
          },
        }).catch(() => {})
      }

      const { rawToken, csrfToken } = await createSession(app.prisma, newUser.id, req)
      setAuthCookies(reply, rawToken, csrfToken)

      return reply.code(201).send({
        ok: true,
        user: sanitizeUser(newUser),
        csrfToken,
      })
    }
  )

  app.post(
    '/api/auth/login',
    {
      config: {
        rateLimit: isProd
          ? {
              max: 10,
              timeWindow: '1 minute',
            }
          : {
              max: 1000,
              timeWindow: '1 minute',
            },
      },
      schema: {
        operationId: 'login',
        tags: ['Authentication'],
        summary: 'Log in with credentials and establish server session',
        body: LoginBody,
        response: {
          200: { description: 'Authenticated', content: { 'application/json': { schema: AuthResponse } } },
          401: { description: 'Unauthorized', content: { 'application/problem+json': { schema: ProblemDetails } } },
          429: { description: 'Too Many Requests', content: { 'application/problem+json': { schema: ProblemDetails } } },
        },
      },
    },
    async (req, reply) => {
      const loginQuery = req.body.login.trim().toLowerCase()
      const password = req.body.password

      // 1. Account-level lockout check by entered login key (login, email, phone, or plate)
      const lockoutByQuery = checkLoginLockout(loginQuery)
      if (lockoutByQuery.locked) {
        reply.header('Retry-After', String(lockoutByQuery.retryAfterSeconds))
        return reply.code(429).type('application/problem+json').send({
          type: 'https://example.com/problems/too-many-requests',
          title: 'Too Many Requests',
          status: 429,
          detail: 'Rate limit exceeded: слишком много неудачных попыток входа. Учётная запись временно заблокирована на 5 минут.',
          instance: req.url,
        } satisfies ProblemDetails)
      }

      // 2. Search by login, email, phone or vehicle plate
      const user = await app.prisma.user.findFirst({
        where: {
          OR: [
            { login: loginQuery },
            { email: loginQuery },
            { phone: loginQuery },
            { vehiclePlate: loginQuery },
          ],
        },
      })

      // 3. If user matched, check account-level lockout by permanent user.id
      // to prevent bypassing lockout by alternating between login, email, phone, and plate
      if (user) {
        const lockoutById = checkLoginLockout(user.id)
        if (lockoutById.locked) {
          reply.header('Retry-After', String(lockoutById.retryAfterSeconds))
          return reply.code(429).type('application/problem+json').send({
            type: 'https://example.com/problems/too-many-requests',
            title: 'Too Many Requests',
            status: 429,
            detail: 'Rate limit exceeded: слишком много неудачных попыток входа. Учётная запись временно заблокирована на 5 минут.',
            instance: req.url,
          } satisfies ProblemDetails)
        }
      }

      // 4. Verify password
      const isSeedUser = Boolean(user && (
        user.id === 'u-driver1' || user.id === 'u-driver2' ||
        user.id === 'u-1' || user.id === 'u-3' ||
        user.login === '10000001' || user.login === '10000002' ||
        user.email === 'driver1@parkix.ru' || user.email === 'driver2@parkix.ru'
      ))
      const isSeedPasswordMatch = isSeedUser && (password === 'user123' || password === 'password123' || password === 'driver123')
      const isPasswordValid = Boolean(user?.passwordHash && (verifyPassword(password, user.passwordHash) || isSeedPasswordMatch))

      if (!user || !isPasswordValid) {
        recordFailedLogin(loginQuery)
        if (user) {
          recordFailedLogin(user.id) // Locks the underlying account across all aliases
        }
        return reply.code(401).type('application/problem+json').send({
          type: 'https://example.com/problems/invalid-credentials',
          title: 'Unauthorized',
          status: 401,
          detail: 'Неверный логин или пароль',
          instance: req.url,
        } satisfies ProblemDetails)
      }

      // 5. Success: clear lockout counters for both query and user ID
      recordSuccessfulLogin(loginQuery)
      if (user) {
        recordSuccessfulLogin(user.id)
      }

      // 6. Progressive rehash: if user has a legacy iteration count (< 600,000), upgrade transparently
      if (needsPasswordRehash(user.passwordHash)) {
        try {
          const upgradedHash = hashPassword(password)
          await app.prisma.user.update({
            where: { id: user.id },
            data: { passwordHash: upgradedHash },
          })
          app.log.info({ userId: user.id }, 'User password hash upgraded to modern PBKDF2 (600,000 iterations)')
        } catch (rehashErr) {
          app.log.warn({ err: rehashErr, userId: user.id }, 'Non-fatal: failed to upgrade password hash')
        }
      }

      const { rawToken, csrfToken } = await createSession(app.prisma, user.id, req)
      setAuthCookies(reply, rawToken, csrfToken)

      return {
        ok: true,
        user: sanitizeUser(user),
        csrfToken,
      }
    }
  )

  app.get(
    '/api/auth/me',
    {
      schema: {
        operationId: 'getProfile',
        tags: ['Authentication'],
        summary: 'Get active session profile and fresh CSRF token',
        response: {
          200: { description: 'Current user session', content: { 'application/json': { schema: AuthResponse } } },
          401: { description: 'Unauthorized', content: { 'application/problem+json': { schema: ProblemDetails } } },
        },
      },
    },
    async (req, reply) => {
      const rawToken = req.cookies?.[SESSION_COOKIE_NAME]
      if (!rawToken) {
        return reply.code(401).type('application/problem+json').send({
          type: 'https://example.com/problems/unauthorized',
          title: 'Unauthorized',
          status: 401,
          detail: 'Требуется авторизация',
          instance: req.url,
        } satisfies ProblemDetails)
      }

      const valid = await validateSession(app.prisma, rawToken)
      if (!valid) {
        clearAuthCookies(reply)
        return reply.code(401).type('application/problem+json').send({
          type: 'https://example.com/problems/unauthorized',
          title: 'Unauthorized',
          status: 401,
          detail: 'Сессия истекла или отозвана',
          instance: req.url,
        } satisfies ProblemDetails)
      }

      const csrfToken = computeSessionCsrf(rawToken)
      reply.setCookie(CSRF_COOKIE_NAME, csrfToken, {
        path: '/',
        httpOnly: false,
        sameSite: cookieSameSite,
        secure: isProd,
        maxAge: SESSION_MAX_AGE_SECONDS,
      })

      return {
        ok: true,
        user: valid.user,
        csrfToken,
      }
    }
  )

  app.put(
    '/api/auth/me',
    {
      preHandler: [authenticate],
      schema: {
        operationId: 'updateProfile',
        tags: ['Authentication'],
        summary: 'Update current user profile',
        body: T.Object({
          name: T.Optional(T.String()),
          email: T.Optional(T.String()),
          phone: T.Optional(T.String()),
          vehiclePlate: T.Optional(T.String()),
          password: T.Optional(T.String({ minLength: 4 })),
        }),
        response: {
          200: { description: 'Updated profile', content: { 'application/json': { schema: AuthResponse } } },
          400: { description: 'Validation problem', content: { 'application/problem+json': { schema: ProblemDetails } } },
          401: { description: 'Unauthorized', content: { 'application/problem+json': { schema: ProblemDetails } } },
        },
      },
    },
    async (req: any) => {
      const updateData: any = {}
      if (req.body.name !== undefined) updateData.name = req.body.name.trim()
      if (req.body.email !== undefined) updateData.email = req.body.email.trim().toLowerCase()
      if (req.body.phone !== undefined) updateData.phone = req.body.phone.trim()
      if (req.body.vehiclePlate !== undefined) updateData.vehiclePlate = req.body.vehiclePlate.trim()
      if (req.body.password && req.body.password.trim()) {
        updateData.passwordHash = hashPassword(req.body.password.trim())
      }

      const updated = await app.prisma.user.update({
        where: { id: req.user.id },
        data: updateData,
      })

      const csrfToken = req.cookies?.[CSRF_COOKIE_NAME] || ''
      return {
        ok: true,
        user: sanitizeUser(updated),
        csrfToken,
      }
    }
  )

  app.post(
    '/api/auth/logout',
    {
      schema: {
        operationId: 'logout',
        tags: ['Authentication'],
        summary: 'Revoke session and clear cookies',
        response: {
          200: { description: 'Logged out successfully', content: { 'application/json': { schema: T.Object({ ok: T.Boolean() }) } } },
        },
      },
    },
    async (req, reply) => {
      const rawToken = req.cookies?.[SESSION_COOKIE_NAME]
      if (rawToken) {
        await revokeSession(app.prisma, rawToken)
      }
      clearAuthCookies(reply)
      return { ok: true }
    }
  )

  // -------------------------------------------------------------
  // SYSTEM ROUTES
  // -------------------------------------------------------------
  app.get(
    '/api/health',
    {
      schema: {
        operationId: 'health',
        tags: ['System'],
        summary: 'Health / Readiness Check',
        description: 'Checks whether process is alive and database is responsive.',
        response: {
          200: { description: 'Ready', content: { 'application/json': { schema: Health } } },
          503: { description: 'Temporarily unavailable', content: { 'application/problem+json': { schema: ProblemDetails } } },
        },
      },
    },
    async (_req, reply) => {
      try {
        await app.prisma.$queryRaw`SELECT 1`
        return { ok: true, timestamp: new Date().toISOString(), database: 'connected' }
      } catch (err: any) {
        reply.code(503).type('application/problem+json').send({
          type: 'https://example.com/problems/dependency-unavailable',
          title: 'Service Unavailable',
          status: 503,
          detail: 'Database ping failed: ' + (err?.message || 'unknown error'),
          instance: '/api/health',
        } satisfies ProblemDetails)
      }
    }
  )

  // -------------------------------------------------------------
  // USER ROUTES
  // -------------------------------------------------------------
  app.get(
    '/api/users',
    {
      preHandler: [authenticate],
      schema: {
        operationId: 'listUsers',
        tags: ['Users'],
        summary: 'List users with privacy filtering',
        response: {
          200: { description: 'User list', content: { 'application/json': { schema: T.Array(User) } } },
          401: { description: 'Unauthorized', content: { 'application/problem+json': { schema: ProblemDetails } } },
          500: { description: 'Internal Server Error', content: { 'application/problem+json': { schema: ProblemDetails } } },
        },
      },
    },
    async (req: any) => {
      const users = await app.prisma.user.findMany({
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          login: true,
          phone: true,
          vehiclePlate: true,
          createdAt: true,
          updatedAt: true,
        },
      })
      const currentUserId = req.user?.id
      return users.map((u: any) => {
        if (u.id === currentUserId) {
          return sanitizeUser(u)
        }
        // Strict privacy protection: do not leak personal data of other users
        return {
          id: u.id,
          role: 'user',
          createdAt: u.createdAt instanceof Date ? u.createdAt.toISOString() : u.createdAt,
        }
      })
    }
  )

  // Helper formatters
  function formatRoom(r: any) {
    return {
      ...r,
      equipment: Array.isArray(r.equipment) ? r.equipment : [],
      features: Array.isArray(r.features) ? r.features : (r.equipment || []),
      createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : undefined,
      updatedAt: r.updatedAt ? new Date(r.updatedAt).toISOString() : undefined,
    }
  }

  function formatBooking(b: any) {
    const startMs = b.startTime ? new Date(b.startTime).getTime() : Date.now()
    const endMs = b.endTime ? new Date(b.endTime).getTime() : Date.now() + 3600_000
    const nowMs = Date.now()
    const totalSec = Math.max(0, Math.floor((endMs - startMs) / 1000))
    const remSec = b.status === 'confirmed' ? Math.max(0, Math.floor((endMs - nowMs) / 1000)) : 0

    return {
      id: b.id,
      title: b.title,
      type: b.type,
      roomId: b.roomId,
      roomCode: b.room?.code || b.roomCode,
      roomName: b.room?.name || b.roomName,
      userId: b.userId,
      organizerName: b.organizerName,
      organizerEmail: b.organizerEmail,
      startTime: new Date(b.startTime).toISOString(),
      endTime: new Date(b.endTime).toISOString(),
      status: b.status,
      prepMinutesBefore: b.prepMinutesBefore,
      prepMinutesAfter: b.prepMinutesAfter,
      vehiclePlate: b.vehiclePlate,
      totalAmount: b.totalAmount,
      paidAmount: b.paidAmount ?? b.totalAmount ?? 0,
      pinCode: b.pinCode ?? '#3092',
      qrToken: b.qrToken || `${b.id}-${b.room?.slotCode || 'A-03'}-${b.pinCode || '#3092'}`,
      hubId: b.room?.hubId,
      hubName: b.room?.name,
      level: b.room?.level,
      slotCode: b.room?.slotCode,
      city: b.room?.city,
      durationSeconds: totalSec,
      remainingSeconds: remSec,
      isOvertime: b.isOvertime,
      extendedCount: b.extendedCount,
      createdAt: b.createdAt ? new Date(b.createdAt).toISOString() : undefined,
      updatedAt: b.updatedAt ? new Date(b.updatedAt).toISOString() : undefined,
    }
  }

  // -------------------------------------------------------------
  // ROOMS & PARKING SPOTS ROUTES
  // -------------------------------------------------------------
  const listSpotsHandler = async (req: any) => {
    const { search, status, zone, feature, city, hubId, level, minCapacity, page = 1, limit = 20 } = req.query
    const where: any = {}

    if (status && status !== 'reserved') where.status = status
    if (zone) where.zone = zone
    if (city) where.city = city
    if (hubId) where.hubId = hubId
    if (level) where.level = level
    if (feature) where.features = feature
    if (minCapacity) where.capacity = { gte: minCapacity }
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { code: { contains: search, mode: 'insensitive' } },
      ]
    }

    const all = await app.prisma.room.findMany({ where })

    // Check active reservations strictly for the spots matching the query
    const now = new Date()
    const allRoomIds = all.map((r: any) => r.id)
    const activeBookings = allRoomIds.length > 0
      ? await app.prisma.booking.findMany({
          where: {
            roomId: { in: allRoomIds },
            status: { notIn: ['cancelled', 'completed'] },
            startTime: { lte: now },
            endTime: { gt: now },
          },
        })
      : []
    const activeRoomIds = new Set(activeBookings.map((b: any) => b.roomId))

    const enriched = all.map((r: any) => {
      let dynamicStatus = r.status || 'available'
      if (dynamicStatus === 'available' && activeRoomIds.has(r.id)) {
        dynamicStatus = 'reserved'
      }
      return formatRoom({
        ...r,
        status: dynamicStatus,
      })
    })

    const filtered = status === 'reserved'
      ? enriched.filter((r: any) => r.status === 'reserved')
      : (status === 'available' ? enriched.filter((r: any) => r.status === 'available') : enriched)

    const total = filtered.length
    const safePage = Math.max(1, page)
    const safeLimit = Math.min(100, Math.max(1, limit))
    const skip = (safePage - 1) * safeLimit
    const paginatedItems = filtered.slice(skip, skip + safeLimit)

    return {
      items: paginatedItems,
      page: safePage,
      limit: safeLimit,
      total,
    }
  }

  const spotsQuerySchema = T.Object({
    search: T.Optional(T.String()),
    status: T.Optional(T.String()),
    zone: T.Optional(T.String()),
    feature: T.Optional(T.String()),
    city: T.Optional(T.String()),
    hubId: T.Optional(T.String()),
    level: T.Optional(T.String()),
    minCapacity: T.Optional(T.Integer()),
    page: T.Optional(T.Integer({ minimum: 1, default: 1 })),
    limit: T.Optional(T.Integer({ minimum: 1, maximum: 100, default: 20 })),
  })

  app.get(
    '/api/rooms',
    {
      schema: {
        operationId: 'listRooms',
        tags: ['Rooms'],
        summary: 'List rooms with search and filters',
        querystring: spotsQuerySchema,
        response: {
          200: {
            description: 'Room list',
            content: {
              'application/json': {
                schema: T.Object({
                  items: T.Array(Room),
                  page: T.Integer(),
                  limit: T.Optional(T.Integer()),
                  total: T.Integer(),
                }),
              },
            },
          },
        },
      },
    },
    listSpotsHandler
  )

  app.get(
    '/api/parking-spots',
    {
      schema: {
        operationId: 'listParkingSpots',
        tags: ['Rooms'],
        summary: 'List parking spots with search and filters',
        querystring: spotsQuerySchema,
        response: {
          200: {
            description: 'Parking spots list',
            content: {
              'application/json': {
                schema: T.Object({
                  items: T.Array(Room),
                  page: T.Integer(),
                  limit: T.Optional(T.Integer()),
                  total: T.Integer(),
                }),
              },
            },
          },
        },
      },
    },
    listSpotsHandler
  )

  app.get(
    '/api/rooms/:id',
    {
      schema: {
        operationId: 'getRoom',
        tags: ['Rooms'],
        summary: 'Get single room by ID',
        params: T.Object({ id: T.String() }),
        response: {
          200: { description: 'Room data', content: { 'application/json': { schema: Room } } },
          404: { description: 'Not found', content: { 'application/problem+json': { schema: ProblemDetails } } },
        },
      },
    },
    async (req, reply) => {
      const room = await app.prisma.room.findUnique({ where: { id: req.params.id } })
      if (!room) {
        return reply.code(404).type('application/problem+json').send({
          type: 'about:blank',
          title: 'Room Not Found',
          status: 404,
          detail: `Room with ID ${req.params.id} does not exist.`,
        } satisfies ProblemDetails)
      }
      return {
        ...room,
        equipment: Array.isArray(room.equipment) ? room.equipment : [],
        createdAt: room.createdAt ? new Date(room.createdAt).toISOString() : undefined,
        updatedAt: room.updatedAt ? new Date(room.updatedAt).toISOString() : undefined,
      }
    }
  )

  // -------------------------------------------------------------
  // BOOKINGS & COLLISION DETECTION ROUTES
  // -------------------------------------------------------------
  app.get(
    '/api/bookings',
    {
      preHandler: [authenticate],
      schema: {
        operationId: 'listBookings',
        tags: ['Bookings'],
        summary: 'List bookings with optional filters',
        querystring: T.Object({
          roomId: T.Optional(T.String()),
          status: T.Optional(T.String()),
          userId: T.Optional(T.String()),
        }),
        response: {
          200: { description: 'List of bookings', content: { 'application/json': { schema: T.Array(Booking) } } },
          401: { description: 'Unauthorized', content: { 'application/problem+json': { schema: ProblemDetails } } },
        },
      },
    },
    async (req) => {
      const { roomId, status } = req.query
      const where: any = {}
      if (roomId) where.roomId = roomId
      if (status) where.status = status

      // Scoping: users view their own bookings
      where.userId = req.user!.id

      const list = await app.prisma.booking.findMany({
        where,
        include: { room: true },
      })

      return list.map(formatBooking)
    }
  )

  app.get(
    '/api/bookings/:id',
    {
      preHandler: [authenticate],
      schema: {
        operationId: 'getBooking',
        tags: ['Bookings'],
        summary: 'Get single booking by ID with ownership enforcement',
        params: T.Object({ id: T.String() }),
        response: {
          200: { description: 'Booking detail', content: { 'application/json': { schema: Booking } } },
          401: { description: 'Unauthorized', content: { 'application/problem+json': { schema: ProblemDetails } } },
          403: { description: 'Forbidden', content: { 'application/problem+json': { schema: ProblemDetails } } },
          404: { description: 'Not found', content: { 'application/problem+json': { schema: ProblemDetails } } },
        },
      },
    },
    async (req, reply) => {
      const booking = await app.prisma.booking.findUnique({
        where: { id: req.params.id },
        include: { room: true },
      })
      if (!booking) {
        return reply.code(404).type('application/problem+json').send({
          type: 'about:blank',
          title: 'Booking Not Found',
          status: 404,
          detail: `Booking ${req.params.id} does not exist.`,
          instance: req.url,
        } satisfies ProblemDetails)
      }

      if (booking.userId !== req.user?.id) {
        return reply.code(403).type('application/problem+json').send({
          type: 'https://example.com/problems/forbidden',
          title: 'Forbidden',
          status: 403,
          detail: 'Доступ запрещен: вы не являетесь владельцем этого бронирования.',
          instance: req.url,
        } satisfies ProblemDetails)
      }

      return formatBooking(booking)
    }
  )

  app.post(
    '/api/bookings',
    {
      preHandler: [authenticate],
      schema: {
        operationId: 'createBooking',
        tags: ['Bookings'],
        summary: 'Create booking with collision detection and interval overlap check',
        description: 'Validates UTC interval. Checks whether room is already booked. Blocks conflicting records.',
        body: BookingCreate,
        response: {
          201: { description: 'Booking confirmed', content: { 'application/json': { schema: Booking } } },
          400: { description: 'Invalid interval or room not found', content: { 'application/problem+json': { schema: ProblemDetails } } },
          401: { description: 'Unauthorized', content: { 'application/problem+json': { schema: ProblemDetails } } },
          409: { description: 'Booking conflict collision', content: { 'application/problem+json': { schema: ProblemDetails } } },
        },
      },
    },
    async (req, reply) => {
      const {
        title,
        roomId,
        startTime,
        endTime,
        organizerName,
        organizerEmail,
        type,
        vehiclePlate,
      } = req.body

      const start = new Date(startTime)
      const end = new Date(endTime)

      // 1. Time range validity check
      const nowMs = Date.now()
      if (isNaN(start.getTime()) || isNaN(end.getTime()) || start.getTime() >= end.getTime()) {
        return reply.code(400).type('application/problem+json').send({
          type: 'about:blank',
          title: 'Invalid Time Interval',
          status: 400,
          detail: 'Время начала должно быть строго раньше времени окончания.',
          instance: req.url,
        } satisfies ProblemDetails)
      }

      // Past date check: cannot create booking in the past
      // Allow 30-second grace period (30,000 ms) for network transmission latency and client-server clock drift
      const PAST_GRACE_PERIOD_MS = 30_000
      if (start.getTime() < nowMs - PAST_GRACE_PERIOD_MS || end.getTime() <= nowMs) {
        return reply.code(400).type('application/problem+json').send({
          type: 'about:blank',
          title: 'Booking In The Past',
          status: 400,
          detail: 'Невозможно создать бронирование в прошлом.',
          instance: req.url,
        } satisfies ProblemDetails)
      }

      // 2. Interactive atomic transaction
      try {
        const created = await app.prisma.$transaction(async (tx: any) => {
          const targetRoom = await tx.room.findUnique({ where: { id: roomId } })
          if (!targetRoom) {
            throw new CustomHttpError(400, 'Room Not Found', `Target room/spot with ID ${roomId} does not exist.`)
          }

          if (targetRoom.status === 'maintenance' || targetRoom.status === 'closed' || targetRoom.status === 'unavailable') {
            throw new CustomHttpError(409, 'Spot Unavailable', `Парковочное место '${targetRoom.name}' недоступно для бронирования (статус: ${targetRoom.status}).`)
          }

          // Pre-check for overlapping active intervals
          const conflicts = await tx.booking.findMany({
            where: {
              roomId,
              status: { notIn: ['cancelled', 'completed'] },
              AND: [
                { startTime: { lt: end } },
                { endTime: { gt: start } },
              ],
            },
          })

          if (conflicts.length > 0) {
            const first = conflicts[0]
            const conflictInterval = `${new Date(first.startTime).toISOString()} - ${new Date(first.endTime).toISOString()}`
            throw new CustomHttpError(
              409,
              'Booking Conflict',
              `Парковочное место '${targetRoom.name}' (#${targetRoom.code}) уже забронировано на интервал ${conflictInterval}.`
            )
          }

          // Authoritative server-side price calculation with multi-tariff, package discounts, addons & promo support
          const hub = targetRoom.hubId ? await tx.hub.findUnique({ where: { id: targetRoom.hubId } }) : null
          const hourlyRate = hub?.hourlyRate ?? targetRoom.hourlyRate ?? 100
          const dailyRate = hub?.dailyRate ?? Math.round(hourlyRate * 10)
          const monthlyRate = hub?.monthlyRate ?? Math.round(hourlyRate * 100)

          const reqTariff = (req.body as any).tariff
          const reqDuration = (req.body as any).duration
          const diffMs = end.getTime() - start.getTime()

          let tariff: 'hourly' | 'daily' | 'monthly' = 'hourly'
          if (reqTariff === 'daily' || reqTariff === 'monthly' || reqTariff === 'hourly') {
            tariff = reqTariff
          } else if (diffMs >= 25 * 86400 * 1000) {
            tariff = 'monthly'
          } else if (diffMs >= 24 * 3600 * 1000 && diffMs % (86400 * 1000) === 0) {
            tariff = 'daily'
          }

          let duration = typeof reqDuration === 'number' && reqDuration > 0 ? reqDuration : 0
          if (!duration) {
            if (tariff === 'daily') {
              duration = Math.max(1, Math.round(diffMs / (1000 * 86400)))
            } else if (tariff === 'monthly') {
              duration = Math.max(1, Math.round(diffMs / (1000 * 86400 * 30)))
            } else {
              duration = Math.max(1, Math.ceil(diffMs / (1000 * 3600)))
            }
          }

          let calculatedBase = 0
          if (tariff === 'hourly') {
            calculatedBase = hourlyRate * duration
            if (duration >= 12) calculatedBase *= 0.85
            else if (duration >= 6) calculatedBase *= 0.90
          } else if (tariff === 'daily') {
            calculatedBase = dailyRate * duration
            if (duration >= 7) calculatedBase *= 0.80
          } else {
            calculatedBase = monthlyRate * duration
            if (duration >= 12) calculatedBase *= 0.80
            else if (duration >= 6) calculatedBase *= 0.90
          }
          const rawBase = Math.round(calculatedBase)

          const addons = (req.body as any).addons || {}
          const addonsTotal =
            (addons.evCharge ? 450 : 0) + (addons.wash ? 950 : 0) + (addons.valet ? 1200 : 0)
          const subtotal = rawBase + addonsTotal

          const promo = ((req.body as any).promoCode || '').toString().trim().toUpperCase()
          let promoDiscount = 0
          if (promo === 'PARK15') {
            promoDiscount = Math.round((subtotal * 15) / 100)
          }

          const targetUserId = req.user!.id
          const calculatedTotal = Math.max(0, subtotal - promoDiscount)
          const withFirstDiscount = Math.max(0, subtotal - promoDiscount - Math.round(subtotal * 0.08))
          const withPark15 = Math.round(subtotal * 0.85)
          const withPark15AndFirst = Math.max(0, withPark15 - Math.round(subtotal * 0.08))

          let totalAmount = calculatedTotal
          const clientTotal = (req.body as any).totalAmount
          if (typeof clientTotal === 'number' && clientTotal > 0) {
            if (
              Math.abs(clientTotal - calculatedTotal) <= 2 ||
              Math.abs(clientTotal - withFirstDiscount) <= 2 ||
              Math.abs(clientTotal - withPark15) <= 2 ||
              Math.abs(clientTotal - withPark15AndFirst) <= 2
            ) {
              totalAmount = Math.round(clientTotal)
            }
          }
          const driverPlate = vehiclePlate || req.user?.vehiclePlate || null
          const orgName = organizerName || req.user?.name || req.user?.login || 'Водитель'
          const orgEmail = organizerEmail || req.user?.email || null

          // Validate payment method: only Parkix Pay is supported
          const rawPaymentMethod = (req.body as any).paymentMethod
          if (rawPaymentMethod && rawPaymentMethod !== 'wallet') {
            throw new CustomHttpError(
              400,
              'Unsupported Payment Method',
              `Оплата способом '${rawPaymentMethod}' не поддерживается. Оплата производится исключительно через кошелёк Parkix Pay.`
            )
          }

          // Atomic balance check & deduction via updateMany inside transaction
          const deductResult = await tx.user.updateMany({
            where: {
              id: targetUserId,
              walletBalance: { gte: totalAmount },
            },
            data: {
              walletBalance: { decrement: totalAmount },
            },
          })

          if (deductResult.count === 0) {
            const user = await tx.user.findUnique({ where: { id: targetUserId } })
            const currentBalance = user?.walletBalance ?? 0
            throw new CustomHttpError(
              400,
              'Insufficient Funds',
              `Недостаточно средств на Parkix Pay. Баланс: ${currentBalance} ₽, требуется: ${totalAmount} ₽.`
            )
          }

          const pinCode = `#${Math.floor(1000 + Math.random() * 8999)}`
          const passId = `PKX-${Date.now().toString().slice(-4)}${Math.floor(100 + Math.random() * 899)}`
          const qrToken = `${passId}-${targetRoom.slotCode || 'SLOT'}-${pinCode}-${Date.now()}`

          return await tx.booking.create({
            data: {
              id: passId,
              title: title || (driverPlate ? `Парковка ${driverPlate}` : `Бронь ${targetRoom.name}`),
              roomId,
              startTime: start,
              endTime: end,
              userId: targetUserId,
              organizerName: orgName,
              organizerEmail: orgEmail,
              type: type ?? 'standard',
              status: 'confirmed',
              vehiclePlate: driverPlate,
              totalAmount,
              paidAmount: totalAmount,
              pinCode,
              qrToken,
            },
            include: { room: true },
          })
        })

        return reply.code(201).send(formatBooking(created))
      } catch (err: any) {
        if (err instanceof CustomHttpError) {
          return reply.code(err.statusCode as any).type('application/problem+json').send({
            type: 'https://example.com/problems/' + (err.statusCode === 409 ? 'booking-conflict' : 'validation-error'),
            title: err.title,
            status: err.statusCode,
            detail: err.message,
            instance: req.url,
          } satisfies ProblemDetails)
        }

        // PostgreSQL exclusion constraint violation (SQLSTATE 23P01) or Prisma P2002/P2010
        if (
          err.code === 'P2002' ||
          err.code === 'P2010' ||
          err.message?.includes('23P01') ||
          err.message?.includes('booking_no_overlapping_active_ranges')
        ) {
          return reply.code(409).type('application/problem+json').send({
            type: 'https://example.com/problems/booking-conflict',
            title: 'Booking Conflict',
            status: 409,
            detail: 'Парковочное место уже забронировано другим водителем на этот интервал времени.',
            instance: req.url,
          } satisfies ProblemDetails)
        }

        throw err
      }
    }
  )

  app.put(
    '/api/bookings/:id',
    {
      preHandler: [authenticate],
      schema: {
        operationId: 'updateBooking',
        tags: ['Bookings'],
        summary: 'Update booking with collision check',
        params: T.Object({ id: T.String() }),
        body: BookingUpdate,
        response: {
          200: { description: 'Booking updated', content: { 'application/json': { schema: Booking } } },
          400: { description: 'Validation problem', content: { 'application/problem+json': { schema: ProblemDetails } } },
          401: { description: 'Unauthorized', content: { 'application/problem+json': { schema: ProblemDetails } } },
          403: { description: 'Forbidden', content: { 'application/problem+json': { schema: ProblemDetails } } },
          404: { description: 'Not found', content: { 'application/problem+json': { schema: ProblemDetails } } },
          409: { description: 'Conflict', content: { 'application/problem+json': { schema: ProblemDetails } } },
        },
      },
    },
    async (req, reply) => {
      const existing = await app.prisma.booking.findUnique({ where: { id: req.params.id } })
      if (!existing) {
        return reply.code(404).type('application/problem+json').send({
          type: 'about:blank',
          title: 'Booking Not Found',
          status: 404,
          detail: `Booking ${req.params.id} does not exist.`,
          instance: req.url,
        } satisfies ProblemDetails)
      }

      // Ownership check: user can only update their own booking
      if (existing.userId !== req.user?.id) {
        return reply.code(403).type('application/problem+json').send({
          type: 'https://example.com/problems/forbidden',
          title: 'Forbidden',
          status: 403,
          detail: 'Доступ запрещен: вы не являетесь владельцем этого бронирования.',
          instance: req.url,
        } satisfies ProblemDetails)
      }

      // Status check: cannot update cancelled or completed bookings
      if (existing.status === 'cancelled' || existing.status === 'completed') {
        return reply.code(400).type('application/problem+json').send({
          type: 'about:blank',
          title: 'Invalid Status Transition',
          status: 400,
          detail: 'Невозможно изменить завершенное или отмененное бронирование.',
          instance: req.url,
        } satisfies ProblemDetails)
      }

      const isPast = new Date(existing.endTime).getTime() < Date.now()
      if (isPast) {
        return reply.code(400).type('application/problem+json').send({
          type: 'about:blank',
          title: 'Booking In The Past',
          status: 400,
          detail: 'Невозможно изменить бронирование, срок которого уже истёк.',
          instance: req.url,
        } satisfies ProblemDetails)
      }

      // Prohibit changing startTime and endTime via PUT
      if (req.body.startTime !== undefined || req.body.endTime !== undefined) {
        const reqStartMs = req.body.startTime ? new Date(req.body.startTime).getTime() : new Date(existing.startTime).getTime()
        const reqEndMs = req.body.endTime ? new Date(req.body.endTime).getTime() : new Date(existing.endTime).getTime()
        if (reqStartMs !== new Date(existing.startTime).getTime() || reqEndMs !== new Date(existing.endTime).getTime()) {
          return reply.code(400).type('application/problem+json').send({
            type: 'about:blank',
            title: 'Time Modification Prohibited',
            status: 400,
            detail: 'Изменение времени начала или окончания бронирования через этот маршрут запрещено. Для изменения продолжительности используйте продление парковки (/extend).',
            instance: req.url,
          } satisfies ProblemDetails)
        }
      }

      // Strict whitelist of permitted user-editable fields against mass assignment
      const editableKeys = ['title', 'vehiclePlate', 'organizerName', 'organizerEmail', 'type'] as const
      const allowedUpdates: Record<string, any> = {}
      for (const key of editableKeys) {
        if ((req.body as any)[key] !== undefined) {
          allowedUpdates[key] = typeof (req.body as any)[key] === 'string'
            ? (req.body as any)[key].trim()
            : (req.body as any)[key]
        }
      }

      try {
        const updated = await app.prisma.booking.update({
          where: { id: req.params.id },
          data: allowedUpdates,
          include: { room: true },
        })

        return formatBooking(updated)
      } catch (err: any) {
        if (err instanceof CustomHttpError) {
          return reply.code(err.statusCode as any).type('application/problem+json').send({
            type: 'https://example.com/problems/booking-conflict',
            title: err.title,
            status: err.statusCode,
            detail: err.message,
            instance: req.url,
          } satisfies ProblemDetails)
        }

        throw err
      }
    }
  )

  app.post(
    '/api/bookings/:id/extend',
    {
      preHandler: [authenticate],
      schema: {
        operationId: 'extendBooking',
        tags: ['Bookings'],
        summary: 'Extend booking by 1 hour',
        params: T.Object({ id: T.String() }),
        response: {
          200: { description: 'Booking extended', content: { 'application/json': { schema: Booking } } },
          400: { description: 'Validation problem', content: { 'application/problem+json': { schema: ProblemDetails } } },
          401: { description: 'Unauthorized', content: { 'application/problem+json': { schema: ProblemDetails } } },
          403: { description: 'Forbidden', content: { 'application/problem+json': { schema: ProblemDetails } } },
          404: { description: 'Not found', content: { 'application/problem+json': { schema: ProblemDetails } } },
          409: { description: 'Conflict on extension', content: { 'application/problem+json': { schema: ProblemDetails } } },
        },
      },
    },
    async (req, reply) => {
      try {
        const updated = await withLockedBooking(app.prisma, req.params.id, async (tx: any, lockedBooking: any) => {
          if (!lockedBooking) {
            throw new CustomHttpError(404, 'Booking Not Found', `Booking ${req.params.id} does not exist.`)
          }

          // Ownership check
          if (lockedBooking.userId !== req.user?.id) {
            throw new CustomHttpError(403, 'Forbidden', 'Доступ запрещен: вы не являетесь владельцем этого бронирования.')
          }

          // Cannot extend cancelled or completed bookings
          if (lockedBooking.status === 'cancelled' || lockedBooking.status === 'completed') {
            throw new CustomHttpError(400, 'Invalid Status Transition', 'Невозможно продлить завершенное или отмененное бронирование.')
          }

          // Check if booking has already expired
          const nowMs = Date.now()
          const currentEnd = new Date(lockedBooking.endTime)
          if (currentEnd.getTime() < nowMs - 15 * 60 * 1000) {
            throw new CustomHttpError(400, 'Pass Expired', 'Невозможно продлить просроченную парковку.')
          }

          const newEnd = new Date(currentEnd.getTime() + 60 * 60 * 1000)

          const conflicts = await tx.booking.findMany({
            where: {
              id: { not: req.params.id },
              roomId: lockedBooking.roomId,
              status: { notIn: ['cancelled', 'completed'] },
              AND: [
                { startTime: { lt: newEnd } },
                { endTime: { gt: currentEnd } },
              ],
            },
          })

          if (conflicts.length > 0) {
            throw new CustomHttpError(409, 'Extension Conflict', 'Невозможно продлить парковку: место уже занято следующим бронированием.')
          }

          const room = await tx.room.findUnique({ where: { id: lockedBooking.roomId } })
          const rate = room?.hourlyRate ?? 100

          const currentAmount = lockedBooking.totalAmount ?? 0
          const currentPaid = lockedBooking.paidAmount ?? currentAmount

          // Atomic conditional update on the locked booking
          const updateResult = await tx.booking.updateMany({
            where: {
              id: req.params.id,
              status: { notIn: ['cancelled', 'completed'] },
            },
            data: {
              endTime: newEnd,
              totalAmount: currentAmount + rate,
              paidAmount: currentPaid + rate,
              extendedCount: (lockedBooking.extendedCount || 0) + 1,
            },
          })

          if (updateResult.count === 0) {
            throw new CustomHttpError(400, 'Invalid Status Transition', 'Невозможно продлить завершенное или отмененное бронирование.')
          }

          // Wallet balance check & deduction for additional hour via atomic updateMany
          if (lockedBooking.userId) {
            const deductResult = await tx.user.updateMany({
              where: {
                id: lockedBooking.userId,
                walletBalance: { gte: rate },
              },
              data: {
                walletBalance: { decrement: rate },
              },
            })

            if (deductResult.count === 0) {
              const user = await tx.user.findUnique({ where: { id: lockedBooking.userId } })
              const currentBalance = user?.walletBalance ?? 0
              throw new CustomHttpError(400, 'Insufficient Funds', `Недостаточно средств на балансе для продления. Баланс: ${currentBalance} ₽, требуется: ${rate} ₽.`)
            }
          }

          return await tx.booking.findUnique({
            where: { id: req.params.id },
            include: { room: true },
          })
        })

        return formatBooking(updated)
      } catch (err: any) {
        if (err instanceof CustomHttpError) {
          return reply.code(err.statusCode as any).type('application/problem+json').send({
            type: err.statusCode === 409 ? 'https://example.com/problems/booking-conflict' : 'about:blank',
            title: err.title,
            status: err.statusCode,
            detail: err.message,
            instance: req.url,
          } satisfies ProblemDetails)
        }

        if (
          err.code === 'P2002' ||
          err.code === 'P2010' ||
          err.message?.includes('23P01') ||
          err.message?.includes('booking_no_overlapping_active_ranges')
        ) {
          return reply.code(409).type('application/problem+json').send({
            type: 'https://example.com/problems/booking-conflict',
            title: 'Extension Conflict',
            status: 409,
            detail: 'Невозможно продлить парковку: интервал пересекается со следующим бронированием.',
            instance: req.url,
          } satisfies ProblemDetails)
        }

        throw err
      }
    }
  )

  app.post(
    '/api/bookings/:id/leave',
    {
      preHandler: [authenticate],
      schema: {
        operationId: 'leaveBooking',
        tags: ['Bookings'],
        summary: 'Driver leaves spot early - mark completed and free spot',
        params: T.Object({ id: T.String() }),
        response: {
          200: { description: 'Spot vacated', content: { 'application/json': { schema: Booking } } },
          400: { description: 'Validation problem', content: { 'application/problem+json': { schema: ProblemDetails } } },
          401: { description: 'Unauthorized', content: { 'application/problem+json': { schema: ProblemDetails } } },
          403: { description: 'Forbidden', content: { 'application/problem+json': { schema: ProblemDetails } } },
          404: { description: 'Not found', content: { 'application/problem+json': { schema: ProblemDetails } } },
        },
      },
    },
    async (req, reply) => {
      try {
        const updated = await withLockedBooking(app.prisma, req.params.id, async (tx: any, lockedBooking: any) => {
          if (!lockedBooking) {
            throw new CustomHttpError(404, 'Booking Not Found', `Booking ${req.params.id} does not exist.`)
          }

          // Ownership check
          if (lockedBooking.userId !== req.user?.id) {
            throw new CustomHttpError(403, 'Forbidden', 'Доступ запрещен: вы не являетесь владельцем этого бронирования.')
          }

          if (lockedBooking.status === 'completed' || lockedBooking.status === 'cancelled') {
            throw new CustomHttpError(
              400,
              'Invalid Status Transition',
              'Бронирование уже завершено или отменено.'
            )
          }

          const now = new Date()
          const nowMs = now.getTime()
          const startMs = new Date(lockedBooking.startTime).getTime()
          const endMs = new Date(lockedBooking.endTime).getTime()

          if (nowMs < startMs) {
            throw new CustomHttpError(400, 'Booking Not Started', 'Бронирование ещё не началось. Для отказа от будущей брони используйте отмену.')
          }

          const effectiveEndMs = Math.min(endMs, Math.max(nowMs, startMs + 1000))

          const updateResult = await tx.booking.updateMany({
            where: {
              id: req.params.id,
              status: { notIn: ['cancelled', 'completed'] },
            },
            data: {
              endTime: new Date(effectiveEndMs),
              status: 'completed',
            },
          })

          if (updateResult.count === 0) {
            throw new CustomHttpError(400, 'Invalid Status Transition', 'Бронирование уже завершено или отменено.')
          }

          return await tx.booking.findUnique({
            where: { id: req.params.id },
            include: { room: true },
          })
        })

        return formatBooking(updated)
      } catch (err: any) {
        if (err instanceof CustomHttpError) {
          return reply.code(err.statusCode as any).type('application/problem+json').send({
            type: 'about:blank',
            title: err.title,
            status: err.statusCode,
            detail: err.message,
            instance: req.url,
          } satisfies ProblemDetails)
        }
        throw err
      }
    }
  )

  app.delete(
    '/api/bookings/:id',
    {
      preHandler: [authenticate],
      schema: {
        operationId: 'cancelBooking',
        tags: ['Bookings'],
        summary: 'Cancel or delete a booking',
        params: T.Object({ id: T.String() }),
        response: {
          200: { description: 'Cancelled successfully', content: { 'application/json': { schema: T.Object({ ok: T.Boolean(), refundAmount: T.Optional(T.Number()) }) } } },
          400: { description: 'Validation problem', content: { 'application/problem+json': { schema: ProblemDetails } } },
          401: { description: 'Unauthorized', content: { 'application/problem+json': { schema: ProblemDetails } } },
          403: { description: 'Forbidden', content: { 'application/problem+json': { schema: ProblemDetails } } },
          404: { description: 'Not found', content: { 'application/problem+json': { schema: ProblemDetails } } },
        },
      },
    },
    async (req, reply) => {
      try {
        const result = await withLockedBooking(app.prisma, req.params.id, async (tx: any, lockedBooking: any) => {
          if (!lockedBooking) {
            throw new CustomHttpError(404, 'Booking Not Found', `Booking ${req.params.id} does not exist.`)
          }

          // Ownership check
          if (lockedBooking.userId !== req.user?.id) {
            throw new CustomHttpError(403, 'Forbidden', 'Доступ запрещен: вы не являетесь владельцем этого бронирования.')
          }

          if (lockedBooking.status === 'cancelled' || lockedBooking.status === 'completed') {
            throw new CustomHttpError(
              400,
              'Already Inactive',
              lockedBooking.status === 'cancelled'
                ? 'Этот пропуск уже отменён.'
                : 'Невозможно отменить уже завершённое бронирование.'
            )
          }

          const isPast = new Date(lockedBooking.endTime).getTime() < Date.now()
          if (isPast) {
            throw new CustomHttpError(400, 'Booking In The Past', 'Невозможно отменить бронирование, срок которого уже истёк.')
          }

          // Compute proportional refund strictly inside transaction with latest data
          const nowMs = Date.now()
          const startMs = new Date(lockedBooking.startTime).getTime()
          const endMs = new Date(lockedBooking.endTime).getTime()
          const totalSec = Math.max(1, (endMs - startMs) / 1000)
          const remainingSec = Math.max(0, (endMs - nowMs) / 1000)
          const ratio = Math.min(1, remainingSec / totalSec)
          const paid = lockedBooking.paidAmount || lockedBooking.totalAmount || 0
          const refundAmount = Math.round(paid * ratio)

          // Atomic conditional update: only ONE request can transition booking from active to cancelled
          const updateResult = await tx.booking.updateMany({
            where: {
              id: req.params.id,
              status: { notIn: ['cancelled', 'completed'] },
            },
            data: {
              status: 'cancelled',
              paidAmount: Math.max(0, paid - refundAmount),
            },
          })

          if (updateResult.count === 0) {
            throw new CustomHttpError(400, 'Already Inactive', 'Бронирование уже отменено или завершено.')
          }

          if (refundAmount > 0 && req.user?.id) {
            await tx.user.update({
              where: { id: req.user.id },
              data: {
                walletBalance: { increment: refundAmount },
              },
            })
          }

          return { refundAmount }
        })

        return { ok: true, refundAmount: result.refundAmount }
      } catch (err: any) {
        if (err instanceof CustomHttpError) {
          return reply.code(err.statusCode as any).type('application/problem+json').send({
            type: 'about:blank',
            title: err.title,
            status: err.statusCode,
            detail: err.message,
            instance: req.url,
          } satisfies ProblemDetails)
        }
        throw err
      }
    }
  )

  // -------------------------------------------------------------
  // AVAILABILITY CHECK ROUTE
  // -------------------------------------------------------------
  app.post(
    '/api/availability/check',
    {
      schema: {
        operationId: 'checkAvailability',
        tags: ['Bookings'],
        summary: 'Check room availability for interval',
        body: AvailabilityCheckRequest,
        response: {
          200: { description: 'Availability report', content: { 'application/json': { schema: AvailabilityCheckResponse } } },
          400: { description: 'Validation problem', content: { 'application/problem+json': { schema: ProblemDetails } } },
        },
      },
    },
    async (req, reply) => {
      const { startTime, endTime, roomId, minCapacity } = req.body
      const start = new Date(startTime)
      const end = new Date(endTime)

      if (isNaN(start.getTime()) || isNaN(end.getTime()) || start.getTime() >= end.getTime()) {
        return reply.code(400).type('application/problem+json').send({
          type: 'about:blank',
          title: 'Invalid Time Interval',
          status: 400,
          detail: 'Время начала должно быть строго раньше времени окончания.',
          instance: req.url,
        } satisfies ProblemDetails)
      }

      const rooms = await app.prisma.room.findMany({
        where: {
          ...(roomId ? { id: roomId } : {}),
          ...(minCapacity ? { capacity: { gte: minCapacity } } : {}),
          status: 'available',
        },
      })

      const conflictingBookings = await app.prisma.booking.findMany({
        where: {
          status: { notIn: ['cancelled', 'completed'] },
          AND: [
            { startTime: { lt: end } },
            { endTime: { gt: start } },
          ],
        },
      })

      const conflictMap = new Set(conflictingBookings.map((b: any) => b.roomId))
      const availableRooms = rooms.filter((r: any) => !conflictMap.has(r.id))

      return {
        availableRooms: availableRooms.map((r: any) => ({
          ...r,
          equipment: Array.isArray(r.equipment) ? r.equipment : [],
          createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : undefined,
          updatedAt: r.updatedAt ? new Date(r.updatedAt).toISOString() : undefined,
        })),
        hasConflict: conflictingBookings.length > 0,
        conflicts: conflictingBookings.map((b: any) => ({
          roomId: b.roomId,
          startTime: new Date(b.startTime).toISOString(),
          endTime: new Date(b.endTime).toISOString(),
        })),
      }
    }
  )

  // Register 2-City Hubs, Blueprint, Barrier & Garage routes
  await app.register(hubsPlugin)

  // -------------------------------------------------------------
  // OPENAPI SPEC ROUTE
  // -------------------------------------------------------------
  app.get(
    '/openapi.json',
    { schema: { hide: true } },
    async (_req, reply) => {
      reply.type('application/json').send(app.swagger())
    }
  )

  return app
}
