/**
 * Helper module for isolated PostgreSQL integration testing.
 * Provides safe tracking, creation, and cleanup of test-specific entities
 * without mutating or removing default seed data, hubs, spots, or sessions.
 */

import process from 'node:process'

// ---------------------------------------------------------------------------
// 1. Protected Seed Entity Guards & Allowed Databases
// ---------------------------------------------------------------------------
/**
 * Hardcoded allowlist of permitted test database names.
 * Even if an environment variable specifies a database, it MUST be present
 * in this strict allowlist to be eligible for automated test cleanup.
 */
export const ALLOWED_TEST_DATABASES = Object.freeze([
  'parkix_integration_test',
])

export const PROTECTED_SEED_USERS = Object.freeze([
  'u-driver1',
  'u-1',
  'u-2',
  'u-3',
  '10000001',
  '10000002',
  '00000001',
  'driver1@parkix.ru',
  'driver2@parkix.ru',
  'admin@parkix.ru',
])

export const PROTECTED_SEED_CARS = Object.freeze([
  'car-1',
  'car-2',
  'А 777 МР 97',
  'В 911 ОО 178',
])

export const PROTECTED_SEED_HUBS = Object.freeze([
  'oruzheiny',
  'city',
  'belorusskaya',
  'savelovsky',
  'aeroport',
  'taganka',
  'paveletskaya',
  'kutuzovsky',
  'lakhta',
  'galeria',
  'nevsky',
  'petrogradskaya',
  'moskovsky',
  'pulkovo',
])

export const PROTECTED_SEED_SPOTS = Object.freeze([
  'sp-bc-01',
  'sp-bc-02',
  'sp-bc-03',
  'sp-bc-04',
  'sp-bc-05',
  'sp-res-01',
  'sp-res-02',
  'sp-hub-01',
  'sp-ev-01',
  'sp-xxl-01',
])

// ---------------------------------------------------------------------------
// 2. Private Verified Users Registry (WeakMap)
// ---------------------------------------------------------------------------
// Unexported private WeakMap: completely inaccessible outside this file.
// Maps authentic context instances to their strictly verified test user IDs.
const verifiedUsersRegistry = new WeakMap<PgTestContextImpl, Set<string>>()

/**
 * Internal module-private function to register an isolated user verified via PostgreSQL database record.
 * Cannot be called or accessed outside this module.
 */
function registerVerifiedUser(context: PgTestContextImpl, userId: string): void {
  if (!userId || typeof userId !== 'string' || userId.trim().length === 0) {
    return
  }
  const cleanId = userId.trim()
  if (PROTECTED_SEED_USERS.includes(cleanId)) {
    return
  }
  const verifiedSet = verifiedUsersRegistry.get(context)
  if (!verifiedSet) {
    throw new Error('registerVerifiedUser: Context is not registered in verified users registry.')
  }
  verifiedSet.add(cleanId)
  context.users.add(cleanId)
}

// ---------------------------------------------------------------------------
// 3. Test Context Interface & Implementation
// ---------------------------------------------------------------------------
export interface PgTestContext {
  users: Set<string>
  sessions: Set<string>
  bookings: Set<string>
  cars: Set<string>
  trackUser(id: string): this
  trackSession(id: string): this
  trackBooking(id: string): this
  trackCar(id: string): this
  clear(): void
}

export class PgTestContextImpl implements PgTestContext {
  readonly users = new Set<string>()
  readonly sessions = new Set<string>()
  readonly bookings = new Set<string>()
  readonly cars = new Set<string>()

  /**
   * Public tracking method.
   * Tracks user ID for informational/read-only inspection in tests,
   * but explicitly DOES NOT authorize it for database deletion.
   */
  trackUser(id: string): this {
    if (id && typeof id === 'string') {
      const cleanId = id.trim()
      if (cleanId.length > 0 && !PROTECTED_SEED_USERS.includes(cleanId)) {
        this.users.add(cleanId)
      }
    }
    return this
  }

  trackSession(id: string): this {
    if (id && typeof id === 'string') {
      const cleanId = id.trim()
      if (cleanId.length > 0) {
        this.sessions.add(cleanId)
      }
    }
    return this
  }

  trackBooking(id: string): this {
    if (id && typeof id === 'string') {
      const cleanId = id.trim()
      if (cleanId.length > 0) {
        this.bookings.add(cleanId)
      }
    }
    return this
  }

  trackCar(id: string): this {
    if (id && typeof id === 'string') {
      const cleanId = id.trim()
      if (cleanId.length > 0 && !PROTECTED_SEED_CARS.includes(cleanId)) {
        this.cars.add(cleanId)
      }
    }
    return this
  }

  clear(): void {
    this.users.clear()
    this.sessions.clear()
    this.bookings.clear()
    this.cars.clear()
    const verifiedSet = verifiedUsersRegistry.get(this)
    if (verifiedSet) {
      verifiedSet.clear()
    }
  }
}

// Freeze prototype to prevent monkey-patching methods on runtime context instances
Object.freeze(PgTestContextImpl.prototype)

export function createPgTestContext(): PgTestContext {
  const ctx = new PgTestContextImpl()
  verifiedUsersRegistry.set(ctx, new Set<string>())
  return ctx
}

export function isPgTestContext(val: any): val is PgTestContext {
  return val instanceof PgTestContextImpl && verifiedUsersRegistry.has(val)
}

// ---------------------------------------------------------------------------
// 4. User & Auth Data Types
// ---------------------------------------------------------------------------
export interface IsolatedUser {
  userId: string
  name: string
  email: string
  login: string
  password: string
  walletBalance: number
  sessionCookie: string
  csrfToken: string
  cookie: string
  headers: {
    cookie: string
    'x-csrf-token': string
    origin: string
    'content-type'?: string
  }
  context: PgTestContext
}

export interface CreateIsolatedUserOptions {
  name?: string
  password?: string
  vehiclePlate?: string
  city?: 'moscow' | 'spb'
  initialBalance?: number
  context?: PgTestContext
}

export interface CleanupResult {
  deletedBookings: number
  deletedCars: number
  deletedSessions: number
  deletedUsers: number
}

// ---------------------------------------------------------------------------
// 5. Database Safety Verification Guard
// ---------------------------------------------------------------------------
/**
 * Verifies that the Prisma client is connected to a genuine PostgreSQL database
 * and that the database name matches exclusively the PARKIX_PG_TEST_DATABASE variable
 * AND belongs to the hardcoded ALLOWED_TEST_DATABASES allowlist.
 * Prevents accidental execution against staging, production, or InMemory stores.
 */
export async function assertSafeTestDatabase(app: any): Promise<string> {
  if (!app?.prisma) {
    throw new Error('assertSafeTestDatabase: app.prisma is not available')
  }

  // 1. Guard against InMemoryPrismaClient
  if (app.prisma._isInMemory === true) {
    throw new Error(
      'assertSafeTestDatabase: Refusing database operations because app.prisma is an InMemoryPrismaClient instance. ' +
        'Expected a genuine PostgreSQL connection.'
    )
  }

  // 2. Guard against missing raw query capability
  if (typeof app.prisma.$queryRaw !== 'function') {
    throw new Error(
      'assertSafeTestDatabase: app.prisma.$queryRaw is unavailable. ' +
        'A genuine PostgreSQL Prisma client with raw SQL query support is strictly required.'
    )
  }

  // 3. Reject execution in production environment
  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'assertSafeTestDatabase: Execution in production environment (NODE_ENV=production) is strictly prohibited.'
    )
  }

  // 4. Ensure explicit authorization variable is provided (strictly PARKIX_PG_TEST_DATABASE)
  const expectedDb = (process.env.PARKIX_PG_TEST_DATABASE || '').trim()

  if (!expectedDb) {
    throw new Error(
      'assertSafeTestDatabase: Environment variable PARKIX_PG_TEST_DATABASE is not set or empty. ' +
        'Database operations require explicit authorization with the expected test database name to prevent accidental mutation of non-test databases.'
    )
  }

  // 5. Strict allowlist check: even if configured in environment, must match the authorized integration test database
  if (!ALLOWED_TEST_DATABASES.includes(expectedDb)) {
    throw new Error(
      `assertSafeTestDatabase: Unauthorized database name '${expectedDb}' specified in PARKIX_PG_TEST_DATABASE. ` +
        `Only verified test databases are allowed for cleanup: [${ALLOWED_TEST_DATABASES.join(', ')}]. ` +
        'Operation aborted immediately.'
    )
  }

  // 6. Query PostgreSQL engine for actual database name (do NOT trust client configuration or connection strings)
  let actualDb: string | null = null
  try {
    const rows: any[] = await app.prisma.$queryRaw`SELECT current_database() as db_name`
    actualDb = rows?.[0]?.db_name || null
  } catch (err: any) {
    throw new Error(
      `assertSafeTestDatabase: Failed to query current_database() from database: ${err?.message || 'unknown error'}`
    )
  }

  if (!actualDb) {
    throw new Error(
      'assertSafeTestDatabase: current_database() query returned empty result. Refusing database operation.'
    )
  }

  // 7. Compare engine reported database vs expected database name
  if (actualDb !== expectedDb) {
    throw new Error(
      `assertSafeTestDatabase: Database mismatch! Expected authorized test database '${expectedDb}', but connected database is '${actualDb}'. ` +
        'Operation aborted immediately.'
    )
  }

  // 8. Double-check that actual database reported by PostgreSQL is also in the allowlist
  if (!ALLOWED_TEST_DATABASES.includes(actualDb)) {
    throw new Error(
      `assertSafeTestDatabase: Connected database '${actualDb}' is not in the list of allowed test databases: ` +
        `[${ALLOWED_TEST_DATABASES.join(', ')}]. Operation aborted immediately.`
    )
  }

  return actualDb
}

// ---------------------------------------------------------------------------
// 6. Cookie Helper
// ---------------------------------------------------------------------------
export function extractCookie(res: any, name: string): string | null {
  if (!res?.headers) return null
  const setCookie = res.headers['set-cookie']
  if (!setCookie) return null
  const cookies = Array.isArray(setCookie) ? setCookie : [setCookie]
  for (const c of cookies) {
    const match = c.match(new RegExp(`^${name}=([^;]+)`))
    if (match) return match[1]
  }
  return null
}

let testIpCounter = 100

// ---------------------------------------------------------------------------
// 7. createIsolatedUser Implementation
// ---------------------------------------------------------------------------
export async function createIsolatedUser(
  app: any,
  arg2?: PgTestContext | number | CreateIsolatedUserOptions,
  arg3?: PgTestContext | number,
  arg4?: CreateIsolatedUserOptions
): Promise<IsolatedUser> {
  let context: PgTestContext
  let initialBalance = 4850
  let options: CreateIsolatedUserOptions = {}

  if (isPgTestContext(arg2)) {
    context = arg2
    if (typeof arg3 === 'number') {
      initialBalance = arg3
    }
    if (arg4 && typeof arg4 === 'object') {
      options = arg4
    }
  } else if (typeof arg2 === 'number') {
    initialBalance = arg2
    if (isPgTestContext(arg3)) {
      context = arg3
    } else {
      context = createPgTestContext()
    }
    if (arg4 && typeof arg4 === 'object') {
      options = arg4
    }
  } else if (arg2 && typeof arg2 === 'object') {
    options = arg2
    context = options.context || (isPgTestContext(arg3) ? arg3 : createPgTestContext())
    if (typeof options.initialBalance === 'number') {
      initialBalance = options.initialBalance
    } else if (typeof arg3 === 'number') {
      initialBalance = arg3
    }
  } else {
    context = isPgTestContext(arg3) ? arg3 : createPgTestContext()
  }

  if (!(context instanceof PgTestContextImpl) || !verifiedUsersRegistry.has(context)) {
    throw new Error(
      'createIsolatedUser: Provided context must be an authentic instance created via createPgTestContext().'
    )
  }

  // Unique suffix to ensure email and login uniqueness
  const timestamp = Date.now()
  const randomSuffix = Math.random().toString(36).slice(2, 8)
  const uniqueToken = `${timestamp}_${randomSuffix}`
  const email = `test_driver_${uniqueToken}@parkix.test`
  const login = `t_${uniqueToken}`
  const name = options.name || `Тестовый Водитель ${randomSuffix.toUpperCase()}`
  const password = options.password || 'TestPass123!'
  const vehiclePlate = options.vehiclePlate || `Т ${Math.floor(100 + Math.random() * 899)} ТТ 77`
  const remoteIp = `10.240.${Math.floor(Math.random() * 200)}.${(++testIpCounter % 240) + 1}`

  let registrationSucceeded = false
  let userId: string | null = null

  try {
    if (!app?.inject) {
      throw new Error('createIsolatedUser: app.inject is required to register an isolated user.')
    }

    const registerRes = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      remoteAddress: remoteIp,
      headers: {
        origin: 'http://localhost',
        'content-type': 'application/json',
      },
      payload: {
        name,
        contact: email,
        login,
        password,
        vehiclePlate,
      },
    })

    if (registerRes.statusCode !== 201) {
      throw new Error(
        `Failed to register isolated test user: HTTP ${registerRes.statusCode}. Response: ${registerRes.payload}`
      )
    }

    registrationSucceeded = true

    const body = JSON.parse(registerRes.payload)
    const rawUserId = body.user?.id
    if (!rawUserId || typeof rawUserId !== 'string' || rawUserId.trim().length === 0) {
      throw new Error(`createIsolatedUser: Register response missing or empty user.id: ${registerRes.payload}`)
    }
    userId = rawUserId.trim()

    // 1. Strict PostgreSQL database verification:
    // Confirm genuine PostgreSQL test database connection BEFORE querying or registering
    await assertSafeTestDatabase(app)

    // 2. Query PostgreSQL to verify that a genuine record exists with BOTH the returned id and unique email.
    if (!app.prisma?.user?.findFirst) {
      throw new Error(
        'createIsolatedUser: app.prisma.user.findFirst is unavailable. ' +
          'A functioning Prisma client is strictly required to verify user creation in PostgreSQL.'
      )
    }

    const verifiedDbRecord = await app.prisma.user.findFirst({
      where: {
        id: userId,
        email: email,
      },
      select: {
        id: true,
        email: true,
      },
    })

    if (
      !verifiedDbRecord ||
      verifiedDbRecord.id !== userId ||
      verifiedDbRecord.email !== email ||
      PROTECTED_SEED_USERS.includes(verifiedDbRecord.id) ||
      PROTECTED_SEED_USERS.includes(verifiedDbRecord.email)
    ) {
      throw new Error(
        `createIsolatedUser: PostgreSQL verification failed. No matching user record found in database for id '${userId}' and unique test email '${email}'. ` +
          'HTTP 201 alone is not accepted as proof of database creation.'
      )
    }

    // Only after verified PostgreSQL database check: register into verified users registry
    registerVerifiedUser(context, userId)

    const sessionCookie = extractCookie(registerRes, 'parkix_session')
    const csrfCookie = extractCookie(registerRes, 'parkix_csrf')
    if (!sessionCookie) {
      throw new Error('Register response missing parkix_session cookie')
    }

    const csrfToken = body.csrfToken || csrfCookie || ''

    // Track associated sessions for this user in context
    if (app.prisma?.session?.findMany) {
      try {
        const userSessions = await app.prisma.session.findMany({
          where: { userId },
          select: { id: true },
        })
        for (const s of userSessions) {
          context.trackSession(s.id)
        }
      } catch {
        // Non-fatal: cleanup will match by userId in cleanupTestContext
      }
    }

    // Set custom initial balance if requested and different from default (strictly via Prisma on server)
    let effectiveBalance = body.user.walletBalance ?? 4850
    if (initialBalance !== effectiveBalance) {
      if (!app.prisma?.user?.update) {
        throw new Error('createIsolatedUser: app.prisma.user.update is required to set custom initialBalance.')
      }
      const updated = await app.prisma.user.update({
        where: { id: userId },
        data: { walletBalance: initialBalance },
        select: { walletBalance: true },
      })
      effectiveBalance = updated.walletBalance ?? initialBalance
    }

    // Set custom city if requested
    if (options.city) {
      if (!app.prisma?.user?.update) {
        throw new Error('createIsolatedUser: app.prisma.user.update is required to set custom city.')
      }
      await app.prisma.user.update({
        where: { id: userId },
        data: { city: options.city },
      })
    }

    const cookieHeader = `parkix_session=${sessionCookie}; parkix_csrf=${csrfCookie || csrfToken}`
    return {
      userId,
      name,
      email,
      login,
      password,
      walletBalance: effectiveBalance,
      sessionCookie,
      csrfToken,
      cookie: cookieHeader,
      headers: {
        cookie: cookieHeader,
        'x-csrf-token': csrfToken,
        origin: 'http://localhost',
        'content-type': 'application/json',
      },
      context,
    }
  } catch (err: any) {
    // Only attempt recovery if registration was confirmed with HTTP 201
    if (registrationSucceeded) {
      try {
        await assertSafeTestDatabase(app)
        if (userId) {
          // Re-verify against database before registering in catch
          if (app.prisma?.user?.findFirst) {
            const dbCheck = await app.prisma.user.findFirst({
              where: { id: userId, email },
              select: { id: true, email: true },
            })
            if (
              dbCheck &&
              dbCheck.id === userId &&
              dbCheck.email === email &&
              !PROTECTED_SEED_USERS.includes(dbCheck.id) &&
              !PROTECTED_SEED_USERS.includes(dbCheck.email)
            ) {
              registerVerifiedUser(context, userId)
            }
          }
        } else if (app.prisma?.user?.findFirst) {
          // Orphan recovery: find strictly by unique test email generated in this call
          const orphan = await app.prisma.user.findFirst({
            where: { email },
            select: { id: true, email: true },
          })
          if (
            orphan?.id &&
            typeof orphan.id === 'string' &&
            orphan.id.trim().length > 0 &&
            orphan.email === email &&
            !PROTECTED_SEED_USERS.includes(orphan.id) &&
            !PROTECTED_SEED_USERS.includes(orphan.email)
          ) {
            registerVerifiedUser(context, orphan.id.trim())
          }
        }
      } catch {
        // Any database error during recovery must NOT register anything
      }
    }
    throw err
  }
}

// ---------------------------------------------------------------------------
// 8. cleanupTestContext Implementation
// ---------------------------------------------------------------------------
/**
 * Safely cleans up test records in a single mandatory atomic transaction.
 * Enforces strict foreign key ordering (Booking -> Car -> Session -> User).
 * Deletes records strictly bound to verified safeUserIds stored in private WeakMap.
 * Rejects non-authentic contexts without any fallback.
 * Never swallows deletion errors: on failure, the transaction rolls back,
 * error is rethrown, and context retains all IDs for future cleanup.
 */
export async function cleanupTestContext(
  app: any,
  context: PgTestContext
): Promise<CleanupResult> {
  const result: CleanupResult = {
    deletedBookings: 0,
    deletedCars: 0,
    deletedSessions: 0,
    deletedUsers: 0,
  }

  // 1. Strict instance & WeakMap registry verification: reject non-authentic contexts first (fail-closed)
  // Even if app or app.prisma is missing or undefined, an invalid/fake context MUST throw an error!
  if (!context || !(context instanceof PgTestContextImpl) || !verifiedUsersRegistry.has(context)) {
    throw new Error(
      'cleanupTestContext: Invalid test context. ' +
        'Only authentic PgTestContextImpl instances created via createPgTestContext() are accepted for database cleanup.'
    )
  }

  const verifiedSet = verifiedUsersRegistry.get(context)!
  const totalTrackedCount =
    context.users.size +
    context.bookings.size +
    context.cars.size +
    context.sessions.size +
    verifiedSet.size

  // 2. Safe no-op without any database queries if the authentic context is completely empty
  if (totalTrackedCount === 0) {
    return result
  }

  // 3. For a non-empty context, absence of app.prisma MUST fail-closed with an error
  if (!app?.prisma) {
    throw new Error(
      'cleanupTestContext: app.prisma is not available for cleanup of non-empty test context. ' +
        'Cleanup aborted. Context was NOT cleared.'
    )
  }

  // 4. Obtain strictly verified user IDs directly from the private module WeakMap
  const safeUserIds = Array.from(verifiedSet).filter(
    (id) => typeof id === 'string' && id.trim().length > 0 && !PROTECTED_SEED_USERS.includes(id)
  )

  // Guard: if context contains tracked entities (bookings, cars, sessions, or arbitrary/seed users)
  // but lacks at least one verified safe test user created by createIsolatedUser,
  // refuse cleanup and DO NOT clear context.
  if (safeUserIds.length === 0) {
    throw new Error(
      'cleanupTestContext: Context contains tracked entities, but no verified safe test users were found. ' +
        'Deletion by arbitrary entity IDs without verified safe user ownership is strictly prohibited. ' +
        'Cleanup aborted. Context was NOT cleared.'
    )
  }

  // 5. Pre-cleanup Database and Engine Guard:
  // Confirms real PostgreSQL connection, matches PARKIX_PG_TEST_DATABASE and verifies against ALLOWED_TEST_DATABASES
  await assertSafeTestDatabase(app)

  // 6. Transaction support is strictly mandatory: refuse non-transactional deletion
  if (typeof app.prisma.$transaction !== 'function') {
    throw new Error(
      'cleanupTestContext: app.prisma.$transaction is required for safe atomic cleanup, but was not found. ' +
        'Refusing non-transactional cleanup. Context was NOT cleared.'
    )
  }

  // 7. All deletion operations are executed strictly within a single atomic Prisma transaction
  await app.prisma.$transaction(async (tx: any) => {
    // Assert all required delegates are present: do NOT silently skip missing delegates
    if (
      !tx.booking?.deleteMany ||
      !tx.car?.deleteMany ||
      !tx.session?.deleteMany ||
      !tx.user?.deleteMany
    ) {
      throw new Error(
        'cleanupTestContext: Required Prisma delegate (booking, car, session, user) is missing on transaction client.'
      )
    }

    // 1. DELETE BOOKINGS
    // Bound strictly to safeUserIds: no booking of any seed or other user can be deleted.
    const bRes = await tx.booking.deleteMany({
      where: {
        userId: { in: safeUserIds },
      },
    })
    result.deletedBookings = bRes?.count || 0

    // 2. DELETE CARS
    // Bound strictly to safeUserIds.
    const cRes = await tx.car.deleteMany({
      where: {
        userId: { in: safeUserIds },
      },
    })
    result.deletedCars = cRes?.count || 0

    // 3. DELETE SESSIONS
    // Bound strictly to safeUserIds: prevents invalidating sessions of seed or external users.
    const sRes = await tx.session.deleteMany({
      where: {
        userId: { in: safeUserIds },
      },
    })
    result.deletedSessions = sRes?.count || 0

    // 4. DELETE USERS
    // Bound strictly to safeUserIds.
    const uRes = await tx.user.deleteMany({
      where: {
        id: { in: safeUserIds },
      },
    })
    result.deletedUsers = uRes?.count || 0
  })

  // 8. Only reached on complete success of the transaction: clear tracked IDs from context & WeakMap
  PgTestContextImpl.prototype.clear.call(context)

  return result
}

// ---------------------------------------------------------------------------
// 9. Explicit Tracking Helpers
// ---------------------------------------------------------------------------
export function trackBooking(context: PgTestContext, bookingId: string): void {
  context.trackBooking(bookingId)
}

export function trackCar(context: PgTestContext, carId: string): void {
  context.trackCar(carId)
}

export function trackSession(context: PgTestContext, sessionId: string): void {
  context.trackSession(sessionId)
}

export function trackUser(context: PgTestContext, userId: string): void {
  context.trackUser(userId)
}
