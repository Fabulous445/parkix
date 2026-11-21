import crypto from 'node:crypto'
import type { FastifyRequest } from 'fastify'

export const SESSION_COOKIE_NAME = 'parkix_session'
export const CSRF_COOKIE_NAME = 'parkix_csrf'
export const SESSION_MAX_AGE_SECONDS = 14 * 24 * 60 * 60 // 14 days
export const SESSION_MAX_AGE_MS = SESSION_MAX_AGE_SECONDS * 1000

export interface SanitizedUser {
  id: string
  login: string
  name: string | null
  email: string
  phone: string | null
  role: 'user'
  vehiclePlate: string | null
  createdAt?: string
}

export const DEFAULT_PBKDF2_ITERATIONS = 600_000
export const LEGACY_PBKDF2_ITERATIONS = 100_000

export const KNOWN_PLACEHOLDER_SECRETS = [
  'parkix-local-dev-cookie-secret-key-32chars-min!!',
  'parkix-cookie-secret-key-32chars-min!!',
  'parkix_super_secret_csrf_signing_key_2026',
  'parkix_super_secret_csrf_signing_key_2026_local_dev',
  'change_me_in_production_to_a_random_32_character_secret',
  'default_insecure_secret_key_32_characters_minimum',
]

export function getCsrfSecret(opts?: { isProduction?: boolean; csrfSecret?: string }): string {
  const isProd = opts?.isProduction !== undefined ? opts.isProduction : process.env.NODE_ENV === 'production'
  const secret = opts?.csrfSecret !== undefined ? opts.csrfSecret : process.env.CSRF_SECRET
  if (isProd) {
    if (!secret || secret.trim().length === 0) {
      throw new Error('CRITICAL: CSRF_SECRET environment variable is required in production.')
    }
    if (secret.length < 32) {
      throw new Error('CRITICAL: CSRF_SECRET must be at least 32 characters long in production.')
    }
    if (KNOWN_PLACEHOLDER_SECRETS.includes(secret)) {
      throw new Error('CRITICAL: Default or placeholder CSRF_SECRET cannot be used in production environment.')
    }
    return secret
  }
  return secret || 'parkix_super_secret_csrf_signing_key_2026'
}

export const CSRF_SECRET = process.env.CSRF_SECRET || 'parkix_super_secret_csrf_signing_key_2026'

/**
 * Generate 256-bit cryptographically secure random session token.
 */
export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('hex')
}

/**
 * Compute SHA-256 hash of session token for database storage.
 */
export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex')
}

/**
 * Compute HMAC-SHA256 signature binding the CSRF token to the user's raw session token.
 * This guarantees that an attacker setting a cookie parkix_csrf=xxx on a subdomain or client
 * cannot forge a valid token for an existing session.
 */
export function computeSessionCsrf(rawSessionToken: string): string {
  return crypto.createHmac('sha256', getCsrfSecret()).update(rawSessionToken, 'utf8').digest('hex')
}

/**
 * Generate cryptographically secure CSRF token.
 * If rawSessionToken is provided, binds the token via HMAC-SHA256.
 */
export function generateCsrfToken(rawSessionToken?: string): string {
  if (rawSessionToken) {
    return computeSessionCsrf(rawSessionToken)
  }
  return crypto.randomBytes(24).toString('hex')
}

/**
 * Timing-safe comparison of strings.
 */
export function timingSafeEqualString(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') return false
  const bufA = Buffer.from(a, 'utf8')
  const bufB = Buffer.from(b, 'utf8')
  if (bufA.length !== bufB.length) {
    return false
  }
  return crypto.timingSafeEqual(bufA, bufB)
}

/**
 * Hash password with PBKDF2-HMAC-SHA256 (600,000 iterations by default).
 * Format: pbkdf2$<iterations>$<saltHex>$<hashHex>
 */
export function hashPassword(
  password: string,
  customSaltHex?: string,
  iterations: number = DEFAULT_PBKDF2_ITERATIONS
): string {
  const salt = customSaltHex ? Buffer.from(customSaltHex, 'hex') : crypto.randomBytes(16)
  const derived = crypto.pbkdf2Sync(password, salt, iterations, 32, 'sha256')
  return `pbkdf2$${iterations}$${salt.toString('hex')}$${derived.toString('hex')}`
}

/**
 * Verify password against stored hash using constant-time comparison.
 * Supports pbkdf2$<iterations>$<saltHex>$<hashHex> format with legacy (100,000)
 * and modern (600,000+) iteration counts.
 * Plaintext passwords, empty hashes, or unrecognized formats are strictly rejected.
 */
export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || typeof storedHash !== 'string' || !storedHash.trim() || !password) return false
  const parts = storedHash.split('$')
  if (parts.length === 4 && parts[0] === 'pbkdf2') {
    const iters = parseInt(parts[1], 10)
    if (isNaN(iters) || iters < 1000 || iters > 10_000_000) return false
    const saltHex = parts[2]
    const expectedHashHex = parts[3]
    if (!saltHex || !expectedHashHex) return false
    try {
      const salt = Buffer.from(saltHex, 'hex')
      const actualDerived = crypto.pbkdf2Sync(password, salt, iters, 32, 'sha256')
      const actualHashHex = actualDerived.toString('hex')
      return timingSafeEqualString(actualHashHex, expectedHashHex)
    } catch {
      return false
    }
  }
  return false
}

/**
 * Checks whether the stored hash has an outdated iteration count and needs progressive rehash.
 */
export function needsPasswordRehash(storedHash: string, targetIterations: number = DEFAULT_PBKDF2_ITERATIONS): boolean {
  if (!storedHash || typeof storedHash !== 'string') return true
  const parts = storedHash.split('$')
  if (parts.length === 4 && parts[0] === 'pbkdf2') {
    const iters = parseInt(parts[1], 10)
    return isNaN(iters) || iters < targetIterations
  }
  return true
}

// ---------------------------------------------------------------------------
// Account-level Brute-Force & Credential Stuffing Protection (In-Memory)
// ---------------------------------------------------------------------------

interface LoginAttemptRecord {
  failedAttempts: number
  lockedUntil: number
  lastAttemptAt: number
}

export const MAX_FAILED_LOGIN_ATTEMPTS = 5
export const LOCKOUT_DURATION_MS = 5 * 60 * 1000 // 5 minutes

const loginAttempts = new Map<string, LoginAttemptRecord>()

export function checkLoginLockout(loginKey: string): { locked: boolean; retryAfterSeconds: number } {
  if (!loginKey) return { locked: false, retryAfterSeconds: 0 }
  const normalized = loginKey.trim().toLowerCase()
  const record = loginAttempts.get(normalized)
  const now = Date.now()
  if (record && record.lockedUntil > now) {
    return {
      locked: true,
      retryAfterSeconds: Math.ceil((record.lockedUntil - now) / 1000),
    }
  }
  return { locked: false, retryAfterSeconds: 0 }
}

export function recordFailedLogin(loginKey: string): { locked: boolean; failedAttempts: number } {
  if (!loginKey) return { locked: false, failedAttempts: 0 }
  const normalized = loginKey.trim().toLowerCase()
  const now = Date.now()
  const current = loginAttempts.get(normalized) || {
    failedAttempts: 0,
    lockedUntil: 0,
    lastAttemptAt: now,
  }
  current.failedAttempts += 1
  current.lastAttemptAt = now
  let locked = false
  if (current.failedAttempts >= MAX_FAILED_LOGIN_ATTEMPTS) {
    current.lockedUntil = now + LOCKOUT_DURATION_MS
    locked = true
  }
  loginAttempts.set(normalized, current)
  return { locked, failedAttempts: current.failedAttempts }
}

export function recordSuccessfulLogin(loginKey: string): void {
  if (!loginKey) return
  const normalized = loginKey.trim().toLowerCase()
  loginAttempts.delete(normalized)
}

export function resetAllLoginAttempts(): void {
  loginAttempts.clear()
}

/**
 * Strip passwords, salts, and session tokens before returning user object.
 */
export function sanitizeUser(user: any): SanitizedUser {
  return {
    id: user.id,
    login: user.login || user.id,
    name: user.name ?? null,
    email: user.email,
    phone: user.phone ?? null,
    role: 'user',
    vehiclePlate: user.vehiclePlate ?? null,
    createdAt: user.createdAt instanceof Date ? user.createdAt.toISOString() : user.createdAt,
  }
}

/**
 * Create a new server session in database.
 */
export async function createSession(
  prisma: any,
  userId: string,
  req?: FastifyRequest
): Promise<{ rawToken: string; csrfToken: string; expiresAt: Date }> {
  const rawToken = generateSessionToken()
  const tokenHash = hashToken(rawToken)
  const csrfToken = computeSessionCsrf(rawToken)
  const expiresAt = new Date(Date.now() + SESSION_MAX_AGE_MS)

  const userAgent = (req?.headers['user-agent'] as string) || null
  const ipAddress = req?.ip || (req?.headers['x-forwarded-for'] as string) || null

  await prisma.session.create({
    data: {
      tokenHash,
      userId,
      expiresAt,
      userAgent,
      ipAddress,
    },
  })

  return { rawToken, csrfToken, expiresAt }
}

/**
 * Validate session token: lookup in DB by SHA-256 hash and verify expiry.
 */
export async function validateSession(
  prisma: any,
  rawToken: string
): Promise<{ session: any; user: SanitizedUser } | null> {
  if (!rawToken || typeof rawToken !== 'string') {
    return null
  }

  const tokenHash = hashToken(rawToken)
  const session = await prisma.session.findUnique({
    where: { tokenHash },
    include: { user: true },
  })

  if (!session || !session.user) {
    return null
  }

  const now = Date.now()
  const expiresAtMs = new Date(session.expiresAt).getTime()

  // Session expired
  if (expiresAtMs <= now) {
    await prisma.session.delete({ where: { tokenHash } }).catch(() => {})
    return null
  }

  // Rolling extension: if more than 1 hour passed since lastUsedAt, extend session
  const lastUsedAtMs = new Date(session.lastUsedAt || session.createdAt).getTime()
  if (now - lastUsedAtMs > 1000 * 60 * 60) {
    const newExpiresAt = new Date(now + SESSION_MAX_AGE_MS)
    await prisma.session
      .update({
        where: { tokenHash },
        data: {
          lastUsedAt: new Date(now),
          expiresAt: newExpiresAt,
        },
      })
      .catch(() => {})
  }

  return {
    session,
    user: sanitizeUser(session.user),
  }
}

/**
 * Revoke session from database (logout).
 */
export async function revokeSession(prisma: any, rawToken: string): Promise<boolean> {
  if (!rawToken) return false
  const tokenHash = hashToken(rawToken)
  try {
    await prisma.session.delete({ where: { tokenHash } })
    return true
  } catch {
    return false
  }
}
