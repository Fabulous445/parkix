import type { FastifyRequest, FastifyReply } from 'fastify'
import {
  SESSION_COOKIE_NAME,
  CSRF_COOKIE_NAME,
  timingSafeEqualString,
  computeSessionCsrf,
} from './auth.js'
import type { ProblemDetails } from '../types.js'

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])
const CSRF_EXEMPT_PATHS = new Set([
  '/api/auth/login',
  '/api/auth/register',
  '/api/health',
])

/**
 * Helper to validate request source (Origin or Referer) against the expected host
 * and configured allowed origins.
 */
export function isValidSource(sourceUrlOrOrigin: string, requestHost?: string): boolean {
  if (!sourceUrlOrOrigin || typeof sourceUrlOrOrigin !== 'string') return false
  try {
    const parsed = new URL(sourceUrlOrOrigin)
    const sourceHost = parsed.host // e.g., "localhost:3000", "parkix.ru"

    // 1. Direct match with current Host header (port-aware and port-agnostic)
    if (requestHost) {
      if (sourceHost === requestHost || sourceHost === requestHost.split(':')[0]) {
        return true
      }
    }

    // 2. Configured origins from environment variables (strictly validates request source origin)
    const configuredOrigins = (process.env.ALLOWED_ORIGIN || process.env.ALLOWED_ORIGINS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    if (configuredOrigins.includes(parsed.origin)) {
      return true
    }

    // 3. Localhost / Loopback allowed in development and testing
    const isProd = process.env.NODE_ENV === 'production'
    if (!isProd) {
      if (/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(sourceHost)) {
        return true
      }
    }

    return false
  } catch {
    return false
  }
}

/**
 * Fastify preHandler hook implementing cryptographically signed Double-Submit Cookie CSRF protection.
 * Protects state-changing operations whenever session cookies or CSRF tokens are present.
 * Uses HMAC-SHA256 bound to user session token so forged cookies cannot bypass verification.
 */
export async function verifyCsrfToken(req: FastifyRequest, reply: FastifyReply): Promise<void> {
  // 1. Skip safe HTTP methods
  if (SAFE_METHODS.has(req.method)) {
    return
  }

  // 2. Skip explicitly exempt public authentication paths
  const path = req.url.split('?')[0]
  if (CSRF_EXEMPT_PATHS.has(path)) {
    return
  }

  // 3. Origin & Referer source verification
  const origin = req.headers.origin
  const referer = req.headers.referer
  const host = req.headers.host
  const sessionToken = req.cookies?.[SESSION_COOKIE_NAME]

  if (origin) {
    if (!isValidSource(origin, host)) {
      return reply.code(403).type('application/problem+json').send({
        type: 'https://example.com/problems/csrf-origin-failed',
        title: 'CSRF Origin Verification Failed',
        status: 403,
        detail: 'Межсайтовые изменяющие запросы запрещены политикой безопасности.',
        instance: req.url,
      } satisfies ProblemDetails)
    }
  } else if (referer) {
    if (!isValidSource(referer, host)) {
      return reply.code(403).type('application/problem+json').send({
        type: 'https://example.com/problems/csrf-origin-failed',
        title: 'CSRF Origin Verification Failed',
        status: 403,
        detail: 'Недоверенный или невалидный источник запроса (Referer).',
        instance: req.url,
      } satisfies ProblemDetails)
    }
  } else if (sessionToken) {
    // If request carries a session cookie, but BOTH Origin and Referer are missing: reject with 403
    return reply.code(403).type('application/problem+json').send({
      type: 'https://example.com/problems/csrf-origin-failed',
      title: 'CSRF Origin Verification Failed',
      status: 403,
      detail: 'Отсутствуют обязательные заголовки источника запроса (Origin или Referer).',
      instance: req.url,
    } satisfies ProblemDetails)
  }

  const cookieToken = req.cookies?.[CSRF_COOKIE_NAME]
  const headerToken = (req.headers['x-csrf-token'] as string | undefined)?.trim()

  // 4. If session cookie is present, enforce HMAC binding to session
  if (sessionToken) {
    const expectedCsrf = computeSessionCsrf(sessionToken)
    if (
      !headerToken ||
      !cookieToken ||
      !timingSafeEqualString(headerToken, cookieToken) ||
      !timingSafeEqualString(cookieToken, expectedCsrf)
    ) {
      return reply.code(403).type('application/problem+json').send({
        type: 'https://example.com/problems/csrf-failed',
        title: 'CSRF Verification Failed',
        status: 403,
        detail: 'Недействительный или поддельный CSRF-токен сессии. Пожалуйста, обновите страницу.',
        instance: req.url,
      } satisfies ProblemDetails)
    }
    return
  }

  // 5. If no session cookie, but header or cookie was supplied
  if (cookieToken || headerToken) {
    if (!headerToken || !cookieToken || !timingSafeEqualString(headerToken, cookieToken)) {
      return reply.code(403).type('application/problem+json').send({
        type: 'https://example.com/problems/csrf-failed',
        title: 'CSRF Verification Failed',
        status: 403,
        detail: 'Недействительный или отсутствующий CSRF-токен. Пожалуйста, обновите страницу.',
        instance: req.url,
      } satisfies ProblemDetails)
    }
  }
}
