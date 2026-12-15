/**
 * Real PostgreSQL 17 Integration Tests for Parkix Backend.
 *
 * Verifies backend behavior against genuine PostgreSQL database (parkix_integration_test),
 * ensuring real transactions, row-level locks (SELECT FOR UPDATE), SQL exclusion constraints,
 * wallet financial atomicity, session persistence, and IDOR isolation.
 */

import { test, describe, before, after, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import process from 'node:process'
import { buildApp } from '../src/app.js'
import {
  createPgTestContext,
  cleanupTestContext,
  createIsolatedUser,
  assertSafeTestDatabase,
  PgTestContext,
} from './helpers/pgTestContext.js'

describe('PostgreSQL 17 Real Integration Tests', { concurrency: 1 }, () => {
  let app: any

  before(async () => {
    // 1. Mandatory PostgreSQL Test Database Environment Configuration
    process.env.DATABASE_URL =
      process.env.DATABASE_URL ||
      'postgresql://parkix_test:ParkixTest2026_LocalOnly@localhost:5433/parkix_integration_test?schema=public'
    process.env.PARKIX_PG_TEST_DATABASE = 'parkix_integration_test'

    // 2. Initialize authentic Fastify application with PostgreSQL Prisma plugin
    app = await buildApp()
    await app.ready()

    // 3. Strict Pre-Flight Database Safety Assertion
    const actualDb = await assertSafeTestDatabase(app)
    assert.equal(actualDb, 'parkix_integration_test', 'Connected database must be parkix_integration_test')
    assert.equal(app.prisma._isInMemory, undefined, 'Must NOT be InMemoryPrismaClient')

    // Wrap app.inject to provide default origin for CSRF compliance in tests
    const origInject = app.inject.bind(app)
    app.inject = ((opts: any) => {
      if (opts && typeof opts === 'object') {
        const headers = { ...opts.headers }
        if (!headers.origin && !headers.referer && !opts.skipDefaultOrigin) {
          headers.origin = 'http://localhost'
        }
        return origInject({ ...opts, headers })
      }
      return origInject(opts)
    }) as any
  })

  after(async () => {
    if (app) {
      await app.close()
    }
  })

  // -------------------------------------------------------------------------
  // 1. Pre-Run Database and Exclusion Constraint Verification
  // -------------------------------------------------------------------------
  describe('1. Database Engine & Seed Verification', () => {
    test('Connected to real PostgreSQL 17 engine with expected database name', async () => {
      const dbInfo: any[] = await app.prisma.$queryRaw`
        SELECT current_database() as db_name, current_user as user_name, version() as pg_version
      `
      assert.equal(dbInfo[0].db_name, 'parkix_integration_test')
      assert.equal(dbInfo[0].user_name, 'parkix_test')
      assert.match(dbInfo[0].pg_version, /PostgreSQL 17/i)
    })

    test('PostgreSQL has booking_no_overlapping_active_ranges exclusion constraint', async () => {
      const constraints: any[] = await app.prisma.$queryRaw`
        SELECT conname, contype 
        FROM pg_constraint 
        WHERE conrelid = 'public."Booking"'::regclass 
          AND conname = 'booking_no_overlapping_active_ranges';
      `
      assert.equal(constraints.length, 1, 'Exclusion constraint must exist on Booking table')
      assert.equal(constraints[0].contype, 'x', 'Constraint must be of type exclusion (x)')
    })

    test('Seed users, cars, hubs, and spots are intact', async () => {
      const userCount = await app.prisma.user.count()
      assert.ok(userCount >= 3, 'At least 3 seed users must exist')

      const carCount = await app.prisma.car.count()
      assert.ok(carCount >= 2, 'At least 2 seed cars must exist')

      const hubCount = await app.prisma.hub.count()
      assert.equal(hubCount, 14, 'Must have 14 parking hubs')

      const roomCount = await app.prisma.room.count()
      assert.equal(roomCount, 860, 'Must have 860 parking spots')
    })
  })

  // -------------------------------------------------------------------------
  // 2. Section 3.1: Registration and Authentication
  // -------------------------------------------------------------------------
  describe('2. Registration & Authentication (PostgreSQL)', () => {
    let context: PgTestContext

    beforeEach(() => {
      context = createPgTestContext()
    })

    afterEach(async () => {
      await cleanupTestContext(app, context)
    })

    test('Register test user, verify DB row, session persistence, and cookie auth', async () => {
      const user = await createIsolatedUser(app, context, 4850)
      assert.ok(user.userId, 'User ID must be returned')

      // Verify row in PostgreSQL User table
      const dbUser = await app.prisma.user.findUnique({
        where: { id: user.userId },
      })
      assert.ok(dbUser, 'User record must exist in PostgreSQL')
      assert.equal(dbUser?.email, user.email)
      assert.equal(dbUser?.walletBalance, 4850)
      assert.ok(dbUser?.passwordHash, 'Password must be hashed')
      assert.notEqual(dbUser?.passwordHash, 'TestPass123!', 'Plain password must never be stored')

      // Verify Session record in PostgreSQL
      const dbSessions = await app.prisma.session.findMany({
        where: { userId: user.userId },
      })
      assert.ok(dbSessions.length >= 1, 'Session record must be created in PostgreSQL')
      assert.ok(dbSessions[0].tokenHash, 'Session tokenHash must be populated')
      assert.ok(new Date(dbSessions[0].expiresAt).getTime() > Date.now(), 'Session must not be expired')

      // Authenticated request with session cookie
      const profileRes = await app.inject({
        method: 'GET',
        url: '/api/users/profile',
        headers: user.headers,
      })
      assert.equal(profileRes.statusCode, 200)
      const profileBody = JSON.parse(profileRes.payload)
      assert.equal(profileBody.id, user.userId)
      assert.equal(profileBody.email, user.email)
      assert.equal(profileBody.walletBalance, 4850)
    })

    test('Logout invalidates session in PostgreSQL and cookies become unauthorized', async () => {
      const user = await createIsolatedUser(app, context)

      // Logout request (send payload: {} so Fastify json parser does not reject empty body)
      const logoutRes = await app.inject({
        method: 'POST',
        url: '/api/auth/logout',
        headers: user.headers,
        payload: {},
      })
      assert.equal(logoutRes.statusCode, 200)

      // Subsequent authenticated request with old cookies must fail with 401
      const profileAfterLogout = await app.inject({
        method: 'GET',
        url: '/api/users/profile',
        headers: user.headers,
      })
      assert.equal(profileAfterLogout.statusCode, 401)
      const errorBody = JSON.parse(profileAfterLogout.payload)
      assert.match(errorBody.title, /Unauthorized/i)

      // Session in PostgreSQL must be deleted or revoked
      const remainingSessions = await app.prisma.session.findMany({
        where: { userId: user.userId },
      })
      assert.equal(remainingSessions.length, 0, 'Revoked session must be removed from PostgreSQL')
    })
  })

  // -------------------------------------------------------------------------
  // 3. Section 3.2: Garage and Cars Management
  // -------------------------------------------------------------------------
  describe('3. Cars & Garage Management (PostgreSQL)', () => {
    let context: PgTestContext

    beforeEach(() => {
      context = createPgTestContext()
    })

    afterEach(async () => {
      await cleanupTestContext(app, context)
    })

    test('Add car, list cars, delete car, and verify cross-user isolation', async () => {
      const userA = await createIsolatedUser(app, context)
      const userB = await createIsolatedUser(app, context)

      // User A adds a vehicle
      const addRes = await app.inject({
        method: 'POST',
        url: '/api/users/garage',
        headers: userA.headers,
        payload: {
          plate: 'М 123 ММ 77',
          model: 'Porsche Taycan',
          vehClass: 'ev',
          cityTag: 'МСК',
        },
      })
      assert.equal(addRes.statusCode, 201)
      const addedCar = JSON.parse(addRes.payload)
      assert.ok(addedCar.id, 'Car ID must be returned')
      assert.equal(addedCar.plate, 'М 123 ММ 77')

      // Track car for informational context inspection
      context.trackCar(addedCar.id)

      // Verify car in PostgreSQL
      const dbCar = await app.prisma.car.findUnique({
        where: { id: addedCar.id },
      })
      assert.ok(dbCar, 'Car must be stored in PostgreSQL')
      assert.equal(dbCar?.userId, userA.userId)

      // User A lists cars (endpoint returns array directly)
      const listResA = await app.inject({
        method: 'GET',
        url: '/api/users/garage',
        headers: userA.headers,
      })
      assert.equal(listResA.statusCode, 200)
      const listA = JSON.parse(listResA.payload)
      assert.ok(Array.isArray(listA))
      assert.ok(listA.some((c: any) => c.id === addedCar.id))

      // User B cannot see User A's car
      const listResB = await app.inject({
        method: 'GET',
        url: '/api/users/garage',
        headers: userB.headers,
      })
      assert.equal(listResB.statusCode, 200)
      const listB = JSON.parse(listResB.payload)
      assert.ok(Array.isArray(listB))
      assert.equal(listB.some((c: any) => c.id === addedCar.id), false)

      // User B attempts to DELETE User A's car (IDOR attack)
      const deleteHeadersB = { ...userB.headers }
      delete (deleteHeadersB as any)['content-type']

      const deleteCrossRes = await app.inject({
        method: 'DELETE',
        url: `/api/users/garage/${addedCar.id}`,
        headers: deleteHeadersB,
      })
      assert.equal(deleteCrossRes.statusCode, 404, 'Must return 404 to avoid leaking existence')

      // Car must still exist in PostgreSQL
      const carStillExists = await app.prisma.car.findUnique({
        where: { id: addedCar.id },
      })
      assert.ok(carStillExists, 'Car must NOT be deleted by another user')

      // User A deletes their own car
      const deleteHeadersA = { ...userA.headers }
      delete (deleteHeadersA as any)['content-type']

      const deleteOwnRes = await app.inject({
        method: 'DELETE',
        url: `/api/users/garage/${addedCar.id}`,
        headers: deleteHeadersA,
      })
      assert.equal(deleteOwnRes.statusCode, 200)

      // Car is now removed from PostgreSQL
      const carAfterDelete = await app.prisma.car.findUnique({
        where: { id: addedCar.id },
      })
      assert.equal(carAfterDelete, null, 'Car must be removed from PostgreSQL')
    })
  })

  // -------------------------------------------------------------------------
  // 4. Section 3.3: Bookings Operations
  // -------------------------------------------------------------------------
  describe('4. Bookings Operations & Constraints (PostgreSQL)', () => {
    let context: PgTestContext

    beforeEach(() => {
      context = createPgTestContext()
    })

    afterEach(async () => {
      await cleanupTestContext(app, context)
    })

    test('Create booking, check PostgreSQL row, wallet deduction, and collision rejection', async () => {
      const user = await createIsolatedUser(app, context, 4000)

      const start = new Date(Date.now() + 24 * 3600 * 1000)
      const end = new Date(start.getTime() + 2 * 3600 * 1000) // 2 hours

      const bookRes = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: user.headers,
        payload: {
          title: 'Тест бронирования PostgreSQL',
          roomId: 'sp-bc-01',
          startTime: start.toISOString(),
          endTime: end.toISOString(),
          vehiclePlate: 'О 999 ОО 77',
        },
      })
      assert.equal(bookRes.statusCode, 201, `Booking creation failed: ${bookRes.payload}`)
      const booking = JSON.parse(bookRes.payload)
      assert.ok(booking.id)
      assert.equal(booking.status, 'confirmed')
      assert.equal(booking.totalAmount, 400) // 2 hours * 200

      context.trackBooking(booking.id)

      // Verify in PostgreSQL Booking table
      const dbBooking = await app.prisma.booking.findUnique({
        where: { id: booking.id },
      })
      assert.ok(dbBooking)
      assert.equal(dbBooking?.userId, user.userId)
      assert.equal(dbBooking?.totalAmount, 400)
      assert.equal(dbBooking?.paidAmount, 400)
      assert.ok(dbBooking?.pinCode)
      assert.ok(dbBooking?.qrToken)

      // Verify wallet balance in PostgreSQL (4000 - 400 = 3600)
      const dbUser = await app.prisma.user.findUnique({
        where: { id: user.userId },
        select: { walletBalance: true },
      })
      assert.equal(dbUser?.walletBalance, 3600, 'Wallet balance must be exactly deducted')

      // Second booking on the exact same spot and overlapping interval must be rejected (409)
      const conflictRes = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: user.headers,
        payload: {
          title: 'Конфликтное бронирование',
          roomId: 'sp-bc-01',
          startTime: new Date(start.getTime() + 1800000).toISOString(), // +30 mins
          endTime: new Date(end.getTime() + 1800000).toISOString(),
        },
      })
      assert.equal(conflictRes.statusCode, 409)
      const conflictBody = JSON.parse(conflictRes.payload)
      assert.match(conflictBody.title, /Booking Conflict/i)
    })

    test('Rejection on insufficient funds', async () => {
      const user = await createIsolatedUser(app, context, 150) // Need 200 (1 hour on sp-bc-01)

      const start = new Date(Date.now() + 25 * 3600 * 1000)
      const end = new Date(start.getTime() + 3600 * 1000)

      const res = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: user.headers,
        payload: {
          title: 'Недостаточно средств тест',
          roomId: 'sp-bc-01',
          startTime: start.toISOString(),
          endTime: end.toISOString(),
        },
      })
      assert.equal(res.statusCode, 400)
      const body = JSON.parse(res.payload)
      assert.match(body.title, /Insufficient Funds/i)

      // Balance must NOT change
      const dbUser = await app.prisma.user.findUnique({
        where: { id: user.userId },
      })
      assert.equal(dbUser?.walletBalance, 150)
    })

    test('Rejection on unavailable spot (maintenance status in sp-sk-04)', async () => {
      const user = await createIsolatedUser(app, context, 2000)

      const start = new Date(Date.now() + 26 * 3600 * 1000)
      const end = new Date(start.getTime() + 3600 * 1000)

      const res = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: user.headers,
        payload: {
          title: 'Бронь на ремонте',
          roomId: 'sp-sk-04', // Known maintenance spot
          startTime: start.toISOString(),
          endTime: end.toISOString(),
        },
      })
      assert.equal(res.statusCode, 409)
      const body = JSON.parse(res.payload)
      assert.match(body.title, /Spot Unavailable/i)
    })

    test('Rejection on booking in the past', async () => {
      const user = await createIsolatedUser(app, context, 2000)

      const start = new Date(Date.now() - 2 * 3600 * 1000)
      const end = new Date(Date.now() + 3600 * 1000)

      const res = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: user.headers,
        payload: {
          title: 'Бронь в прошлом',
          roomId: 'sp-bc-01',
          startTime: start.toISOString(),
          endTime: end.toISOString(),
        },
      })
      assert.equal(res.statusCode, 400)
      const body = JSON.parse(res.payload)
      assert.match(body.title, /Booking In The Past/i)
    })

    test('Boundary intervals [T1, T2) and [T2, T3) are strictly allowed, overlapping by 1s is rejected', async () => {
      const userA = await createIsolatedUser(app, context, 2000)
      const userB = await createIsolatedUser(app, context, 2000)

      const t1 = new Date(Date.now() + 30 * 3600 * 1000)
      const t2 = new Date(t1.getTime() + 2 * 3600 * 1000)
      const t3 = new Date(t2.getTime() + 2 * 3600 * 1000)

      // User A books [t1, t2)
      const resA = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: userA.headers,
        payload: {
          title: 'Слот A граница',
          roomId: 'sp-bc-04',
          startTime: t1.toISOString(),
          endTime: t2.toISOString(),
        },
      })
      assert.equal(resA.statusCode, 201)

      // User B books adjacent boundary interval [t2, t3) -> MUST SUCCEED (half-open [start, end))
      const resB = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: userB.headers,
        payload: {
          title: 'Слот B граница',
          roomId: 'sp-bc-04',
          startTime: t2.toISOString(),
          endTime: t3.toISOString(),
        },
      })
      assert.equal(resB.statusCode, 201, 'Adjacent interval touching boundary must succeed')

      // Attempt to book with 1-second overlap [t2 - 1000ms, t3) -> MUST FAIL (409)
      const userC = await createIsolatedUser(app, context, 2000)
      const overlapRes = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: userC.headers,
        payload: {
          title: 'Слот C нахлест',
          roomId: 'sp-bc-04',
          startTime: new Date(t2.getTime() - 1000).toISOString(),
          endTime: t3.toISOString(),
        },
      })
      assert.equal(overlapRes.statusCode, 409, '1-second overlap must be rejected')
    })
  })

  // -------------------------------------------------------------------------
  // 5. Section 3.4: Concurrent Bookings & SQL Exclusion Constraint
  // -------------------------------------------------------------------------
  describe('5. Concurrent Bookings & SQL Exclusion Constraint (PostgreSQL)', () => {
    let context: PgTestContext

    beforeEach(() => {
      context = createPgTestContext()
    })

    afterEach(async () => {
      await cleanupTestContext(app, context)
    })

    test('Two parallel requests for the same spot and time: exactly ONE succeeds, other gets 409', async () => {
      const user1 = await createIsolatedUser(app, context, 3000)
      const user2 = await createIsolatedUser(app, context, 3000)

      const start = new Date(Date.now() + 40 * 3600 * 1000)
      const end = new Date(start.getTime() + 2 * 3600 * 1000)

      // Fire both requests simultaneously via Promise.all
      const [res1, res2] = await Promise.all([
        app.inject({
          method: 'POST',
          url: '/api/bookings',
          headers: user1.headers,
          payload: {
            title: 'Параллельная бронь 1',
            roomId: 'sp-bc-03',
            startTime: start.toISOString(),
            endTime: end.toISOString(),
          },
        }),
        app.inject({
          method: 'POST',
          url: '/api/bookings',
          headers: user2.headers,
          payload: {
            title: 'Параллельная бронь 2',
            roomId: 'sp-bc-03',
            startTime: start.toISOString(),
            endTime: end.toISOString(),
          },
        }),
      ])

      const statuses = [res1.statusCode, res2.statusCode].sort()
      assert.deepEqual(statuses, [201, 409], 'Exactly one request must succeed (201) and one fail (409)')

      // Verify in PostgreSQL: exactly ONE booking exists in the table for this room and time
      const activeBookings = await app.prisma.booking.findMany({
        where: {
          roomId: 'sp-bc-03',
          status: { notIn: ['cancelled', 'completed'] },
          startTime: start,
          endTime: end,
        },
      })
      assert.equal(activeBookings.length, 1, 'PostgreSQL must contain exactly 1 active booking')

      // Verify balances: winner lost 400, loser balance unchanged (3000)
      const winnerUserId = activeBookings[0].userId
      const loserUserId = winnerUserId === user1.userId ? user2.userId : user1.userId

      const winner = await app.prisma.user.findUnique({ where: { id: winnerUserId } })
      const loser = await app.prisma.user.findUnique({ where: { id: loserUserId } })

      const deduction = activeBookings[0].totalAmount
      assert.equal(winner?.walletBalance, 3000 - deduction)
      assert.equal(loser?.walletBalance, 3000)
    })

    test('Direct SQL exclusion constraint enforcement in PostgreSQL (SQLSTATE 23P01)', async () => {
      const user = await createIsolatedUser(app, context, 3000)
      const start = new Date(Date.now() + 50 * 3600 * 1000)
      const end = new Date(start.getTime() + 3600 * 1000)

      // 1. Insert first booking directly
      const passId1 = `PKX-EXCL-${Date.now().toString().slice(-4)}1`
      await app.prisma.booking.create({
        data: {
          id: passId1,
          title: 'Direct SQL Exclusion Test 1',
          roomId: 'sp-bc-02',
          startTime: start,
          endTime: end,
          userId: user.userId,
          status: 'confirmed',
          totalAmount: 200,
          paidAmount: 200,
        },
      })

      // 2. Attempt to bypass application layer and insert overlapping booking directly in PostgreSQL
      const passId2 = `PKX-EXCL-${Date.now().toString().slice(-4)}2`
      let sqlConstraintViolated = false
      let errorCode = ''
      try {
        await app.prisma.booking.create({
          data: {
            id: passId2,
            title: 'Direct SQL Exclusion Test 2',
            roomId: 'sp-bc-02',
            startTime: new Date(start.getTime() + 1800000), // +30m overlap
            endTime: new Date(end.getTime() + 1800000),
            userId: user.userId,
            status: 'confirmed',
            totalAmount: 200,
            paidAmount: 200,
          },
        })
      } catch (err: any) {
        sqlConstraintViolated = true
        errorCode = err.code || ''
        const msg = err.message || ''
        assert.ok(
          errorCode === 'P2002' || errorCode === 'P2010' || msg.includes('23P01') || msg.includes('booking_no_overlapping_active_ranges'),
          `Error must reflect PostgreSQL exclusion constraint: ${msg}`
        )
      }
      assert.equal(sqlConstraintViolated, true, 'PostgreSQL must reject overlapping range at engine level')
    })
  })

  // -------------------------------------------------------------------------
  // 6. Section 3.5: Booking Extension
  // -------------------------------------------------------------------------
  describe('6. Booking Extension & State Consistency (PostgreSQL)', () => {
    let context: PgTestContext

    beforeEach(() => {
      context = createPgTestContext()
    })

    afterEach(async () => {
      await cleanupTestContext(app, context)
    })

    test('Successful extension deducts hourlyRate and extends endTime by 1 hour', async () => {
      const user = await createIsolatedUser(app, context, 3000)
      const start = new Date(Date.now() + 60 * 3600 * 1000)
      const end = new Date(start.getTime() + 3600 * 1000)

      const bookRes = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: user.headers,
        payload: {
          title: 'Продление тест',
          roomId: 'sp-bc-05',
          startTime: start.toISOString(),
          endTime: end.toISOString(),
        },
      })
      assert.equal(bookRes.statusCode, 201)
      const booking = JSON.parse(bookRes.payload)

      // Extend by 1 hour (payload: {} to satisfy content-type: application/json)
      const extendRes = await app.inject({
        method: 'POST',
        url: `/api/bookings/${booking.id}/extend`,
        headers: user.headers,
        payload: {},
      })
      assert.equal(extendRes.statusCode, 200)
      const extended = JSON.parse(extendRes.payload)
      assert.equal(new Date(extended.endTime).getTime(), end.getTime() + 3600 * 1000)

      // PostgreSQL check: balance deducted (3000 - 200 - 200 = 2600)
      const dbUser = await app.prisma.user.findUnique({ where: { id: user.userId } })
      assert.equal(dbUser?.walletBalance, 2600)
    })

    test('Extension rejection on insufficient funds leaves booking and balance intact', async () => {
      const user = await createIsolatedUser(app, context, 200) // Exactly 1 hour, 0 left
      const start = new Date(Date.now() + 65 * 3600 * 1000)
      const end = new Date(start.getTime() + 3600 * 1000)

      const bookRes = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: user.headers,
        payload: {
          title: 'Продление без средств тест',
          roomId: 'sp-bc-05',
          startTime: start.toISOString(),
          endTime: end.toISOString(),
        },
      })
      assert.equal(bookRes.statusCode, 201)
      const booking = JSON.parse(bookRes.payload)

      // Extend attempt with 0 balance
      const extendRes = await app.inject({
        method: 'POST',
        url: `/api/bookings/${booking.id}/extend`,
        headers: user.headers,
        payload: {},
      })
      assert.equal(extendRes.statusCode, 400)
      assert.match(JSON.parse(extendRes.payload).title, /Insufficient Funds/i)

      // Verify PostgreSQL state: endTime and balance unchanged
      const dbBooking = await app.prisma.booking.findUnique({ where: { id: booking.id } })
      assert.equal(new Date(dbBooking!.endTime).getTime(), end.getTime())

      const dbUser = await app.prisma.user.findUnique({ where: { id: user.userId } })
      assert.equal(dbUser?.walletBalance, 0)
    })
  })

  // -------------------------------------------------------------------------
  // 7. Section 3.6: Booking Cancellation & Refunds
  // -------------------------------------------------------------------------
  describe('7. Booking Cancellation & Refund Idempotency (PostgreSQL)', () => {
    let context: PgTestContext

    beforeEach(() => {
      context = createPgTestContext()
    })

    afterEach(async () => {
      await cleanupTestContext(app, context)
    })

    test('Cancel booking returns full refund to wallet; duplicate cancel is rejected without duplicate refund', async () => {
      const user = await createIsolatedUser(app, context, 3000)
      const start = new Date(Date.now() + 70 * 3600 * 1000)
      const end = new Date(start.getTime() + 2 * 3600 * 1000) // 400 rub

      const bookRes = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: user.headers,
        payload: {
          title: 'Отмена и возврат тест',
          roomId: 'sp-bc-01',
          startTime: start.toISOString(),
          endTime: end.toISOString(),
        },
      })
      assert.equal(bookRes.statusCode, 201)
      const booking = JSON.parse(bookRes.payload)

      // Balance after booking = 2600
      let dbUser = await app.prisma.user.findUnique({ where: { id: user.userId } })
      assert.equal(dbUser?.walletBalance, 2600)

      // 1. Cancel booking (payload: {} to satisfy content-type: application/json)
      const cancelRes = await app.inject({
        method: 'POST',
        url: `/api/bookings/${booking.id}/cancel`,
        headers: user.headers,
        payload: {},
      })
      assert.equal(cancelRes.statusCode, 200)
      const cancelBody = JSON.parse(cancelRes.payload)
      assert.equal(cancelBody.status, 'cancelled')
      assert.equal(cancelBody.refundAmount, 400)

      // Balance after refund = 3000 (restored)
      dbUser = await app.prisma.user.findUnique({ where: { id: user.userId } })
      assert.equal(dbUser?.walletBalance, 3000, 'Balance must be restored to 3000 after refund')

      // Status in PostgreSQL is cancelled
      const dbBooking = await app.prisma.booking.findUnique({ where: { id: booking.id } })
      assert.equal(dbBooking?.status, 'cancelled')

      // 2. Duplicate cancellation attempt
      const dupCancelRes = await app.inject({
        method: 'POST',
        url: `/api/bookings/${booking.id}/cancel`,
        headers: user.headers,
        payload: {},
      })
      assert.equal(dupCancelRes.statusCode, 400)
      const dupBody = JSON.parse(dupCancelRes.payload)
      assert.match(dupBody.title, /Already Inactive/i)

      // Balance MUST remain 3000 (no double refund)
      dbUser = await app.prisma.user.findUnique({ where: { id: user.userId } })
      assert.equal(dbUser?.walletBalance, 3000, 'Duplicate refund must strictly NOT occur')
    })
  })

  // -------------------------------------------------------------------------
  // 8. Section 3.7: Concurrent Financial Operations
  // -------------------------------------------------------------------------
  describe('8. Concurrent Financial Operations & Non-Negative Balances (PostgreSQL)', () => {
    let context: PgTestContext

    beforeEach(() => {
      context = createPgTestContext()
    })

    afterEach(async () => {
      await cleanupTestContext(app, context)
    })

    test('Two parallel booking deductions with insufficient aggregate balance: balance never negative', async () => {
      // User has 250 rub; each booking costs 200 rub (total 400 rub required)
      const user = await createIsolatedUser(app, context, 250)

      const start = new Date(Date.now() + 80 * 3600 * 1000)
      const end = new Date(start.getTime() + 3600 * 1000)

      // Request 1 on sp-bc-01, Request 2 on sp-bc-02 in parallel
      const [res1, res2] = await Promise.all([
        app.inject({
          method: 'POST',
          url: '/api/bookings',
          headers: user.headers,
          payload: {
            title: 'Параллельное списание 1',
            roomId: 'sp-bc-01',
            startTime: start.toISOString(),
            endTime: end.toISOString(),
          },
        }),
        app.inject({
          method: 'POST',
          url: '/api/bookings',
          headers: user.headers,
          payload: {
            title: 'Параллельное списание 2',
            roomId: 'sp-bc-02',
            startTime: start.toISOString(),
            endTime: end.toISOString(),
          },
        }),
      ])

      const statuses = [res1.statusCode, res2.statusCode].sort()
      assert.deepEqual(statuses, [201, 400], 'One request must succeed (201) and one fail due to funds (400)')

      // Final database balance check: 250 - 200 = 50 (NEVER negative)
      const dbUser = await app.prisma.user.findUnique({ where: { id: user.userId } })
      assert.equal(dbUser?.walletBalance, 50, 'Balance must be exactly 50 rub, never negative')
    })

    test('Concurrent wallet top-ups: atomic increments without lost updates', async () => {
      const user = await createIsolatedUser(app, context, 1000)

      // Run two parallel top-ups of 500 rub simultaneously
      const [res1, res2] = await Promise.all([
        app.inject({
          method: 'POST',
          url: '/api/users/wallet/topup',
          headers: user.headers,
          payload: { amount: 500 },
        }),
        app.inject({
          method: 'POST',
          url: '/api/users/wallet/topup',
          headers: user.headers,
          payload: { amount: 500 },
        }),
      ])

      assert.equal(res1.statusCode, 200)
      assert.equal(res2.statusCode, 200)

      // Final balance in PostgreSQL must be exactly 1000 + 500 + 500 = 2000
      const dbUser = await app.prisma.user.findUnique({ where: { id: user.userId } })
      assert.equal(dbUser?.walletBalance, 2000, 'Concurrent top-ups must both be committed without lost update')
    })

    test('Concurrent extend and cancel on same booking serialized via row lock', async () => {
      const user = await createIsolatedUser(app, context, 3000)
      const start = new Date(Date.now() + 85 * 3600 * 1000)
      const end = new Date(start.getTime() + 3600 * 1000)

      const bookRes = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: user.headers,
        payload: {
          title: 'Конкурентные extend и cancel',
          roomId: 'sp-bc-01',
          startTime: start.toISOString(),
          endTime: end.toISOString(),
        },
      })
      assert.equal(bookRes.statusCode, 201)
      const booking = JSON.parse(bookRes.payload)

      // Concurrently fire extend and cancel
      const [extendRes, cancelRes] = await Promise.all([
        app.inject({
          method: 'POST',
          url: `/api/bookings/${booking.id}/extend`,
          headers: user.headers,
          payload: {},
        }),
        app.inject({
          method: 'POST',
          url: `/api/bookings/${booking.id}/cancel`,
          headers: user.headers,
          payload: {},
        }),
      ])

      // Because withLockedBooking holds an exclusive row lock, both operations cannot interleave destructively
      const statuses = [extendRes.statusCode, cancelRes.statusCode]
      assert.ok(
        (statuses[0] === 200 && statuses[1] === 200) ||
        (statuses[0] === 400 && statuses[1] === 200) ||
        (statuses[0] === 200 && statuses[1] === 400),
        `Statuses must be consistent: ${JSON.stringify(statuses)}`
      )

      // Verify that final balance in PostgreSQL matches database state
      const dbBooking = await app.prisma.booking.findUnique({ where: { id: booking.id } })
      const dbUser = await app.prisma.user.findUnique({ where: { id: user.userId } })
      assert.ok(dbBooking)
      assert.ok(dbUser)
      // Balance must not be negative or corrupt
      assert.ok(dbUser!.walletBalance! >= 0)
    })
  })

  // -------------------------------------------------------------------------
  // 9. Section 3.8: Security, IDOR, CSRF, and RFC 9457 Format
  // -------------------------------------------------------------------------
  describe('9. Security, IDOR, CSRF & Error Sanitization (PostgreSQL)', () => {
    let context: PgTestContext

    beforeEach(() => {
      context = createPgTestContext()
    })

    afterEach(async () => {
      await cleanupTestContext(app, context)
    })

    test('Cross-user IDOR isolation on booking details, cancel, and barrier trigger', async () => {
      const userA = await createIsolatedUser(app, context, 3000)
      const userB = await createIsolatedUser(app, context, 3000)

      const start = new Date(Date.now() + 90 * 3600 * 1000)
      const end = new Date(start.getTime() + 3600 * 1000)

      const bookRes = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: userA.headers,
        payload: {
          title: 'IDOR isolation pass',
          roomId: 'sp-bc-01',
          startTime: start.toISOString(),
          endTime: end.toISOString(),
        },
      })
      assert.equal(bookRes.statusCode, 201)
      const booking = JSON.parse(bookRes.payload)

      // 1. User B tries to view User A's booking -> 403 Forbidden
      const viewRes = await app.inject({
        method: 'GET',
        url: `/api/bookings/${booking.id}`,
        headers: userB.headers,
      })
      assert.equal(viewRes.statusCode, 403)
      assert.equal(viewRes.headers['content-type'], 'application/problem+json; charset=utf-8')

      // 2. User B tries to cancel User A's booking -> 403 Forbidden
      const cancelRes = await app.inject({
        method: 'POST',
        url: `/api/bookings/${booking.id}/cancel`,
        headers: userB.headers,
        payload: {},
      })
      assert.equal(cancelRes.statusCode, 403)

      // 3. User B tries to open barrier on User A's booking -> 403 Forbidden
      const barrierRes = await app.inject({
        method: 'POST',
        url: `/api/bookings/${booking.id}/open-barrier`,
        headers: userB.headers,
        payload: {},
      })
      assert.equal(barrierRes.statusCode, 403)
    })

    test('CSRF enforcement: state-changing POST without valid token is rejected with 403', async () => {
      const user = await createIsolatedUser(app, context, 2000)

      // Request without x-csrf-token header
      const headersWithoutCsrf = {
        cookie: user.headers.cookie,
        origin: 'http://localhost',
        'content-type': 'application/json',
      }

      const res = await app.inject({
        method: 'POST',
        url: '/api/users/wallet/topup',
        headers: headersWithoutCsrf,
        payload: { amount: 500 },
      })
      assert.equal(res.statusCode, 403)
      const body = JSON.parse(res.payload)
      assert.match(body.title, /CSRF/i)
    })

    test('Expired session in PostgreSQL returns 401 Unauthorized', async () => {
      const user = await createIsolatedUser(app, context)

      // Directly update session in PostgreSQL to have expired in the past
      await app.prisma.session.updateMany({
        where: { userId: user.userId },
        data: { expiresAt: new Date(Date.now() - 3600000) },
      })

      // Authenticated request with expired session
      const res = await app.inject({
        method: 'GET',
        url: '/api/users/profile',
        headers: user.headers,
      })
      assert.equal(res.statusCode, 401)
      const body = JSON.parse(res.payload)
      assert.match(body.title, /Unauthorized/i)
    })

    test('RFC 9457 error format and SQL internal data sanitization', async () => {
      const user = await createIsolatedUser(app, context)

      // Invalid request that triggers room not found
      const res = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: user.headers,
        payload: {
          title: 'Неверный спот',
          roomId: 'non-existent-room-id',
          startTime: new Date(Date.now() + 100000).toISOString(),
          endTime: new Date(Date.now() + 200000).toISOString(),
        },
      })
      assert.equal(res.statusCode, 400)
      assert.equal(res.headers['content-type'], 'application/problem+json; charset=utf-8')

      const body = JSON.parse(res.payload)
      // Check RFC 9457 standard fields
      assert.ok(body.type, 'RFC 9457 type must be present')
      assert.ok(body.title, 'RFC 9457 title must be present')
      assert.equal(body.status, 400)
      assert.ok(body.detail, 'RFC 9457 detail must be present')
      assert.ok(body.instance, 'RFC 9457 instance must be present')

      // Ensure NO internal database schema, password, or connection string is leaked
      const rawText = res.payload
      assert.equal(rawText.includes('ParkixTest2026'), false, 'Database password must never leak')
      assert.equal(rawText.includes('SELECT'), false, 'SQL queries must never leak to client')
      assert.equal(rawText.includes('pg_'), false, 'PostgreSQL internal catalog names must never leak')
    })
  })

  // -------------------------------------------------------------------------
  // 10. Post-Test Integrity Check
  // -------------------------------------------------------------------------
  describe('10. Seed Integrity & Post-Cleanup Database Cleanliness', () => {
    test('All seed users, seed cars, hubs, and spots are preserved completely', async () => {
      // 1. Check all protected seed users exist with their exact seed IDs
      for (const expectedSeedUser of ['u-1', 'u-2', 'u-3']) {
        const found = await app.prisma.user.findUnique({
          where: { id: expectedSeedUser },
        })
        assert.ok(found, `Seed user ${expectedSeedUser} must be intact in PostgreSQL`)
      }

      // 2. Check seed cars exist
      for (const expectedCar of ['car-1', 'car-2']) {
        const found = await app.prisma.car.findUnique({
          where: { id: expectedCar },
        })
        assert.ok(found, `Seed car ${expectedCar} must be intact in PostgreSQL`)
      }

      // 3. Check hub and spot counts
      const finalHubs = await app.prisma.hub.count()
      assert.equal(finalHubs, 14, 'Hub count must remain 14')

      const finalSpots = await app.prisma.room.count()
      assert.equal(finalSpots, 860, 'Spot count must remain 860')

      // 4. Verify that NO leftover test users with @parkix.test exist in PostgreSQL
      const leftoverTestUsers = await app.prisma.user.findMany({
        where: {
          email: { endsWith: '@parkix.test' },
        },
      })
      assert.equal(
        leftoverTestUsers.length,
        0,
        `Cleanup must have deleted all test users: found ${leftoverTestUsers.length} leftovers`
      )
    })
  })
})
