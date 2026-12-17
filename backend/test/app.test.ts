import { test, describe, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { buildApp } from '../src/app.js'
import { ensureDefaultSeedSpots, ensureDefaultSeedUsers } from '../src/plugins/prisma.js'
import {
  getCsrfSecret,
  hashPassword,
  verifyPassword,
  needsPasswordRehash,
  resetAllLoginAttempts,
  LEGACY_PBKDF2_ITERATIONS,
  KNOWN_PLACEHOLDER_SECRETS,
} from '../src/services/auth.js'

describe('Backend API Tests', { concurrency: 1 }, () => {
  let app: any

  before(async () => {
    app = await buildApp()
    await app.ready()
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
    await app.close()
  })

  // Helper cookie extractor
  function extractCookie(res: any, name: string): string | null {
    const setCookie = res.headers['set-cookie']
    if (!setCookie) return null
    const cookies = Array.isArray(setCookie) ? setCookie : [setCookie]
    for (const c of cookies) {
      const match = c.match(new RegExp(`^${name}=([^;]+)`))
      if (match) return match[1]
    }
    return null
  }

  let testClientIpCounter = 1

  // Helper: Login as standard Driver
  async function loginAsDriver(): Promise<{ cookie: string; csrf: string; userId: string }> {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      remoteAddress: `10.200.0.${++testClientIpCounter}`,
      payload: { login: '10000001', password: 'user123' },
    })
    assert.equal(res.statusCode, 200, 'Driver login must succeed')
    const body = JSON.parse(res.payload)
    const sessionCookie = extractCookie(res, 'parkix_session')!
    const csrfCookie = extractCookie(res, 'parkix_csrf')!
    return {
      cookie: `parkix_session=${sessionCookie}; parkix_csrf=${csrfCookie}`,
      csrf: csrfCookie,
      userId: body.user.id,
    }
  }

  // Helper: Register a new distinct user
  async function registerNewDriver(customName?: string): Promise<{ cookie: string; csrf: string; userId: string; email: string }> {
    const email = `driver_${Date.now()}_${Math.random().toString(36).slice(2, 6)}@parkix.ru`
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      remoteAddress: `10.200.0.${++testClientIpCounter}`,
      payload: {
        name: customName || 'Водитель Тестовый',
        contact: email,
        password: 'Password123!',
      },
    })
    assert.equal(res.statusCode, 201, 'Driver registration must succeed')
    const body = JSON.parse(res.payload)
    const sessionCookie = extractCookie(res, 'parkix_session')!
    const csrfCookie = extractCookie(res, 'parkix_csrf')!
    return {
      cookie: `parkix_session=${sessionCookie}; parkix_csrf=${csrfCookie}`,
      csrf: csrfCookie,
      userId: body.user.id,
      email,
    }
  }

  // -------------------------------------------------------------
  // SYSTEM & CATALOG TESTS (PUBLIC READ)
  // -------------------------------------------------------------
  test('GET /api/health should return ok: true', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/health',
    })
    assert.equal(res.statusCode, 200)
    const body = JSON.parse(res.payload)
    assert.equal(body.ok, true)
  })

  test('GET /api/rooms should return rooms list without authentication', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/rooms',
    })
    assert.equal(res.statusCode, 200)
    const body = JSON.parse(res.payload)
    assert.ok(Array.isArray(body.items))
    assert.ok(body.total >= 0)
  })

  test('GET /api/parking-spots should return parking spots filtered by zone', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/parking-spots?zone=business',
    })
    assert.equal(res.statusCode, 200)
    const body = JSON.parse(res.payload)
    assert.ok(Array.isArray(body.items))
    assert.ok(body.items.length > 0)
    assert.ok(body.items.every((item: any) => item.zone === 'business'))
  })

  // -------------------------------------------------------------
  // STAGE 2 TESTS: AUTHENTICATION, SESSIONS & CSRF
  // -------------------------------------------------------------
  const stage2Email = `driver_${Date.now()}_${Math.random().toString(36).slice(2, 6)}@parkix.ru`
  const stage2Password = 'SecurePassword123!'

  test('Stage 2: Registration creates user with role user, sets cookies, strips passwordHash', async () => {
    const regRes = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        name: 'Новый Водитель',
        contact: stage2Email,
        password: stage2Password,
        vehiclePlate: 'Е 777 КХ 99',
        role: 'admin', // Attack vector: trying to register as admin
      },
    })

    assert.equal(regRes.statusCode, 201)
    const regBody = JSON.parse(regRes.payload)
    assert.equal(regBody.ok, true)
    assert.equal(regBody.user.role, 'user') // Verified: forced to 'user'
    assert.equal(regBody.user.email, stage2Email)
    assert.equal(regBody.user.vehiclePlate, 'Е 777 КХ 99')
    assert.equal((regBody.user as any).passwordHash, undefined)
    assert.equal((regBody.user as any).salt, undefined)
    assert.ok(regBody.csrfToken)

    const sessionCookie = extractCookie(regRes, 'parkix_session')
    const csrfCookie = extractCookie(regRes, 'parkix_csrf')
    assert.ok(sessionCookie, 'Session cookie must be set')
    assert.ok(csrfCookie, 'CSRF cookie must be set')
  })

  test('Stage 2: Login with incorrect password returns 401 Unauthorized', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: {
        login: stage2Email,
        password: 'IncorrectPassword',
      },
    })

    assert.equal(res.statusCode, 401)
    const body = JSON.parse(res.payload)
    assert.equal(body.status, 401)
    assert.equal(body.detail, 'Неверный логин или пароль')
  })

  test('Stage 2: Login with valid credentials returns cookies and user session', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: {
        login: stage2Email,
        password: stage2Password,
      },
    })

    assert.equal(res.statusCode, 200)
    const body = JSON.parse(res.payload)
    assert.equal(body.ok, true)
    assert.equal(body.user.email, stage2Email)
    assert.equal((body.user as any).passwordHash, undefined)

    const sessionCookie = extractCookie(res, 'parkix_session')
    const csrfCookie = extractCookie(res, 'parkix_csrf')
    assert.ok(sessionCookie)
    assert.ok(csrfCookie)

    // Test GET /api/auth/me with session cookie
    const meRes = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: {
        cookie: `parkix_session=${sessionCookie}`,
      },
    })

    assert.equal(meRes.statusCode, 200)
    const meBody = JSON.parse(meRes.payload)
    assert.equal(meBody.ok, true)
    assert.equal(meBody.user.email, stage2Email)
  })

  test('Stage 2: Expired session returns 401 Unauthorized', async () => {
    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: {
        login: stage2Email,
        password: stage2Password,
      },
    })
    const sessionCookie = extractCookie(loginRes, 'parkix_session')
    assert.ok(sessionCookie)

    // Manually expire all sessions in database
    if (app.prisma.sessions) {
      for (const s of app.prisma.sessions) {
        s.expiresAt = new Date(Date.now() - 60000)
      }
    }
    if (app.prisma.session?.updateMany) {
      await app.prisma.session.updateMany({
        data: { expiresAt: new Date(Date.now() - 60000) },
      })
    }

    const meRes = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: {
        cookie: `parkix_session=${sessionCookie}`,
      },
    })

    assert.equal(meRes.statusCode, 401)
  })

  test('Stage 2: Logout revokes session and revoked session cannot be reused', async () => {
    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: {
        login: stage2Email,
        password: stage2Password,
      },
    })
    const sessionCookie = extractCookie(loginRes, 'parkix_session')
    const csrfCookie = extractCookie(loginRes, 'parkix_csrf')
    assert.ok(sessionCookie)
    assert.ok(csrfCookie)

    // Logout
    const logoutRes = await app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: {
        cookie: `parkix_session=${sessionCookie}; parkix_csrf=${csrfCookie}`,
        'x-csrf-token': csrfCookie,
      },
    })
    assert.equal(logoutRes.statusCode, 200)
    const logoutBody = JSON.parse(logoutRes.payload)
    assert.equal(logoutBody.ok, true)

    // Attempt to reuse revoked session
    const reuseRes = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: {
        cookie: `parkix_session=${sessionCookie}`,
      },
    })
    assert.equal(reuseRes.statusCode, 401)
  })

  // -------------------------------------------------------------
  // STAGE 3 TESTS: RBAC, AUTHENTICATE, REQUIRE_ADMIN & GUARDS
  // -------------------------------------------------------------

  test('Stage 3: Protected routes without session return 401 Unauthorized', async () => {
    // 1. GET /api/bookings without session
    const res1 = await app.inject({ method: 'GET', url: '/api/bookings' })
    assert.equal(res1.statusCode, 401)

    // 2. POST /api/bookings without session
    const res2 = await app.inject({
      method: 'POST',
      url: '/api/bookings',
      payload: {
        title: 'Тест без сессии',
        roomId: 'sp-bc-01',
        startTime: new Date().toISOString(),
        endTime: new Date(Date.now() + 3600000).toISOString(),
      },
    })
    assert.equal(res2.statusCode, 401)

    // 3. GET /api/auth/me without session
    const res3 = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
    })
    assert.equal(res3.statusCode, 401)

    // 4. GET /api/users/profile without session
    const res4 = await app.inject({ method: 'GET', url: '/api/users/profile' })
    assert.equal(res4.statusCode, 401)

    // 5. GET /api/users without session
    const res5 = await app.inject({ method: 'GET', url: '/api/users' })
    assert.equal(res5.statusCode, 401)
  })

  test('Stage 3: Administrative routes are completely removed and return 404 Not Found', async () => {
    const driver = await loginAsDriver()

    // 1. POST /api/rooms returns 404
    const res1 = await app.inject({
      method: 'POST',
      url: '/api/rooms',
      headers: {
        cookie: driver.cookie,
        'x-csrf-token': driver.csrf,
      },
      payload: { code: 'SP-NEW', name: 'Место', capacity: 1 },
    })
    assert.equal(res1.statusCode, 404)

    // 2. PUT /api/rooms/:id returns 404
    const res2 = await app.inject({
      method: 'PUT',
      url: '/api/rooms/sp-bc-01',
      headers: {
        cookie: driver.cookie,
        'x-csrf-token': driver.csrf,
      },
      payload: { name: 'Обновленное место' },
    })
    assert.equal(res2.statusCode, 404)

    // 3. DELETE /api/rooms/:id returns 404
    const res3 = await app.inject({
      method: 'DELETE',
      url: '/api/rooms/sp-bc-01',
      headers: {
        cookie: driver.cookie,
        'x-csrf-token': driver.csrf,
      },
    })
    assert.equal(res3.statusCode, 404)

    // 4. POST /api/users returns 404
    const res4 = await app.inject({
      method: 'POST',
      url: '/api/users',
      headers: {
        cookie: driver.cookie,
        'x-csrf-token': driver.csrf,
      },
      payload: { login: 'someuser', name: 'Тест', password: 'password123' },
    })
    assert.equal(res4.statusCode, 404)
  })

  test('Stage 3: User list and profile succeed without administrative role', async () => {
    const driver = await loginAsDriver()

    // 1. Authenticated user can list users (all users have role 'user')
    const usersRes = await app.inject({
      method: 'GET',
      url: '/api/users',
      headers: { cookie: driver.cookie },
    })
    assert.equal(usersRes.statusCode, 200)
    const users = JSON.parse(usersRes.payload)
    assert.ok(Array.isArray(users))
    assert.ok(users.length > 0)
    for (const u of users) {
      assert.equal(u.role, 'user', `User ${u.login} must have role 'user'`)
    }

    // 2. Authenticated user session reports role 'user'
    const meRes = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie: driver.cookie },
    })
    assert.equal(meRes.statusCode, 200)
    const me = JSON.parse(meRes.payload)
    assert.equal(me.user.role, 'user')
  })

  // -------------------------------------------------------------
  // STAGE 3 TESTS: RESOURCE OWNERSHIP & PRIVACY
  // -------------------------------------------------------------
  test('Stage 3: Resource Ownership: User cannot view, edit, extend, leave or cancel another users booking', async () => {
    const driverA = await registerNewDriver('Водитель А')
    const driverB = await registerNewDriver('Водитель Б')

    const offset = Math.floor(Math.random() * 50000) + 120000
    const start = new Date(Date.now() + 1000 * 60 * 60 * offset).toISOString()
    const end = new Date(new Date(start).getTime() + 1000 * 60 * 60 * 2).toISOString()

    // 1. Driver A creates booking
    const bookRes = await app.inject({
      method: 'POST',
      url: '/api/bookings',
      headers: {
        cookie: driverA.cookie,
        'x-csrf-token': driverA.csrf,
      },
      payload: {
        title: 'Бронь Водителя А',
        roomId: 'sp-bc-01',
        startTime: start,
        endTime: end,
      },
    })
    assert.equal(bookRes.statusCode, 201)
    const bookingA = JSON.parse(bookRes.payload)
    assert.equal(bookingA.userId, driverA.userId)

    // 2. Driver B lists bookings -> Driver A's booking must NOT appear
    const listRes = await app.inject({
      method: 'GET',
      url: '/api/bookings',
      headers: { cookie: driverB.cookie },
    })
    assert.equal(listRes.statusCode, 200)
    const driverBList = JSON.parse(listRes.payload)
    assert.ok(!driverBList.some((b: any) => b.id === bookingA.id), 'Driver B must not see Driver A booking')

    // 3. Driver B tries to update Driver A booking -> 403 Forbidden
    const updateRes = await app.inject({
      method: 'PUT',
      url: `/api/bookings/${bookingA.id}`,
      headers: {
        cookie: driverB.cookie,
        'x-csrf-token': driverB.csrf,
      },
      payload: { title: 'Попытка взлома брони А' },
    })
    assert.equal(updateRes.statusCode, 403)

    // 4. Driver B tries to extend Driver A booking -> 403 Forbidden
    const extendRes = await app.inject({
      method: 'POST',
      url: `/api/bookings/${bookingA.id}/extend`,
      headers: {
        cookie: driverB.cookie,
        'x-csrf-token': driverB.csrf,
      },
    })
    assert.equal(extendRes.statusCode, 403)

    // 5. Driver B tries to leave Driver A booking -> 403 Forbidden
    const leaveRes = await app.inject({
      method: 'POST',
      url: `/api/bookings/${bookingA.id}/leave`,
      headers: {
        cookie: driverB.cookie,
        'x-csrf-token': driverB.csrf,
      },
    })
    assert.equal(leaveRes.statusCode, 403)

    // 6. Driver B tries to cancel Driver A booking -> 403 Forbidden
    const cancelRes = await app.inject({
      method: 'DELETE',
      url: `/api/bookings/${bookingA.id}`,
      headers: {
        cookie: driverB.cookie,
        'x-csrf-token': driverB.csrf,
      },
    })
    assert.equal(cancelRes.statusCode, 403)

    // 7. Driver A CAN cancel their own booking
    const ownerCancelRes = await app.inject({
      method: 'DELETE',
      url: `/api/bookings/${bookingA.id}`,
      headers: {
        cookie: driverA.cookie,
        'x-csrf-token': driverA.csrf,
      },
    })
    assert.equal(ownerCancelRes.statusCode, 200)
  })

  // -------------------------------------------------------------
  // STAGE 3 TESTS: SERVER-SIDE PRICE CALCULATION
  // -------------------------------------------------------------
  test('Stage 3: Server-side Price Calculation overrides client-tampered totalAmount', async () => {
    const driver = await loginAsDriver()

    const offset = Math.floor(Math.random() * 50000) + 180000
    const start = new Date(Date.now() + 1000 * 60 * 60 * offset).toISOString()
    const end = new Date(new Date(start).getTime() + 1000 * 60 * 60 * 3).toISOString() // Exactly 3 hours

    // Target spot: sp-bc-01 (hourlyRate is 200 rub/h) -> 3 * 200 = 600 rub
    // Client attempts to tamper with totalAmount by sending 0 or negative
    const res = await app.inject({
      method: 'POST',
      url: '/api/bookings',
      headers: {
        cookie: driver.cookie,
        'x-csrf-token': driver.csrf,
      },
      payload: {
        title: 'Попытка занизить цену',
        roomId: 'sp-bc-01',
        startTime: start,
        endTime: end,
        totalAmount: 0, // Client tries to pay 0
      },
    })

    assert.equal(res.statusCode, 201)
    const booking = JSON.parse(res.payload)
    assert.equal(booking.totalAmount, 600, 'Server must calculate exactly 3h * 200 rub/h = 600 rub')
  })

  // -------------------------------------------------------------
  // STAGE 3 TESTS: CONCURRENCY & EXCLUSION CONSTRAINT
  // -------------------------------------------------------------
  test('Stage 3: Concurrent bookings on same spot: exactly one succeeds, second gets 409 Conflict', async () => {
    const driverA = await registerNewDriver('Водитель Гонки 1')
    const driverB = await registerNewDriver('Водитель Гонки 2')

    const offset = Math.floor(Math.random() * 50000) + 240000
    const start = new Date(Date.now() + 1000 * 60 * 60 * offset).toISOString()
    const end = new Date(new Date(start).getTime() + 1000 * 60 * 60 * 2).toISOString()

    // Send two concurrent requests in parallel
    const [res1, res2] = await Promise.all([
      app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: {
          cookie: driverA.cookie,
          'x-csrf-token': driverA.csrf,
        },
        payload: {
          title: 'Параллельная бронь 1',
          roomId: 'sp-bc-02',
          startTime: start,
          endTime: end,
        },
      }),
      app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: {
          cookie: driverB.cookie,
          'x-csrf-token': driverB.csrf,
        },
        payload: {
          title: 'Параллельная бронь 2',
          roomId: 'sp-bc-02',
          startTime: start,
          endTime: end,
        },
      }),
    ])

    const statuses = [res1.statusCode, res2.statusCode].sort()
    assert.deepEqual(statuses, [201, 409], 'Exactly one request must succeed (201) and the second must receive 409 Conflict')
  })

  test('Stage 3: Extension Conflict: extending booking into existing reservation returns 409 Conflict', async () => {
    const driver = await loginAsDriver()

    const offset = Math.floor(Math.random() * 50000) + 300000
    const t0 = new Date(Date.now() + 1000 * 60 * 60 * offset).toISOString()
    const t1 = new Date(new Date(t0).getTime() + 1000 * 60 * 60 * 1).toISOString() // +1h
    const t2 = new Date(new Date(t0).getTime() + 1000 * 60 * 60 * 2).toISOString() // +2h

    // 1. Booking from t0 to t1
    const res1 = await app.inject({
      method: 'POST',
      url: '/api/bookings',
      headers: {
        cookie: driver.cookie,
        'x-csrf-token': driver.csrf,
      },
      payload: {
        title: 'Первая бронь',
        roomId: 'sp-bc-03',
        startTime: t0,
        endTime: t1,
      },
    })
    assert.equal(res1.statusCode, 201)
    const booking1 = JSON.parse(res1.payload)

    // 2. Booking immediately following from t1 to t2
    const res2 = await app.inject({
      method: 'POST',
      url: '/api/bookings',
      headers: {
        cookie: driver.cookie,
        'x-csrf-token': driver.csrf,
      },
      payload: {
        title: 'Вторая бронь следом',
        roomId: 'sp-bc-03',
        startTime: t1,
        endTime: t2,
      },
    })
    assert.equal(res2.statusCode, 201)

    // 3. Driver attempts to extend booking1 by 1 hour (would overlap with booking2) -> 409 Conflict
    const extRes = await app.inject({
      method: 'POST',
      url: `/api/bookings/${booking1.id}/extend`,
      headers: {
        cookie: driver.cookie,
        'x-csrf-token': driver.csrf,
      },
    })
    assert.equal(extRes.statusCode, 409)
    const problem = JSON.parse(extRes.payload)
    assert.equal(problem.status, 409)
    assert.ok(problem.detail.includes('уже занято'))
  })

  test('Stage 3: Status machine: Driver leave marks booking completed and prevents further extensions', async () => {
    const driver = await loginAsDriver()

    const offset = Math.floor(Math.random() * 50000) + 360000
    const start = new Date(Date.now() + 1000 * 60 * 60 * offset).toISOString()
    const end = new Date(new Date(start).getTime() + 1000 * 60 * 60 * 2).toISOString()

    const createRes = await app.inject({
      method: 'POST',
      url: '/api/bookings',
      headers: {
        cookie: driver.cookie,
        'x-csrf-token': driver.csrf,
      },
      payload: {
        title: 'Тест завершения',
        roomId: 'sp-bc-04',
        startTime: start,
        endTime: end,
      },
    })
    assert.equal(createRes.statusCode, 201)
    const booking = JSON.parse(createRes.payload)

    // Simulate that parking is active (startTime in past)
    await app.prisma.booking.update({
      where: { id: booking.id },
      data: { startTime: new Date(Date.now() - 1000) },
    })

    // Driver leaves spot early
    const leaveRes = await app.inject({
      method: 'POST',
      url: `/api/bookings/${booking.id}/leave`,
      headers: {
        cookie: driver.cookie,
        'x-csrf-token': driver.csrf,
      },
    })
    assert.equal(leaveRes.statusCode, 200)
    const leftBooking = JSON.parse(leaveRes.payload)
    assert.equal(leftBooking.status, 'completed')

    // Cannot extend a completed booking -> 400 Bad Request
    const extRes = await app.inject({
      method: 'POST',
      url: `/api/bookings/${booking.id}/extend`,
      headers: {
        cookie: driver.cookie,
        'x-csrf-token': driver.csrf,
      },
    })
    assert.equal(extRes.statusCode, 400)
  })

  test('Stage 4: Authenticated user can update profile via PUT /api/auth/me and unauthenticated gets 401', async () => {
    // Unauthenticated update -> 401
    const unauthRes = await app.inject({
      method: 'PUT',
      url: '/api/auth/me',
      payload: { name: 'Хакер' },
    })
    assert.equal(unauthRes.statusCode, 401)

    // Authenticated driver updates profile
    const driver = await loginAsDriver()
    const updateRes = await app.inject({
      method: 'PUT',
      url: '/api/auth/me',
      headers: {
        cookie: driver.cookie,
        'x-csrf-token': driver.csrf,
      },
      payload: {
        name: 'Алексей Обновленный',
        phone: '+7 (999) 555-44-33',
        vehiclePlate: 'Е 777 КХ 77',
      },
    })
    assert.equal(updateRes.statusCode, 200)
    const body = JSON.parse(updateRes.payload)
    assert.equal(body.ok, true)
    assert.equal(body.user.name, 'Алексей Обновленный')
    assert.equal(body.user.vehiclePlate, 'Е 777 КХ 77')
    assert.equal(body.user.phone, '+7 (999) 555-44-33')
  })

  test('Stage 4: User management modification endpoints are removed (404)', async () => {
    const driver = await loginAsDriver()

    // 1. PUT /api/users/:id returns 404
    const putRes = await app.inject({
      method: 'PUT',
      url: `/api/users/${driver.userId}`,
      headers: {
        cookie: driver.cookie,
        'x-csrf-token': driver.csrf,
      },
      payload: { name: 'Изменение имени' },
    })
    assert.equal(putRes.statusCode, 404)

    // 2. DELETE /api/users/:id returns 404
    const delRes = await app.inject({
      method: 'DELETE',
      url: `/api/users/${driver.userId}`,
      headers: {
        cookie: driver.cookie,
        'x-csrf-token': driver.csrf,
      },
    })
    assert.equal(delRes.statusCode, 404)
  })

  test('Stage 5: CSRF cryptographic verification rejects forged tokens and cross-origin attempts', async () => {
    const driver = await loginAsDriver()

    // 1. Missing CSRF header entirely on mutating request -> 403 Forbidden
    const noHeaderRes = await app.inject({
      method: 'POST',
      url: '/api/bookings',
      headers: { cookie: driver.cookie },
      payload: {
        title: 'Тест CSRF',
        roomId: 'sp-bc-01',
        startTime: new Date().toISOString(),
        endTime: new Date(Date.now() + 3600000).toISOString(),
      },
    })
    assert.equal(noHeaderRes.statusCode, 403)

    // 2. Mismatched CSRF header vs cookie -> 403 Forbidden
    const mismatchRes = await app.inject({
      method: 'POST',
      url: '/api/bookings',
      headers: {
        cookie: driver.cookie,
        'x-csrf-token': 'wrong-token-value',
      },
      payload: {
        title: 'Тест CSRF',
        roomId: 'sp-bc-01',
        startTime: new Date().toISOString(),
        endTime: new Date(Date.now() + 3600000).toISOString(),
      },
    })
    assert.equal(mismatchRes.statusCode, 403)

    // 3. Forged Double-Submit: Attacker creates matching cookie and header -> 403 Forbidden because HMAC verification fails!
    const sessionMatch = driver.cookie.match(/parkix_session=([^;]+)/)
    const sessionVal = sessionMatch ? sessionMatch[1] : ''
    const forgedToken = 'attacker_forged_cookie_value_12345'
    const forgedRes = await app.inject({
      method: 'POST',
      url: '/api/bookings',
      headers: {
        cookie: `parkix_session=${sessionVal}; parkix_csrf=${forgedToken}`,
        'x-csrf-token': forgedToken,
      },
      payload: {
        title: 'Тест CSRF',
        roomId: 'sp-bc-01',
        startTime: new Date().toISOString(),
        endTime: new Date(Date.now() + 3600000).toISOString(),
      },
    })
    assert.equal(forgedRes.statusCode, 403, 'Forged cookie matching header must be rejected by HMAC check')

    // 4. Cross-Origin request with malicious Origin header -> 403 Forbidden
    const crossOriginRes = await app.inject({
      method: 'POST',
      url: '/api/bookings',
      headers: {
        cookie: driver.cookie,
        'x-csrf-token': driver.csrf,
        origin: 'https://malicious-attacker-site.com',
      },
      payload: {
        title: 'Тест CSRF',
        roomId: 'sp-bc-01',
        startTime: new Date().toISOString(),
        endTime: new Date(Date.now() + 3600000).toISOString(),
      },
    })
    assert.equal(crossOriginRes.statusCode, 403)
  })

  test('Stage 5: User password change lifecycle via /api/auth/me', async () => {
    // User updates password -> old password fails, new password works
    const testLogin = `pwuser_${Date.now().toString().slice(-4)}`
    const regRes = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        name: 'Пароль Тест',
        contact: `${testLogin}@parkix.ru`,
        password: 'InitialPassword123',
      },
    })
    assert.equal(regRes.statusCode, 201)
    const userCookies = regRes.headers['set-cookie']
    const sessC = (Array.isArray(userCookies) ? userCookies : [userCookies]).find((c: any) => c.includes('parkix_session'))?.match(/^parkix_session=([^;]+)/)?.[1]
    const csrfC = (Array.isArray(userCookies) ? userCookies : [userCookies]).find((c: any) => c.includes('parkix_csrf'))?.match(/^parkix_csrf=([^;]+)/)?.[1]

    // Change password via PUT /api/auth/me
    const chgRes = await app.inject({
      method: 'PUT',
      url: '/api/auth/me',
      headers: {
        cookie: `parkix_session=${sessC}; parkix_csrf=${csrfC}`,
        'x-csrf-token': csrfC!,
      },
      payload: {
        password: 'NewSuperPassword456',
      },
    })
    assert.equal(chgRes.statusCode, 200)

    // Login with old password -> 401 Unauthorized
    const oldLoginRes = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: {
        login: `${testLogin}@parkix.ru`,
        password: 'InitialPassword123',
      },
    })
    assert.equal(oldLoginRes.statusCode, 401)

    // Login with new password -> 200 OK
    const newLoginRes = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: {
        login: `${testLogin}@parkix.ru`,
        password: 'NewSuperPassword456',
      },
    })
    assert.equal(newLoginRes.statusCode, 200)
  })

  test('Stage 5: Booking detail GET /api/bookings/:id ownership enforcement', async () => {
    const driver1 = await loginAsDriver()
    const offset = Math.floor(Math.random() * 50000) + 600000
    const now = Date.now() + 1000 * 60 * 60 * offset
    const start = new Date(now).toISOString()
    const end = new Date(now + 3600000).toISOString()

    const roomsRes = await app.inject({ method: 'GET', url: '/api/rooms' })
    const roomsPayload = JSON.parse(roomsRes.payload)
    const targetRoomId = Array.isArray(roomsPayload) ? roomsPayload[0].id : roomsPayload.items[0].id

    // Driver 1 creates booking
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/bookings',
      headers: {
        cookie: driver1.cookie,
        'x-csrf-token': driver1.csrf,
      },
      payload: {
        title: 'Бронь Водителя 1',
        roomId: targetRoomId,
        startTime: start,
        endTime: end,
      },
    })
    assert.equal(createRes.statusCode, 201)
    const booking = JSON.parse(createRes.payload)

    // Driver 1 retrieves own booking -> 200 OK
    const getOwnRes = await app.inject({
      method: 'GET',
      url: `/api/bookings/${booking.id}`,
      headers: { cookie: driver1.cookie },
    })
    assert.equal(getOwnRes.statusCode, 200)
    assert.equal(JSON.parse(getOwnRes.payload).id, booking.id)

    // Driver 2 logs in and attempts to access Driver 1's booking -> 403 Forbidden
    const driver2Login = `other_driver_${Date.now()}`
    const d2Reg = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        name: 'Другой Водитель',
        contact: `${driver2Login}@parkix.ru`,
        password: 'password123',
      },
    })
    const d2Cookies = d2Reg.headers['set-cookie']
    const d2Sess = (Array.isArray(d2Cookies) ? d2Cookies : [d2Cookies]).find((c: any) => c.includes('parkix_session'))?.match(/^parkix_session=([^;]+)/)?.[1]
    const d2Csrf = (Array.isArray(d2Cookies) ? d2Cookies : [d2Cookies]).find((c: any) => c.includes('parkix_csrf'))?.match(/^parkix_csrf=([^;]+)/)?.[1]

    const getOtherRes = await app.inject({
      method: 'GET',
      url: `/api/bookings/${booking.id}`,
      headers: { cookie: `parkix_session=${d2Sess}; parkix_csrf=${d2Csrf}` },
    })
    assert.equal(getOtherRes.statusCode, 403, 'Access to another user booking detail must return 403')
  })

  // -------------------------------------------------------------
  // AUDIT REMEDIATION TESTS
  // -------------------------------------------------------------
  test('Audit Remediation 1: ensureDefaultSeedSpots preserves administrator modifications across restarts', async () => {
    // 1. Administrator updates spot BC-01 with custom pricing and name
    await app.prisma.room.update({
      where: { id: 'sp-bc-01' },
      data: {
        name: 'VIP Место Руководителя (Обновлено)',
        hourlyRate: 500,
        note: 'Зарезервировано по распоряжению администрации',
      },
    })

    // 2. Server re-runs default seed routine (e.g. on subsequent container restarts)
    await ensureDefaultSeedSpots(app.prisma)

    // 3. Verify that administrator updates were not overwritten
    const spot = await app.prisma.room.findUnique({
      where: { id: 'sp-bc-01' },
    })

    assert.ok(spot, 'Spot must exist')
    assert.equal(spot.name, 'VIP Место Руководителя (Обновлено)')
    assert.equal(spot.hourlyRate, 500)
    assert.equal(spot.note, 'Зарезервировано по распоряжению администрации')
  })

  test('Audit Remediation 2: Demo users are not created in production (NODE_ENV=production)', async () => {
    const prevEnv = process.env.NODE_ENV
    const prevEmail = process.env.INITIAL_ADMIN_EMAIL
    const prevPass = process.env.INITIAL_ADMIN_PASSWORD
    delete process.env.INITIAL_ADMIN_EMAIL
    delete process.env.INITIAL_ADMIN_PASSWORD
    process.env.NODE_ENV = 'production'

    try {
      const createdUsers: any[] = []
      const mockPrisma = {
        user: {
          findFirst: async () => null,
          create: async (args: any) => {
            createdUsers.push(args.data)
            return args.data
          },
          update: async () => {},
        },
      }

      await ensureDefaultSeedUsers(mockPrisma)
      assert.equal(createdUsers.length, 0, 'No demo users should be created in production without explicit env vars')
    } finally {
      process.env.NODE_ENV = prevEnv
      if (prevEmail) process.env.INITIAL_ADMIN_EMAIL = prevEmail
      if (prevPass) process.env.INITIAL_ADMIN_PASSWORD = prevPass
    }
  })

  test('Audit Remediation 4: Missing or weak secrets fail fast in production', async () => {
    // 1. Missing COOKIE_SECRET throws critical error in production
    await assert.rejects(
      async () => {
        await buildApp({ isProduction: true, cookieSecret: undefined, csrfSecret: undefined })
      },
      (err: Error) => {
        return err.message.includes('CRITICAL: COOKIE_SECRET')
      }
    )

    // 2. Short COOKIE_SECRET (< 32 characters) throws critical error in production
    await assert.rejects(
      async () => {
        await buildApp({
          isProduction: true,
          cookieSecret: 'short-secret-1234',
          csrfSecret: 'this-is-a-valid-64-character-csrf-signing-key-for-test-purposes-123456789',
        })
      },
      (err: Error) => {
        return err.message.includes('at least 32 characters')
      }
    )

    // 3. Missing CSRF_SECRET throws critical error in production
    await assert.rejects(
      async () => {
        await buildApp({
          isProduction: true,
          cookieSecret: 'a-valid-32-character-cookie-secret-1234567890',
          csrfSecret: undefined,
        })
      },
      (err: Error) => {
        return err.message.includes('CRITICAL: CSRF_SECRET')
      }
    )

    // 4. getCsrfSecret throws when CSRF_SECRET is missing in production
    assert.throws(
      () => {
        getCsrfSecret({ isProduction: true, csrfSecret: undefined })
      },
      (err: Error) => {
        return err.message.includes('CRITICAL: CSRF_SECRET')
      }
    )
  })

  test('Audit Remediation 6: Auth route dedicated rate limiting blocks brute-force (10 req/min)', async () => {
    const targetUrl = '/api/auth/login'
    const testIp = '192.168.100.55'

    let lastStatus = 0
    let rateLimitedResponse: any = null

    // Send 11 rapid login attempts with wrong credentials from the same IP
    for (let i = 1; i <= 11; i++) {
      const res = await app.inject({
        method: 'POST',
        url: targetUrl,
        remoteAddress: testIp,
        payload: {
          login: 'driver1@parkix.ru',
          password: `wrong_pass_${i}`,
        },
      })
      lastStatus = res.statusCode
      if (res.statusCode === 429) {
        rateLimitedResponse = JSON.parse(res.payload)
        break
      }
    }

    assert.equal(lastStatus, 429, '11th login attempt must be rejected with 429 Too Many Requests')
    assert.ok(rateLimitedResponse, 'Rate limit response must be present')
    assert.equal(rateLimitedResponse.status, 429)
    assert.match(rateLimitedResponse.detail, /Rate limit exceeded/i)
    resetAllLoginAttempts()
  })

  // -------------------------------------------------------------
  // STAGE 6: SECURITY AUDIT REMEDIATION TESTS
  // -------------------------------------------------------------
  test('Security 1: GET /api/users requires authentication and strictly blocks PII leakage for other users', async () => {
    // 1. Unauthenticated request to GET /api/users -> 401 Unauthorized
    const unauthRes = await app.inject({ method: 'GET', url: '/api/users' })
    assert.equal(unauthRes.statusCode, 401, 'Unauthenticated request to /api/users must return 401')

    // 2. Driver A and Driver B exist
    const driverA = await registerNewDriver('Водитель А')
    const driverB = await registerNewDriver('Водитель Б')

    // Driver A fetches user list
    const resA = await app.inject({
      method: 'GET',
      url: '/api/users',
      headers: { cookie: driverA.cookie },
    })
    assert.equal(resA.statusCode, 200)
    const users = JSON.parse(resA.payload)
    assert.ok(Array.isArray(users))
    assert.ok(users.length >= 2)

    // Current user (Driver A) profile in the list has personal info
    const selfUser = users.find((u: any) => u.id === driverA.userId)
    assert.ok(selfUser, 'Driver A must be in the list')
    assert.equal(selfUser.email, driverA.email)
    assert.equal(selfUser.name, 'Водитель А')

    // Specific verification for Driver B: no personal info leaked
    const otherB = users.find((u: any) => u.id === driverB.userId)
    assert.ok(otherB, 'Driver B must be present in user directory')
    assert.equal(otherB.email, undefined, 'Driver B email must not be returned to Driver A')
    assert.equal(otherB.phone, undefined, 'Driver B phone must not be returned to Driver A')
    assert.equal(otherB.name, undefined, 'Driver B name must not be returned to Driver A')
    assert.equal(otherB.login, undefined, 'Driver B login must not be returned to Driver A')
    assert.equal(otherB.vehiclePlate, undefined, 'Driver B vehiclePlate must not be returned to Driver A')

    // Other users in the list MUST NOT leak email, phone, name, login, vehiclePlate
    const otherUsers = users.filter((u: any) => u.id !== driverA.userId)
    assert.ok(otherUsers.length > 0)
    for (const other of otherUsers) {
      assert.equal(other.email, undefined, `Other user ${other.id} must not leak email`)
      assert.equal(other.phone, undefined, `Other user ${other.id} must not leak phone`)
      assert.equal(other.name, undefined, `Other user ${other.id} must not leak name`)
      assert.equal(other.login, undefined, `Other user ${other.id} must not leak login`)
      assert.equal(other.vehiclePlate, undefined, `Other user ${other.id} must not leak vehiclePlate`)
      assert.equal(other.role, 'user')
    }
  })

  test('Security 2: Barrier opening requires booking ownership, valid status, and active time window', async () => {
    const driverA = await registerNewDriver('Водитель А')
    const driverB = await registerNewDriver('Водитель Б')

    // Driver A creates an active booking
    const start = new Date(Date.now() + 1000).toISOString()
    const end = new Date(Date.now() + 3600_000 * 2).toISOString()

    const bookRes = await app.inject({
      method: 'POST',
      url: '/api/bookings',
      headers: {
        cookie: driverA.cookie,
        'x-csrf-token': driverA.csrf,
      },
      payload: {
        roomId: 'sp-bc-01',
        startTime: start,
        endTime: end,
        title: 'Бронь Водителя А для шлагбаума',
      },
    })
    assert.equal(bookRes.statusCode, 201)
    const bookingA = JSON.parse(bookRes.payload)

    // 1. Driver A successfully opens their own barrier -> 200 OK
    const openOwnRes = await app.inject({
      method: 'POST',
      url: `/api/bookings/${bookingA.id}/open-barrier`,
      headers: {
        cookie: driverA.cookie,
        'x-csrf-token': driverA.csrf,
      },
    })
    assert.equal(openOwnRes.statusCode, 200)
    const openOwnBody = JSON.parse(openOwnRes.payload)
    assert.equal(openOwnBody.ok, true)
    assert.equal(openOwnBody.barrierArm, 'open')
    assert.equal(openOwnBody.durationSeconds, 20)

    // 2. Driver B attempts to open Driver A's barrier -> 403 Forbidden
    const openAlienRes = await app.inject({
      method: 'POST',
      url: `/api/bookings/${bookingA.id}/open-barrier`,
      headers: {
        cookie: driverB.cookie,
        'x-csrf-token': driverB.csrf,
      },
    })
    assert.equal(openAlienRes.statusCode, 403, 'Opening alien barrier must return 403 Forbidden')

    // 3. Opening non-existent booking -> 404 Not Found
    const openNotFoundRes = await app.inject({
      method: 'POST',
      url: '/api/bookings/PKX-NONEXISTENT/open-barrier',
      headers: {
        cookie: driverA.cookie,
        'x-csrf-token': driverA.csrf,
      },
    })
    assert.equal(openNotFoundRes.statusCode, 404, 'Opening non-existent pass must return 404')

    // 4. Cancel booking and attempt to open barrier -> 400 Bad Request
    const cancelRes = await app.inject({
      method: 'DELETE',
      url: `/api/bookings/${bookingA.id}`,
      headers: {
        cookie: driverA.cookie,
        'x-csrf-token': driverA.csrf,
      },
    })
    assert.equal(cancelRes.statusCode, 200)

    const openCancelledRes = await app.inject({
      method: 'POST',
      url: `/api/bookings/${bookingA.id}/open-barrier`,
      headers: {
        cookie: driverA.cookie,
        'x-csrf-token': driverA.csrf,
      },
    })
    assert.equal(openCancelledRes.statusCode, 400, 'Opening cancelled pass must return 400')

    // 5. Expired booking -> 400 Bad Request
    const pastStart = new Date(Date.now() - 7200_000).toISOString()
    const pastEnd = new Date(Date.now() - 3600_000).toISOString()
    const pastBook = await app.prisma.booking.create({
      data: {
        id: `PKX-PAST-${Date.now()}`,
        roomId: 'sp-bc-01',
        userId: driverA.userId,
        title: 'Просроченная бронь',
        startTime: new Date(pastStart),
        endTime: new Date(pastEnd),
        status: 'confirmed',
      },
    })
    const openExpiredRes = await app.inject({
      method: 'POST',
      url: `/api/bookings/${pastBook.id}/open-barrier`,
      headers: {
        cookie: driverA.cookie,
        'x-csrf-token': driverA.csrf,
      },
    })
    assert.equal(openExpiredRes.statusCode, 400, 'Opening expired pass must return 400')
  })

  test('Security 3: Garage vehicle deletion enforces ownership and rejects non-existent/alien vehicles', async () => {
    const driverA = await registerNewDriver('Водитель А')
    const driverB = await registerNewDriver('Водитель Б')

    // Driver A adds car to garage
    const addCarRes = await app.inject({
      method: 'POST',
      url: '/api/users/garage',
      headers: {
        cookie: driverA.cookie,
        'x-csrf-token': driverA.csrf,
      },
      payload: {
        plate: 'Е 777 КХ 77',
        model: 'Audi e-tron',
        vehClass: 'ev',
        cityTag: 'МСК',
      },
    })
    assert.equal(addCarRes.statusCode, 201)
    const carA = JSON.parse(addCarRes.payload)

    // 1. Driver B attempts to delete Driver A's car -> 404 Not Found
    const deleteAlienRes = await app.inject({
      method: 'DELETE',
      url: `/api/users/garage/${carA.id}`,
      headers: {
        cookie: driverB.cookie,
        'x-csrf-token': driverB.csrf,
      },
    })
    assert.equal(deleteAlienRes.statusCode, 404, 'Deleting alien car must return 404')

    // Verify car still exists in garage for Driver A
    const listCarRes = await app.inject({
      method: 'GET',
      url: '/api/users/garage',
      headers: { cookie: driverA.cookie },
    })
    const carsList = JSON.parse(listCarRes.payload)
    assert.ok(carsList.some((c: any) => c.id === carA.id), 'Car must still exist after alien deletion attempt')

    // 2. Deleting non-existent car -> 404 Not Found
    const deleteNonExistentRes = await app.inject({
      method: 'DELETE',
      url: '/api/users/garage/car-non-existent-999',
      headers: {
        cookie: driverA.cookie,
        'x-csrf-token': driverA.csrf,
      },
    })
    assert.equal(deleteNonExistentRes.statusCode, 404, 'Deleting non-existent car must return 404')

    // 3. Driver A successfully deletes their own car -> 200 OK
    const deleteOwnRes = await app.inject({
      method: 'DELETE',
      url: `/api/users/garage/${carA.id}`,
      headers: {
        cookie: driverA.cookie,
        'x-csrf-token': driverA.csrf,
      },
    })
    assert.equal(deleteOwnRes.statusCode, 200)

    // Verify car is removed
    const listAfterRes = await app.inject({
      method: 'GET',
      url: '/api/users/garage',
      headers: { cookie: driverA.cookie },
    })
    const carsAfter = JSON.parse(listAfterRes.payload)
    assert.ok(!carsAfter.some((c: any) => c.id === carA.id), 'Car must be deleted for Driver A')
  })

  // -------------------------------------------------------------
  // STAGE 2 AUDIT & REMEDIATION TESTS: BOOKING & SPOTS DOMAIN
  // -------------------------------------------------------------
  describe('Stage 2: Booking and Parking Spot Domain Tests (15 Scenarios)', () => {
    let baseTime = Date.now() + 1000 * 3600 * 24 * 10 // 10 days in the future
    const getSlot = (hoursAhead: number, durationHours: number = 2) => {
      baseTime += 1000 * 3600 * (hoursAhead + durationHours + 2)
      const start = new Date(baseTime).toISOString()
      const end = new Date(baseTime + durationHours * 3600 * 1000).toISOString()
      return { start, end }
    }

    // 1. Создание бронирования с корректными параметрами
    test('1. Valid booking creation succeeds with calculated total and confirmed status', async () => {
      const driver = await registerNewDriver('Водитель Создание')
      const { start, end } = getSlot(1, 2)
      const res = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        payload: { title: 'Корректная бронь', roomId: 'sp-bc-04', startTime: start, endTime: end },
      })
      assert.equal(res.statusCode, 201)
      const body = JSON.parse(res.payload)
      assert.equal(body.status, 'confirmed')
      assert.equal(body.totalAmount, 400) // 2h * 200 руб/ч (sp-bc-04)
      assert.equal(body.paidAmount, 400)
      assert.equal(body.roomId, 'sp-bc-04')
      assert.equal(body.userId, driver.userId)
    })

    // 2. Запрет бронирования с началом в прошлом
    test('2. Reject booking with start time in the past', async () => {
      const driver = await registerNewDriver('Водитель Прошлое')
      const pastStart = new Date(Date.now() - 3600000 * 2).toISOString()
      const pastEnd = new Date(Date.now() - 3600000).toISOString()
      const res = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        payload: { title: 'Бронь в прошлом', roomId: 'sp-bc-04', startTime: pastStart, endTime: pastEnd },
      })
      assert.equal(res.statusCode, 400)
      const body = JSON.parse(res.payload)
      assert.ok(body.detail.includes('прошлом') || body.detail.includes('past'))
    })

    // 3. Запрет бронирования с endTime <= startTime
    test('3. Reject booking with endTime <= startTime (zero or inverted duration)', async () => {
      const driver = await registerNewDriver('Водитель Интервал')
      const future = new Date(Date.now() + 3600000 * 24).toISOString()
      const earlier = new Date(Date.now() + 3600000 * 20).toISOString()

      // Zero duration
      const resZero = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        payload: { title: 'Нулевая бронь', roomId: 'sp-bc-04', startTime: future, endTime: future },
      })
      assert.equal(resZero.statusCode, 400)

      // Inverted duration
      const resInverted = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        payload: { title: 'Отрицательная бронь', roomId: 'sp-bc-04', startTime: future, endTime: earlier },
      })
      assert.equal(resInverted.statusCode, 400)
    })

    // 4. Запрет бронирования места в статусе maintenance / closed / unavailable
    test('4. Reject booking for spot in maintenance/closed/unavailable status', async () => {
      const driver = await registerNewDriver('Водитель Недоступно')
      const { start, end } = getSlot(1, 2)

      // Set spot to maintenance
      await app.prisma.room.update({ where: { id: 'sp-bc-05' }, data: { status: 'maintenance' } })

      try {
        const res = await app.inject({
          method: 'POST',
          url: '/api/bookings',
          headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
          payload: { title: 'Бронь на ремонте', roomId: 'sp-bc-05', startTime: start, endTime: end },
        })
        assert.equal(res.statusCode, 409)
        const body = JSON.parse(res.payload)
        assert.ok(body.detail.includes('недоступно'))
      } finally {
        await app.prisma.room.update({ where: { id: 'sp-bc-05' }, data: { status: 'available' } })
      }
    })

    // 5. Запрет бронирования при недостаточном балансе
    test('5. Reject booking when user has insufficient wallet balance', async () => {
      const driver = await registerNewDriver('Водитель Банкрот')
      // Deplete driver's balance to 50 руб
      await app.prisma.user.update({ where: { id: driver.userId }, data: { walletBalance: 50 } })

      const { start, end } = getSlot(1, 2) // requires 580 руб
      const res = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        payload: { title: 'Бронь без денег', roomId: 'sp-bc-04', startTime: start, endTime: end },
      })
      assert.equal(res.statusCode, 400)
      const body = JSON.parse(res.payload)
      assert.ok(body.detail.includes('Недостаточно средств'))
    })

    // 6. Корректное списание средств при создании бронирования
    test('6. Correct wallet deduction upon booking creation', async () => {
      const driver = await registerNewDriver('Водитель Списание')
      await app.prisma.user.update({ where: { id: driver.userId }, data: { walletBalance: 4850 } })

      const { start, end } = getSlot(1, 2) // 2h * 200 = 400
      const res = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        payload: { title: 'Бронь со списанием', roomId: 'sp-bc-04', startTime: start, endTime: end },
      })
      assert.equal(res.statusCode, 201)

      const userAfter = await app.prisma.user.findUnique({ where: { id: driver.userId } })
      assert.equal(userAfter.walletBalance, 4850 - 400)
    })

    // 7. Запрет пересекающегося бронирования того же места
    test('7. Reject overlapping booking on the same parking spot', async () => {
      const driverA = await registerNewDriver('Водитель Первый')
      const driverB = await registerNewDriver('Водитель Второй')
      const { start, end } = getSlot(1, 3)

      // Driver A books [T, T+3h]
      const resA = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: { cookie: driverA.cookie, 'x-csrf-token': driverA.csrf },
        payload: { title: 'Бронь А', roomId: 'sp-sd-01', startTime: start, endTime: end },
      })
      assert.equal(resA.statusCode, 201)

      // Driver B attempts overlapping interval [T+1h, T+4h] on the same spot
      const overlapStart = new Date(new Date(start).getTime() + 3600000).toISOString()
      const overlapEnd = new Date(new Date(end).getTime() + 3600000).toISOString()
      const resB = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: { cookie: driverB.cookie, 'x-csrf-token': driverB.csrf },
        payload: { title: 'Бронь Б перекрытие', roomId: 'sp-sd-01', startTime: overlapStart, endTime: overlapEnd },
      })
      assert.equal(resB.statusCode, 409)
      const body = JSON.parse(resB.payload)
      assert.ok(body.detail.includes('уже забронировано') || body.detail.includes('пересекается') || body.detail.includes('Conflict'))
    })

    // 8. Защита от гонки при одновременном бронировании
    test('8. Race condition protection: exactly one booking succeeds on concurrent requests', async () => {
      const driverA = await registerNewDriver('Гонка А')
      const driverB = await registerNewDriver('Гонка Б')
      const { start, end } = getSlot(1, 2)

      const [res1, res2] = await Promise.all([
        app.inject({
          method: 'POST',
          url: '/api/bookings',
          headers: { cookie: driverA.cookie, 'x-csrf-token': driverA.csrf },
          payload: { title: 'Гонка 1', roomId: 'sp-sd-03', startTime: start, endTime: end },
        }),
        app.inject({
          method: 'POST',
          url: '/api/bookings',
          headers: { cookie: driverB.cookie, 'x-csrf-token': driverB.csrf },
          payload: { title: 'Гонка 2', roomId: 'sp-sd-03', startTime: start, endTime: end },
        }),
      ])

      const statuses = [res1.statusCode, res2.statusCode].sort()
      assert.deepStrictEqual(statuses, [201, 409], 'Exactly one concurrent booking must succeed and second get 409')
    })

    // 9. Успешная отмена активного бронирования с пропорциональным возвратом
    test('9. Cancel active future booking returns 100% refund and restores wallet balance', async () => {
      const driver = await registerNewDriver('Водитель Отмена')
      await app.prisma.user.update({ where: { id: driver.userId }, data: { walletBalance: 4000 } })

      const { start, end } = getSlot(1, 2) // sp-hb-03 rate is 170 -> 2h * 170 = 340 руб
      const createRes = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        payload: { title: 'Бронь на отмену', roomId: 'sp-hb-03', startTime: start, endTime: end },
      })
      assert.equal(createRes.statusCode, 201)
      const booking = JSON.parse(createRes.payload)

      // User balance is now 4000 - 340 = 3660
      const cancelRes = await app.inject({
        method: 'POST',
        url: `/api/bookings/${booking.id}/cancel`,
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
      })
      assert.equal(cancelRes.statusCode, 200)
      const cancelBody = JSON.parse(cancelRes.payload)
      assert.equal(cancelBody.ok, true)
      assert.equal(cancelBody.refundAmount, 340)

      // Check DB: status is cancelled, user wallet is refunded back to 4000
      const bookingAfter = await app.prisma.booking.findUnique({ where: { id: booking.id } })
      assert.equal(bookingAfter.status, 'cancelled')
      const userAfter = await app.prisma.user.findUnique({ where: { id: driver.userId } })
      assert.equal(userAfter.walletBalance, 4000)
    })

    // 10. Запрет отмены чужого бронирования
    test('10. Reject cancellation of alien booking with 403 Forbidden', async () => {
      const driverA = await registerNewDriver('Хозяин Брони')
      const driverB = await registerNewDriver('Чужой Водитель')
      const { start, end } = getSlot(1, 2)

      const bookRes = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: { cookie: driverA.cookie, 'x-csrf-token': driverA.csrf },
        payload: { title: 'Бронь А для проверки отмены', roomId: 'sp-hb-04', startTime: start, endTime: end },
      })
      assert.equal(bookRes.statusCode, 201)
      const booking = JSON.parse(bookRes.payload)

      // Driver B attempts cancel via POST /cancel
      const cancelPostRes = await app.inject({
        method: 'POST',
        url: `/api/bookings/${booking.id}/cancel`,
        headers: { cookie: driverB.cookie, 'x-csrf-token': driverB.csrf },
      })
      assert.equal(cancelPostRes.statusCode, 403)

      // Driver B attempts cancel via DELETE
      const cancelDeleteRes = await app.inject({
        method: 'DELETE',
        url: `/api/bookings/${booking.id}`,
        headers: { cookie: driverB.cookie, 'x-csrf-token': driverB.csrf },
      })
      assert.equal(cancelDeleteRes.statusCode, 403)

      // Booking status remains confirmed
      const bookingCheck = await app.prisma.booking.findUnique({ where: { id: booking.id } })
      assert.equal(bookingCheck.status, 'confirmed')
    })

    // 11. Запрет повторной отмены уже отменённого бронирования
    test('11. Reject repeat cancellation of already cancelled booking', async () => {
      const driver = await registerNewDriver('Водитель Повтор Отмены')
      const { start, end } = getSlot(1, 2)

      const bookRes = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        payload: { title: 'Бронь для повторной отмены', roomId: 'sp-sk-03', startTime: start, endTime: end },
      })
      const booking = JSON.parse(bookRes.payload)

      // First cancel succeeds
      const cancel1 = await app.inject({
        method: 'POST',
        url: `/api/bookings/${booking.id}/cancel`,
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
      })
      assert.equal(cancel1.statusCode, 200)

      // Second cancel rejected
      const cancel2 = await app.inject({
        method: 'POST',
        url: `/api/bookings/${booking.id}/cancel`,
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
      })
      assert.equal(cancel2.statusCode, 400)
      const body = JSON.parse(cancel2.payload)
      assert.ok(body.detail.includes('уже отменён') || body.detail.includes('Inactive'))
    })

    // 12. Запрет отмены завершённого бронирования
    test('12. Reject cancellation of completed booking', async () => {
      const driver = await registerNewDriver('Водитель Завершено')
      const { start, end } = getSlot(1, 2)

      const bookRes = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        payload: { title: 'Бронь завершенная', roomId: 'sp-sk-01', startTime: start, endTime: end },
      })
      assert.equal(bookRes.statusCode, 201)
      const booking = JSON.parse(bookRes.payload)

      // Mark completed
      await app.prisma.booking.update({ where: { id: booking.id }, data: { status: 'completed' } })

      // Attempt cancel
      const cancelRes = await app.inject({
        method: 'POST',
        url: `/api/bookings/${booking.id}/cancel`,
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
      })
      assert.equal(cancelRes.statusCode, 400)
      const body = JSON.parse(cancelRes.payload)
      assert.ok(body.detail.includes('завершённое') || body.detail.includes('Inactive'))
    })

    // 13. Успешное продление бронирования с перерасчётом суммы, увеличением extendedCount и списанием разницы
    test('13. Successful extension increments extendedCount, adds 1h, updates paidAmount and deducts rate from wallet', async () => {
      const driver = await registerNewDriver('Водитель Продление')
      await app.prisma.user.update({ where: { id: driver.userId }, data: { walletBalance: 3000 } })

      const { start, end } = getSlot(1, 1) // 1h * 220 = 220 (sp-bc-03)
      const bookRes = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        payload: { title: 'Бронь на продление', roomId: 'sp-bc-03', startTime: start, endTime: end },
      })
      assert.equal(bookRes.statusCode, 201)
      const booking = JSON.parse(bookRes.payload)
      // Balance is now 3000 - 220 = 2780

      const extendRes = await app.inject({
        method: 'POST',
        url: `/api/bookings/${booking.id}/extend`,
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
      })
      assert.equal(extendRes.statusCode, 200)
      const extended = JSON.parse(extendRes.payload)
      assert.equal(extended.extendedCount, 1)
      assert.equal(extended.totalAmount, 440)
      assert.equal(extended.paidAmount, 440)
      assert.equal(new Date(extended.endTime).getTime(), new Date(end).getTime() + 3600000)

      // Check wallet was deducted by 220
      const userAfter = await app.prisma.user.findUnique({ where: { id: driver.userId } })
      assert.equal(userAfter.walletBalance, 2780 - 220)
    })

    // 14. Запрет продления при конфликте со следующим бронированием
    test('14. Reject extension when conflicting with subsequent booking on the same spot', async () => {
      const driverA = await registerNewDriver('Водитель Конфликт 1')
      const driverB = await registerNewDriver('Водитель Конфликт 2')
      const { start, end } = getSlot(1, 1) // Driver A: [T, T+1h]

      const bookResA = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: { cookie: driverA.cookie, 'x-csrf-token': driverA.csrf },
        payload: { title: 'Бронь А', roomId: 'sp-hb-05', startTime: start, endTime: end },
      })
      assert.equal(bookResA.statusCode, 201)
      const bookingA = JSON.parse(bookResA.payload)

      // Driver B books [T+1h15m, T+2h15m] on the same spot
      const nextStart = new Date(new Date(end).getTime() + 15 * 60 * 1000).toISOString()
      const nextEnd = new Date(new Date(nextStart).getTime() + 3600000).toISOString()
      const bookResB = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: { cookie: driverB.cookie, 'x-csrf-token': driverB.csrf },
        payload: { title: 'Бронь Б следующая', roomId: 'sp-hb-05', startTime: nextStart, endTime: nextEnd },
      })
      assert.equal(bookResB.statusCode, 201)

      // Driver A attempts to extend by 1h (new end would be T+2h, colliding with nextStart T+1h15m)
      const extendRes = await app.inject({
        method: 'POST',
        url: `/api/bookings/${bookingA.id}/extend`,
        headers: { cookie: driverA.cookie, 'x-csrf-token': driverA.csrf },
      })
      assert.equal(extendRes.statusCode, 409)
      const body = JSON.parse(extendRes.payload)
      assert.ok(body.detail.includes('место уже занято') || body.detail.includes('Conflict'))
    })

    // 15. Корректное освобождение места и смена статуса на completed при досрочном выезде
    test('15. Early leave marks booking completed, frees spot, and repeat leave is rejected', async () => {
      const driver = await registerNewDriver('Водитель Выезд')
      const now = Date.now()
      const start = new Date(now + 1000).toISOString()
      const end = new Date(now + 3600000).toISOString()

      const bookRes = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        payload: { title: 'Активная парковка', roomId: 'sp-sk-05', startTime: start, endTime: end },
      })
      assert.equal(bookRes.statusCode, 201)
      const booking = JSON.parse(bookRes.payload)

      // Simulate that parking has actually started (startTime was 10 minutes ago)
      await app.prisma.booking.update({
        where: { id: booking.id },
        data: { startTime: new Date(Date.now() - 10 * 60 * 1000) },
      })

      // First leave succeeds and sets completed
      const leaveRes1 = await app.inject({
        method: 'POST',
        url: `/api/bookings/${booking.id}/leave`,
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
      })
      assert.equal(leaveRes1.statusCode, 200)
      const leaveBody = JSON.parse(leaveRes1.payload)
      assert.equal(leaveBody.status, 'completed')
      assert.ok(new Date(leaveBody.endTime).getTime() >= new Date(leaveBody.startTime).getTime())

      // Second leave rejected
      const leaveRes2 = await app.inject({
        method: 'POST',
        url: `/api/bookings/${booking.id}/leave`,
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
      })
      assert.equal(leaveRes2.statusCode, 400)
      const body2 = JSON.parse(leaveRes2.payload)
      assert.ok(body2.detail.includes('уже завершено или отменено'))
    })

    // 16. Запрет выезда до начала бронирования, бронь остаётся активной и доступной для отмены
    test('16. Reject leaving future booking before start, preserves active status and allows cancel', async () => {
      const driver = await registerNewDriver('Водитель Будущий Выезд')
      await app.prisma.user.update({ where: { id: driver.userId }, data: { walletBalance: 4000 } })

      // Create future booking (starts in 2 hours, ends in 4 hours)
      const start = new Date(Date.now() + 2 * 3600 * 1000).toISOString()
      const end = new Date(Date.now() + 4 * 3600 * 1000).toISOString()
      const bookRes = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        payload: { title: 'Будущая бронь', roomId: 'sp-bc-01', startTime: start, endTime: end },
      })
      assert.equal(bookRes.statusCode, 201)
      const booking = JSON.parse(bookRes.payload)

      // Balance after booking deduction
      const userBeforeLeave = await app.prisma.user.findUnique({ where: { id: driver.userId } })
      assert.equal(userBeforeLeave.walletBalance, 4000 - booking.totalAmount)

      // Attempt to leave future booking -> 400 Bad Request
      const leaveRes = await app.inject({
        method: 'POST',
        url: `/api/bookings/${booking.id}/leave`,
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
      })
      assert.equal(leaveRes.statusCode, 400)
      const leaveBody = JSON.parse(leaveRes.payload)
      assert.ok(leaveBody.detail.includes('ещё не началось') || leaveBody.detail.includes('отмену'))

      // Check DB: booking remains confirmed, endTime unchanged, balance unchanged
      const bookingAfterLeave = await app.prisma.booking.findUnique({ where: { id: booking.id } })
      assert.equal(bookingAfterLeave.status, 'confirmed')
      assert.equal(new Date(bookingAfterLeave.endTime).toISOString(), end)
      const userAfterLeave = await app.prisma.user.findUnique({ where: { id: driver.userId } })
      assert.equal(userAfterLeave.walletBalance, 4000 - booking.totalAmount)

      // Driver can now cancel the booking and receive 100% refund
      const cancelRes = await app.inject({
        method: 'POST',
        url: `/api/bookings/${booking.id}/cancel`,
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
      })
      assert.equal(cancelRes.statusCode, 200)
      const cancelBody = JSON.parse(cancelRes.payload)
      assert.equal(cancelBody.refundAmount, booking.totalAmount)

      // Check DB: status is cancelled, user wallet is refunded back to 4000
      const bookingFinal = await app.prisma.booking.findUnique({ where: { id: booking.id } })
      assert.equal(bookingFinal.status, 'cancelled')
      const userFinal = await app.prisma.user.findUnique({ where: { id: driver.userId } })
      assert.equal(userFinal.walletBalance, 4000)
    })

    // 17. Строгий запрет бронирования в прошлом: более 30 секунд в прошлом отклоняется, в пределах 30 секунд допускается
    test('17. Strict check: booking starting >30 seconds in the past is rejected, recent start accepted', async () => {
      const driver = await registerNewDriver('Водитель Строгое Прошлое')

      // Attempt 1: startTime is 35 seconds in the past (> 30s grace) -> rejected with 400
      const pastStart = new Date(Date.now() - 35 * 1000).toISOString()
      const pastEnd = new Date(Date.now() + 3600 * 1000).toISOString()
      const rejectRes = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        payload: { title: '35 сек в прошлом', roomId: 'sp-bc-02', startTime: pastStart, endTime: pastEnd },
      })
      assert.equal(rejectRes.statusCode, 400)
      const rejectBody = JSON.parse(rejectRes.payload)
      assert.ok(rejectBody.detail.includes('прошлом'))

      // Attempt 2: startTime is 10 seconds in the past (within 30s network/clock skew grace) -> accepted with 201
      const graceStart = new Date(Date.now() - 10 * 1000).toISOString()
      const graceEnd = new Date(Date.now() + 3600 * 1000).toISOString()
      const graceRes = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        payload: { title: 'В пределах допуска 10с', roomId: 'sp-bc-03', startTime: graceStart, endTime: graceEnd },
      })
      assert.equal(graceRes.statusCode, 201)
      const graceBody = JSON.parse(graceRes.payload)
      assert.equal(graceBody.status, 'confirmed')

      // Attempt 3: startTime is 1 minute in the future -> accepted with 201
      const futureStart = new Date(Date.now() + 60 * 1000).toISOString()
      const futureEnd = new Date(Date.now() + 3600 * 1000 + 60 * 1000).toISOString()
      const acceptRes = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        payload: { title: 'Минута в будущем', roomId: 'sp-bc-04', startTime: futureStart, endTime: futureEnd },
      })
      assert.equal(acceptRes.statusCode, 201)
      const acceptBody = JSON.parse(acceptRes.payload)
      assert.equal(acceptBody.status, 'confirmed')
    })

    // 18. Точная граница окончания бронирования [startTime, endTime): в момент now === endTime место свободно
    test('18. Exact end time boundary [startTime, endTime): spot is not occupied at now === endTime', async (t: any) => {
      const driver = await registerNewDriver('Водитель Граница')
      const targetRoomId = 'sp-sd-04'

      // Fixed timestamps for deterministic boundary checking
      const T_START = 1800000000000
      const T_END = T_START + 3600 * 1000

      // Create a valid booking
      const bookStart = new Date(Date.now() + 10 * 1000).toISOString()
      const bookEnd = new Date(Date.now() + 3600 * 1000).toISOString()
      const createRes = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        payload: { title: 'Бронь для границы', roomId: targetRoomId, startTime: bookStart, endTime: bookEnd },
      })
      assert.equal(createRes.statusCode, 201)
      const createdBooking = JSON.parse(createRes.payload)

      // Set booking in DB to fixed interval [T_START, T_END]
      await app.prisma.booking.update({
        where: { id: createdBooking.id },
        data: {
          startTime: new Date(T_START),
          endTime: new Date(T_END),
        },
      })

      // Use built-in node:test mock timers for Date to guarantee exact millisecond boundary
      t.mock.timers.enable({ apis: ['Date'], now: T_START + 1800 * 1000 })

      try {
        // 1. When now < endTime (inside active interval): spot MUST be 'reserved'
        t.mock.timers.setTime(T_END - 1000)
        const resDuring = await app.inject({ method: 'GET', url: '/api/rooms' })
        assert.equal(resDuring.statusCode, 200)
        const roomsDuring = JSON.parse(resDuring.payload)
        const spotDuring = (roomsDuring.items || roomsDuring).find((r: any) => r.id === targetRoomId)
        assert.equal(spotDuring?.status, 'reserved', 'At now < endTime spot must be reserved')

        // 2. Exact boundary: when now === endTime: spot MUST be 'available' (not reserved!)
        t.mock.timers.setTime(T_END)
        const resAtExactEnd = await app.inject({ method: 'GET', url: '/api/rooms' })
        assert.equal(resAtExactEnd.statusCode, 200)
        const roomsAtEnd = JSON.parse(resAtExactEnd.payload)
        const spotAtEnd = (roomsAtEnd.items || roomsAtEnd).find((r: any) => r.id === targetRoomId)
        assert.equal(spotAtEnd?.status, 'available', 'At now === endTime spot must be available')

        // 3. When now > endTime (after interval): spot MUST be 'available'
        t.mock.timers.setTime(T_END + 1000)
        const resAfter = await app.inject({ method: 'GET', url: '/api/rooms' })
        assert.equal(resAfter.statusCode, 200)
        const roomsAfter = JSON.parse(resAfter.payload)
        const spotAfter = (roomsAfter.items || roomsAfter).find((r: any) => r.id === targetRoomId)
        assert.equal(spotAfter?.status, 'available', 'At now > endTime spot must be available')
      } finally {
        t.mock.timers.reset()
      }
    })

    // 19. Тест частичного 50% возврата при отмене ровно в середине оплаченного периода
    test('19. Partial 50% refund when cancelling mid-booking', async () => {
      const driver = await registerNewDriver('Водитель Частичный Возврат')
      await app.prisma.user.update({ where: { id: driver.userId }, data: { walletBalance: 4000 } })

      // Book 2 hours on sp-sd-05 (rate is 100 руб/ч -> total 200 руб)
      const start = new Date(Date.now() + 10 * 3600 * 1000).toISOString()
      const end = new Date(Date.now() + 12 * 3600 * 1000).toISOString()
      const createRes = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        payload: { title: 'Бронь на частичный возврат', roomId: 'sp-sd-05', startTime: start, endTime: end },
      })
      assert.equal(createRes.statusCode, 201)
      const booking = JSON.parse(createRes.payload)
      const halfAmount = Math.round(booking.totalAmount / 2)

      // Set booking in DB so now is exactly in the middle of [startTime, endTime]:
      // startTime = now - 3600s, endTime = now + 3600s (total 7200s, remaining 3600s -> exactly 50%)
      const nowMs = Date.now()
      await app.prisma.booking.update({
        where: { id: booking.id },
        data: {
          startTime: new Date(nowMs - 3600 * 1000),
          endTime: new Date(nowMs + 3600 * 1000),
        },
      })

      // Cancel booking mid-period
      const cancelRes = await app.inject({
        method: 'POST',
        url: `/api/bookings/${booking.id}/cancel`,
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
      })
      assert.equal(cancelRes.statusCode, 200)
      const cancelBody = JSON.parse(cancelRes.payload)
      assert.equal(cancelBody.ok, true)
      // Exactly 50% of totalAmount
      assert.equal(cancelBody.refundAmount, halfAmount)

      // Check DB: status is cancelled, paidAmount is updated to totalAmount - halfAmount
      const bookingAfter = await app.prisma.booking.findUnique({ where: { id: booking.id } })
      assert.equal(bookingAfter.status, 'cancelled')
      assert.equal(bookingAfter.paidAmount, booking.totalAmount - halfAmount)

      // Check DB: user wallet is credited by halfAmount (4000 - totalAmount + halfAmount)
      const userAfter = await app.prisma.user.findUnique({ where: { id: driver.userId } })
      assert.equal(userAfter.walletBalance, 4000 - booking.totalAmount + halfAmount)
    })
  })

  // -------------------------------------------------------------
  // STAGE 3: FINANCIAL LOGIC & DEMO WALLET AUDIT FIXES
  // -------------------------------------------------------------
  describe('Stage 3: Financial Logic & Demo Wallet Audit Fixes', () => {
    // 1. Попытка создать бронь с paymentMethod: 'card' отклоняется
    test('1. Creation of booking with paymentMethod: card is rejected with 400 Bad Request', async () => {
      const driver = await registerNewDriver('Водитель Тест Карты')
      const start = new Date(Date.now() + 2 * 3600 * 1000).toISOString()
      const end = new Date(Date.now() + 4 * 3600 * 1000).toISOString()

      const res = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        payload: {
          title: 'Попытка оплаты картой',
          roomId: 'sp-sk-01',
          startTime: start,
          endTime: end,
          paymentMethod: 'card',
        },
      })

      assert.equal(res.statusCode, 400)
      const body = JSON.parse(res.payload)
      assert.ok(body.detail?.includes('не поддерживается') || body.title?.includes('Unsupported Payment Method'))
    })

    // 2. Создание брони через Parkix Pay списывает правильную сумму
    test('2. Creation of booking via Parkix Pay deducts exact calculated totalAmount', async () => {
      const driver = await registerNewDriver('Водитель Паркикс Пэй')
      await app.prisma.user.update({ where: { id: driver.userId }, data: { walletBalance: 2000 } })

      // sp-sk-01 has hourlyRate 50. Duration 3 hours -> 150
      const baseNow = Date.now()
      const start = new Date(baseNow + 5 * 3600 * 1000).toISOString()
      const end = new Date(baseNow + 8 * 3600 * 1000).toISOString()

      const res = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        payload: {
          title: 'Оплата через Parkix Pay',
          roomId: 'sp-sk-01',
          startTime: start,
          endTime: end,
          paymentMethod: 'wallet',
        },
      })

      assert.equal(res.statusCode, 201)
      const booking = JSON.parse(res.payload)
      assert.equal(booking.totalAmount, 150)
      assert.equal(booking.paidAmount, 150)

      const userAfter = await app.prisma.user.findUnique({ where: { id: driver.userId } })
      assert.equal(userAfter.walletBalance, 2000 - 150)
    })

    // 3. Отмена брони возвращает не больше реально списанной суммы
    test('3. Cancellation refunds no more than actual paid amount', async () => {
      const driver = await registerNewDriver('Водитель Возврат Лимит')
      await app.prisma.user.update({ where: { id: driver.userId }, data: { walletBalance: 1000 } })

      const start = new Date(Date.now() + 10 * 3600 * 1000).toISOString()
      const end = new Date(Date.now() + 12 * 3600 * 1000).toISOString()

      const createRes = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        payload: { title: 'Бронь возврат', roomId: 'sp-sk-02', startTime: start, endTime: end },
      })
      assert.equal(createRes.statusCode, 201)
      const booking = JSON.parse(createRes.payload)
      const paid = booking.paidAmount

      const cancelRes = await app.inject({
        method: 'POST',
        url: `/api/bookings/${booking.id}/cancel`,
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
      })
      assert.equal(cancelRes.statusCode, 200)
      const cancelBody = JSON.parse(cancelRes.payload)
      assert.ok(cancelBody.refundAmount <= paid, 'Refund cannot exceed paid amount')
      assert.equal(cancelBody.refundAmount, paid) // 100% before start

      const userAfter = await app.prisma.user.findUnique({ where: { id: driver.userId } })
      assert.equal(userAfter.walletBalance, 1000)
    })

    // 4. Изменение времени через PUT отклоняется без изменения финансовых данных
    test('4. Modifying time via PUT /api/bookings/:id is rejected with 400 without financial alteration', async () => {
      const driver = await registerNewDriver('Водитель Тест PUT')
      await app.prisma.user.update({ where: { id: driver.userId }, data: { walletBalance: 1000 } })

      const start = new Date(Date.now() + 15 * 3600 * 1000).toISOString()
      const end = new Date(Date.now() + 16 * 3600 * 1000).toISOString()

      const createRes = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        payload: { title: 'Исходная бронь на 1 час', roomId: 'sp-sk-03', startTime: start, endTime: end },
      })
      assert.equal(createRes.statusCode, 201)
      const booking = JSON.parse(createRes.payload)
      const initialTotal = booking.totalAmount
      const initialPaid = booking.paidAmount

      // Attempt to modify duration to 10 hours for free via PUT
      const newEnd = new Date(Date.now() + 25 * 3600 * 1000).toISOString()
      const putRes = await app.inject({
        method: 'PUT',
        url: `/api/bookings/${booking.id}`,
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        payload: {
          endTime: newEnd,
          totalAmount: 10,
        },
      })

      assert.equal(putRes.statusCode, 400)
      const putBody = JSON.parse(putRes.payload)
      assert.ok(putBody.detail?.includes('запрещено') || putBody.title?.includes('Time Modification Prohibited'))

      // Ensure booking and balance remain completely intact
      const bookingAfter = await app.prisma.booking.findUnique({ where: { id: booking.id } })
      assert.equal(new Date(bookingAfter.endTime).toISOString(), end)
      assert.equal(bookingAfter.totalAmount, initialTotal)
      assert.equal(bookingAfter.paidAmount, initialPaid)

      const userAfter = await app.prisma.user.findUnique({ where: { id: driver.userId } })
      assert.equal(userAfter.walletBalance, 1000 - initialTotal)
    })

    // 5. Два параллельных пополнения не теряют начисления
    test('5. Two concurrent wallet topups do not lose funds (atomic increment)', async () => {
      const driver = await registerNewDriver('Водитель Параллельное Пополнение')
      await app.prisma.user.update({ where: { id: driver.userId }, data: { walletBalance: 1000 } })

      // Dispatch two concurrent topup requests of 500 each
      const [res1, res2] = await Promise.all([
        app.inject({
          method: 'POST',
          url: '/api/users/wallet/topup',
          headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
          payload: { amount: 500 },
        }),
        app.inject({
          method: 'POST',
          url: '/api/users/wallet/topup',
          headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
          payload: { amount: 500 },
        }),
      ])

      assert.equal(res1.statusCode, 200)
      assert.equal(res2.statusCode, 200)

      const userAfter = await app.prisma.user.findUnique({ where: { id: driver.userId } })
      assert.equal(userAfter.walletBalance, 2000, 'Both 500 ruble topups must be recorded atomically')
    })

    // 6. Два параллельных списания не позволяют потратить один и тот же баланс дважды
    test('6. Two concurrent deductions do not permit spending same balance twice', async () => {
      const driver = await registerNewDriver('Водитель Параллельное Списание')
      // Set balance to exactly 150 rubles.
      // sp-sk-01 has hourlyRate 50 -> 2 hours = 100 rubles.
      // sp-sk-02 has hourlyRate 50 -> 2 hours = 100 rubles.
      // Two concurrent bookings of 100 rubles each require 200 rubles, but user only has 150.
      await app.prisma.user.update({ where: { id: driver.userId }, data: { walletBalance: 150 } })

      const nowA = Date.now()
      const startA = new Date(nowA + 30 * 3600 * 1000).toISOString()
      const endA = new Date(nowA + 32 * 3600 * 1000).toISOString()

      const nowB = Date.now()
      const startB = new Date(nowB + 35 * 3600 * 1000).toISOString()
      const endB = new Date(nowB + 37 * 3600 * 1000).toISOString()

      const [res1, res2] = await Promise.all([
        app.inject({
          method: 'POST',
          url: '/api/bookings',
          headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
          payload: { title: 'Параллельная бронь 1', roomId: 'sp-sk-01', startTime: startA, endTime: endA },
        }),
        app.inject({
          method: 'POST',
          url: '/api/bookings',
          headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
          payload: { title: 'Параллельная бронь 2', roomId: 'sp-sk-02', startTime: startB, endTime: endB },
        }),
      ])

      const statuses = [res1.statusCode, res2.statusCode].sort()
      assert.deepEqual(statuses, [201, 400], 'Exactly one booking must succeed and one must fail with Insufficient Funds')

      const userAfter = await app.prisma.user.findUnique({ where: { id: driver.userId } })
      assert.equal(userAfter.walletBalance, 50, 'Balance must be deducted exactly once')
    })

    // 7. Два параллельных пополнения не превышают лимит 200 000 ₽
    test('7. Two concurrent topups do not exceed maximum wallet limit of 200 000 ₽', async () => {
      const driver = await registerNewDriver('Водитель Лимит Кошелька')
      // Set initial balance to 150 000 rubles.
      // Max wallet balance is 200 000.
      // Send two concurrent topups of 40 000 rubles each (total requested 150k + 80k = 230k > 200k).
      await app.prisma.user.update({ where: { id: driver.userId }, data: { walletBalance: 150000 } })

      const [res1, res2] = await Promise.all([
        app.inject({
          method: 'POST',
          url: '/api/users/wallet/topup',
          headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
          payload: { amount: 40000 },
        }),
        app.inject({
          method: 'POST',
          url: '/api/users/wallet/topup',
          headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
          payload: { amount: 40000 },
        }),
      ])

      const statuses = [res1.statusCode, res2.statusCode].sort()
      assert.deepEqual(statuses, [200, 400], 'One topup must succeed and one must be rejected due to limit')

      const userAfter = await app.prisma.user.findUnique({ where: { id: driver.userId } })
      assert.equal(userAfter.walletBalance, 190000, 'Balance must be 190 000 and not exceed 200 000')
    })

    // 8. Дробная сумма пополнения отклоняется
    test('8. Fractional topup amount is rejected with 400 Bad Request', async () => {
      const driver = await registerNewDriver('Водитель Дробная Сумма')
      const initialBalance = 1000
      await app.prisma.user.update({ where: { id: driver.userId }, data: { walletBalance: initialBalance } })

      const res = await app.inject({
        method: 'POST',
        url: '/api/users/wallet/topup',
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        payload: { amount: 150.75 },
      })

      assert.equal(res.statusCode, 400, 'Fractional amounts must be rejected with 400')

      const userAfter = await app.prisma.user.findUnique({ where: { id: driver.userId } })
      assert.equal(userAfter.walletBalance, initialBalance, 'Balance must remain unchanged')
    })

    // 9. Повторная отмена не вызывает повторного возврата
    test('9. Repeated cancellation does not trigger duplicate refund', async () => {
      const driver = await registerNewDriver('Водитель Двойная Отмена')
      await app.prisma.user.update({ where: { id: driver.userId }, data: { walletBalance: 1000 } })

      const start = new Date(Date.now() + 40 * 3600 * 1000).toISOString()
      const end = new Date(Date.now() + 41 * 3600 * 1000).toISOString()

      const createRes = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        payload: { title: 'Бронь повторная отмена', roomId: 'sp-sk-05', startTime: start, endTime: end },
      })
      assert.equal(createRes.statusCode, 201)
      const booking = JSON.parse(createRes.payload)

      // First cancel -> 200 OK
      const cancel1 = await app.inject({
        method: 'POST',
        url: `/api/bookings/${booking.id}/cancel`,
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
      })
      assert.equal(cancel1.statusCode, 200)

      // Second cancel -> 400 Bad Request (Already Inactive)
      const cancel2 = await app.inject({
        method: 'POST',
        url: `/api/bookings/${booking.id}/cancel`,
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
      })
      assert.equal(cancel2.statusCode, 400)

      const userAfter = await app.prisma.user.findUnique({ where: { id: driver.userId } })
      assert.equal(userAfter.walletBalance, 1000, 'Wallet balance must not be refunded twice')
    })

    // 10. Продление через /extend корректно списывает средства
    test('10. Extension via /extend correctly deducts funds from wallet and increments paidAmount', async () => {
      const driver = await registerNewDriver('Водитель Продление')
      await app.prisma.user.update({ where: { id: driver.userId }, data: { walletBalance: 1000 } })

      // Room sp-sk-01 rate = 50 руб/ч
      const start = new Date(Date.now() + 50 * 3600 * 1000).toISOString()
      const end = new Date(Date.now() + 51 * 3600 * 1000).toISOString()

      const createRes = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        payload: { title: 'Бронь под продление', roomId: 'sp-sk-01', startTime: start, endTime: end },
      })
      assert.equal(createRes.statusCode, 201)
      const booking = JSON.parse(createRes.payload)
      assert.equal(booking.totalAmount, 50)
      assert.equal(booking.paidAmount, 50)

      // Extend by 1 hour
      const extendRes = await app.inject({
        method: 'POST',
        url: `/api/bookings/${booking.id}/extend`,
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
      })
      assert.equal(extendRes.statusCode, 200)
      const extendedBooking = JSON.parse(extendRes.payload)
      assert.equal(extendedBooking.totalAmount, 100)
      assert.equal(extendedBooking.paidAmount, 100)
      assert.equal(extendedBooking.extendedCount, 1)

      const userAfter = await app.prisma.user.findUnique({ where: { id: driver.userId } })
      assert.equal(userAfter.walletBalance, 1000 - 100, 'Balance must be deducted by initial amount + extension rate')
    })

    // 11. Два конкурентных запроса на отмену через POST (/cancel)
    test('11. Two concurrent cancellations via POST /cancel result in exactly one refund', async () => {
      const driver = await registerNewDriver('Водитель Гонка Отмены POST')
      await app.prisma.user.update({ where: { id: driver.userId }, data: { walletBalance: 1000 } })

      // Create 2-hour booking on sp-sk-01 (rate 50 -> 100 руб)
      const baseNow = Date.now()
      const start = new Date(baseNow + 60 * 3600 * 1000).toISOString()
      const end = new Date(baseNow + 62 * 3600 * 1000).toISOString()

      const createRes = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        payload: { title: 'Гонка отмен POST', roomId: 'sp-sk-01', startTime: start, endTime: end },
      })
      assert.equal(createRes.statusCode, 201)
      const booking = JSON.parse(createRes.payload)
      assert.equal(booking.paidAmount, 100)

      // Send two concurrent cancel requests via POST
      const [res1, res2] = await Promise.all([
        app.inject({
          method: 'POST',
          url: `/api/bookings/${booking.id}/cancel`,
          headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        }),
        app.inject({
          method: 'POST',
          url: `/api/bookings/${booking.id}/cancel`,
          headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        }),
      ])

      const statuses = [res1.statusCode, res2.statusCode].sort()
      assert.deepEqual(statuses, [200, 400], 'One cancel must succeed and one must be rejected with Already Inactive')

      const userAfter = await app.prisma.user.findUnique({ where: { id: driver.userId } })
      assert.equal(userAfter.walletBalance, 1000, 'Refund of 100 rubles must be credited exactly once')
    })

    // 12. Два конкурентных запроса на отмену через DELETE (/:id)
    test('12. Two concurrent cancellations via DELETE /:id result in exactly one refund', async () => {
      const driver = await registerNewDriver('Водитель Гонка Отмены DELETE')
      await app.prisma.user.update({ where: { id: driver.userId }, data: { walletBalance: 1000 } })

      // Create 2-hour booking on sp-sk-02 (rate 50 -> 100 руб)
      const baseTime = Date.now()
      const start = new Date(baseTime + 70 * 3600 * 1000).toISOString()
      const end = new Date(baseTime + 72 * 3600 * 1000).toISOString()

      const createRes = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        payload: { title: 'Гонка отмен DELETE', roomId: 'sp-sk-02', startTime: start, endTime: end },
      })
      assert.equal(createRes.statusCode, 201)
      const booking = JSON.parse(createRes.payload)
      assert.equal(booking.paidAmount, 100)

      // Send two concurrent cancel requests via DELETE
      const [res1, res2] = await Promise.all([
        app.inject({
          method: 'DELETE',
          url: `/api/bookings/${booking.id}`,
          headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        }),
        app.inject({
          method: 'DELETE',
          url: `/api/bookings/${booking.id}`,
          headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        }),
      ])

      const statuses = [res1.statusCode, res2.statusCode].sort()
      assert.deepEqual(statuses, [200, 400], 'One cancel must succeed and one must be rejected with Already Inactive')

      const userAfter = await app.prisma.user.findUnique({ where: { id: driver.userId } })
      assert.equal(userAfter.walletBalance, 1000, 'Refund of 100 rubles must be credited exactly once')
    })

    // 13. Конкурентная отмена одной брони через разные маршруты (POST + DELETE)
    test('13. Concurrent cancellation via different routes (POST + DELETE) credits refund exactly once', async () => {
      const driver = await registerNewDriver('Водитель Гонка Отмен Cross')
      await app.prisma.user.update({ where: { id: driver.userId }, data: { walletBalance: 1000 } })

      // Create 2-hour booking on sp-sk-03 (rate 70 -> 140 руб)
      const start = new Date(Date.now() + 80 * 3600 * 1000).toISOString()
      const end = new Date(Date.now() + 82 * 3600 * 1000).toISOString()

      const createRes = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        payload: { title: 'Гонка отмен Cross', roomId: 'sp-sk-03', startTime: start, endTime: end },
      })
      assert.equal(createRes.statusCode, 201)
      const booking = JSON.parse(createRes.payload)
      assert.equal(booking.paidAmount, 140)

      // Send one cancel via POST and one via DELETE concurrently
      const [resPost, resDelete] = await Promise.all([
        app.inject({
          method: 'POST',
          url: `/api/bookings/${booking.id}/cancel`,
          headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        }),
        app.inject({
          method: 'DELETE',
          url: `/api/bookings/${booking.id}`,
          headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        }),
      ])

      const statuses = [resPost.statusCode, resDelete.statusCode].sort()
      assert.deepEqual(statuses, [200, 400], 'Exactly one route must succeed (200) and the other return 400 Already Inactive')

      const userAfter = await app.prisma.user.findUnique({ where: { id: driver.userId } })
      assert.equal(userAfter.walletBalance, 1000, 'Refund of 140 rubles must be credited exactly once')
    })

    // 14. Проверка лимита кошелька при возвратах (возврат начисляется полностью, дальнейшие пополнения блокируются)
    test('14. Refund when user balance is at MAX_WALLET_BALANCE preserves full refund and blocks new topups', async () => {
      const driver = await registerNewDriver('Водитель Возврат Лимит Баланса')
      // Step 1: Initial balance 199 000 руб
      await app.prisma.user.update({ where: { id: driver.userId }, data: { walletBalance: 199000 } })

      // Step 2: Book 4 hours on sp-sk-01 (rate 50 -> 200 руб)
      const start = new Date(Date.now() + 90 * 3600 * 1000).toISOString()
      const end = new Date(Date.now() + 94 * 3600 * 1000).toISOString()

      const createRes = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        payload: { title: 'Бронь возврат при лимите', roomId: 'sp-sk-01', startTime: start, endTime: end },
      })
      assert.equal(createRes.statusCode, 201)
      const booking = JSON.parse(createRes.payload)
      assert.equal(booking.paidAmount, 200)

      // Balance after booking is 198 800 руб
      let user = await app.prisma.user.findUnique({ where: { id: driver.userId } })
      assert.equal(user.walletBalance, 198800)

      // Step 3: Topup to exactly MAX_WALLET_BALANCE (200 000 руб)
      const topupRes = await app.inject({
        method: 'POST',
        url: '/api/users/wallet/topup',
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        payload: { amount: 1200 },
      })
      assert.equal(topupRes.statusCode, 200)
      user = await app.prisma.user.findUnique({ where: { id: driver.userId } })
      assert.equal(user.walletBalance, 200000, 'Balance must be exactly at MAX_WALLET_BALANCE')

      // Step 4: Cancel booking: full 200 руб refund must be credited without loss or clipping
      const cancelRes = await app.inject({
        method: 'POST',
        url: `/api/bookings/${booking.id}/cancel`,
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
      })
      assert.equal(cancelRes.statusCode, 200)
      const cancelBody = JSON.parse(cancelRes.payload)
      assert.equal(cancelBody.refundAmount, 200, 'Full 200 руб refund must be returned')

      user = await app.prisma.user.findUnique({ where: { id: driver.userId } })
      assert.equal(user.walletBalance, 200200, 'User balance must hold the full returned money (200 200 руб)')

      // Step 5: Verify that voluntary topup is blocked while balance is >= MAX_WALLET_BALANCE
      const blockedTopup = await app.inject({
        method: 'POST',
        url: '/api/users/wallet/topup',
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        payload: { amount: 100 },
      })
      assert.equal(blockedTopup.statusCode, 400, 'Topup must be blocked when balance exceeds MAX_WALLET_BALANCE')
      const blockedBody = JSON.parse(blockedTopup.payload)
      assert.ok(blockedBody.detail?.includes('Лимит') || blockedBody.title?.includes('Wallet Limit Exceeded'))
    })

    // 15. Одновременная отмена и продление одной брони
    test('15. Concurrent cancellation and extension maintain strict balance and booking consistency', async () => {
      const driver = await registerNewDriver('Водитель Гонка Отмена-Продление')
      const initialBalance = 2000
      await app.prisma.user.update({ where: { id: driver.userId }, data: { walletBalance: initialBalance } })

      // Create 2-hour booking on sp-sk-01 (rate 50 -> 100 руб)
      const start = new Date(Date.now() + 100 * 3600 * 1000).toISOString()
      const end = new Date(Date.now() + 102 * 3600 * 1000).toISOString()

      const createRes = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        payload: { title: 'Гонка отмена-продление', roomId: 'sp-sk-01', startTime: start, endTime: end },
      })
      assert.equal(createRes.statusCode, 201)
      const booking = JSON.parse(createRes.payload)
      assert.equal(booking.totalAmount, 100)
      assert.equal(booking.paidAmount, 100)

      // Send concurrent cancel and extend requests
      const [cancelRes, extendRes] = await Promise.all([
        app.inject({
          method: 'POST',
          url: `/api/bookings/${booking.id}/cancel`,
          headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        }),
        app.inject({
          method: 'POST',
          url: `/api/bookings/${booking.id}/extend`,
          headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        }),
      ])

      const bookingAfter = await app.prisma.booking.findUnique({ where: { id: booking.id } })
      const userAfter = await app.prisma.user.findUnique({ where: { id: driver.userId } })

      // Case A: Extend succeeded, then Cancel succeeded (or cancelled based on extended amount)
      if (extendRes.statusCode === 200 && cancelRes.statusCode === 200) {
        assert.equal(bookingAfter.status, 'cancelled')
        // Cancel should have refunded the full extended amount (150 rubles), restoring initial 2000
        assert.equal(userAfter.walletBalance, initialBalance, 'Full balance must be restored')
      }
      // Case B: Cancel succeeded first (200), Extend was rejected (400)
      else if (cancelRes.statusCode === 200 && extendRes.statusCode === 400) {
        assert.equal(bookingAfter.status, 'cancelled')
        const extendBody = JSON.parse(extendRes.payload)
        assert.ok(extendBody.detail?.includes('Невозможно продлить') || extendBody.title?.includes('Invalid Status Transition'))
        assert.equal(userAfter.walletBalance, initialBalance, 'Full balance must be restored')
      }
      // Case C: Extend succeeded (200), Cancel failed
      else {
        assert.fail(`Unexpected status combination: cancel=${cancelRes.statusCode}, extend=${extendRes.statusCode}`)
      }
    })

    // 16. Отмена после успешно завершившегося продления (refundAmount учитывает продление)
    test('16. Cancellation after successful extension refunds full paid amount including extension cost', async () => {
      const driver = await registerNewDriver('Водитель Отмена После Продления')
      const initialBalance = 2000
      await app.prisma.user.update({ where: { id: driver.userId }, data: { walletBalance: initialBalance } })

      // Create 1-hour booking on sp-sk-01 (rate 50 -> 50 руб)
      const start = new Date(Date.now() + 110 * 3600 * 1000).toISOString()
      const end = new Date(Date.now() + 111 * 3600 * 1000).toISOString()

      const createRes = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        payload: { title: 'Бронь под продление и отмену', roomId: 'sp-sk-01', startTime: start, endTime: end },
      })
      assert.equal(createRes.statusCode, 201)
      const booking = JSON.parse(createRes.payload)
      assert.equal(booking.totalAmount, 50)
      assert.equal(booking.paidAmount, 50)

      // Step 1: Extend by 1 hour (cost 50 руб, total 100 руб)
      const extendRes = await app.inject({
        method: 'POST',
        url: `/api/bookings/${booking.id}/extend`,
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
      })
      assert.equal(extendRes.statusCode, 200)
      const extended = JSON.parse(extendRes.payload)
      assert.equal(extended.totalAmount, 100)
      assert.equal(extended.paidAmount, 100)

      let user = await app.prisma.user.findUnique({ where: { id: driver.userId } })
      assert.equal(user.walletBalance, initialBalance - 100)

      // Step 2: Cancel booking before start
      const cancelRes = await app.inject({
        method: 'POST',
        url: `/api/bookings/${booking.id}/cancel`,
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
      })
      assert.equal(cancelRes.statusCode, 200)
      const cancelBody = JSON.parse(cancelRes.payload)
      assert.equal(cancelBody.refundAmount, 100, 'Refund must include the extension cost (100 руб, not old 50 руб)')

      user = await app.prisma.user.findUnique({ where: { id: driver.userId } })
      assert.equal(user.walletBalance, initialBalance, 'Initial balance must be completely restored')

      const bookingAfter = await app.prisma.booking.findUnique({ where: { id: booking.id } })
      assert.equal(bookingAfter.status, 'cancelled')
      assert.equal(bookingAfter.paidAmount, 0)
    })

    // 17. Продление после успешно завершившейся отмены отклоняется
    test('17. Extension after cancellation is strictly rejected with 400 Bad Request', async () => {
      const driver = await registerNewDriver('Водитель Продление После Отмены')
      const initialBalance = 2000
      await app.prisma.user.update({ where: { id: driver.userId }, data: { walletBalance: initialBalance } })

      // Create 2-hour booking on sp-sk-01 (rate 50 -> 100 руб)
      const start = new Date(Date.now() + 120 * 3600 * 1000).toISOString()
      const end = new Date(Date.now() + 122 * 3600 * 1000).toISOString()

      const createRes = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        payload: { title: 'Бронь отмена затем продление', roomId: 'sp-sk-01', startTime: start, endTime: end },
      })
      assert.equal(createRes.statusCode, 201)
      const booking = JSON.parse(createRes.payload)

      // Cancel booking
      const cancelRes = await app.inject({
        method: 'POST',
        url: `/api/bookings/${booking.id}/cancel`,
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
      })
      assert.equal(cancelRes.statusCode, 200)

      let user = await app.prisma.user.findUnique({ where: { id: driver.userId } })
      assert.equal(user.walletBalance, initialBalance)

      // Attempt to extend cancelled booking
      const extendRes = await app.inject({
        method: 'POST',
        url: `/api/bookings/${booking.id}/extend`,
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
      })
      assert.equal(extendRes.statusCode, 400, 'Extension of cancelled booking must be rejected with 400')
      const extendBody = JSON.parse(extendRes.payload)
      assert.ok(extendBody.detail?.includes('Невозможно продлить') || extendBody.title?.includes('Invalid Status Transition'))

      // Verify balance and booking status remain untouched
      user = await app.prisma.user.findUnique({ where: { id: driver.userId } })
      assert.equal(user.walletBalance, initialBalance, 'No funds deducted for rejected extension')

      const bookingAfter = await app.prisma.booking.findUnique({ where: { id: booking.id } })
      assert.equal(bookingAfter.status, 'cancelled')
    })

    // 18. Согласованность баланса, paidAmount, totalAmount и времени при веере конкурентных запросов
    test('18. Fan of concurrent cancels and extensions preserves financial invariants', async () => {
      const driver = await registerNewDriver('Водитель Веер Конкурентных Запросов')
      const initialBalance = 3000
      await app.prisma.user.update({ where: { id: driver.userId }, data: { walletBalance: initialBalance } })

      // Create 2-hour booking on sp-sk-01 (rate 50 -> 100 руб)
      const start = new Date(Date.now() + 130 * 3600 * 1000).toISOString()
      const end = new Date(Date.now() + 132 * 3600 * 1000).toISOString()

      const createRes = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        payload: { title: 'Бронь веер конкуренции', roomId: 'sp-sk-01', startTime: start, endTime: end },
      })
      assert.equal(createRes.statusCode, 201)
      const booking = JSON.parse(createRes.payload)

      // Send concurrent fan: 2 extensions and 2 cancellations
      const [_resExt1, _resExt2, resCanc1, resCanc2] = await Promise.all([
        app.inject({
          method: 'POST',
          url: `/api/bookings/${booking.id}/extend`,
          headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        }),
        app.inject({
          method: 'POST',
          url: `/api/bookings/${booking.id}/extend`,
          headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        }),
        app.inject({
          method: 'POST',
          url: `/api/bookings/${booking.id}/cancel`,
          headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        }),
        app.inject({
          method: 'DELETE',
          url: `/api/bookings/${booking.id}`,
          headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        }),
      ])

      const bookingAfter = await app.prisma.booking.findUnique({ where: { id: booking.id } })
      const userAfter = await app.prisma.user.findUnique({ where: { id: driver.userId } })

      // Since cancellations were sent, the booking must end up cancelled
      assert.equal(bookingAfter.status, 'cancelled')

      // Exactly ONE cancellation must succeed (200), the other must return 400 Already Inactive
      const cancelStatuses = [resCanc1.statusCode, resCanc2.statusCode].sort()
      assert.deepEqual(cancelStatuses, [200, 400], 'Exactly one cancellation must succeed')

      // Invariant: Balance must equal initialBalance (since all debited funds were refunded)
      assert.equal(userAfter.walletBalance, initialBalance, 'Balance must be completely restored after cancellation')
      assert.equal(bookingAfter.paidAmount, 0, 'Remaining paidAmount must be 0 after full cancellation')
    })

    // 19. Два одновременных продления одной активной брони
    test('19. Two concurrent extensions serialize properly and extend booking by 2 hours total', async () => {
      const driver = await registerNewDriver('Водитель Два Продления')
      const initialBalance = 2000
      await app.prisma.user.update({ where: { id: driver.userId }, data: { walletBalance: initialBalance } })

      // Create 1-hour booking on sp-sk-01 (rate 50 -> 50 руб)
      const baseNow = Date.now()
      const start = new Date(baseNow + 150 * 3600 * 1000).toISOString()
      const end = new Date(baseNow + 151 * 3600 * 1000).toISOString()

      const createRes = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        payload: { title: 'Два одновременных продления', roomId: 'sp-sk-01', startTime: start, endTime: end },
      })
      assert.equal(createRes.statusCode, 201)
      const booking = JSON.parse(createRes.payload)

      // Send 2 concurrent extend requests
      const [ext1, ext2] = await Promise.all([
        app.inject({
          method: 'POST',
          url: `/api/bookings/${booking.id}/extend`,
          headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        }),
        app.inject({
          method: 'POST',
          url: `/api/bookings/${booking.id}/extend`,
          headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        }),
      ])

      assert.equal(ext1.statusCode, 200, 'First extension must succeed')
      assert.equal(ext2.statusCode, 200, 'Second extension must succeed')

      const bookingAfter = await app.prisma.booking.findUnique({ where: { id: booking.id } })
      const userAfter = await app.prisma.user.findUnique({ where: { id: driver.userId } })

      // Both extensions added 1 hour (total 3 hours from start)
      const expectedEndMs = new Date(start).getTime() + 3 * 3600 * 1000
      assert.equal(new Date(bookingAfter.endTime).getTime(), expectedEndMs, 'endTime must account for both extensions (+2h)')
      assert.equal(bookingAfter.extendedCount, 2, 'extendedCount must equal 2')
      assert.equal(bookingAfter.totalAmount, 150, 'totalAmount must equal 150 (50 initial + 50 + 50)')
      assert.equal(bookingAfter.paidAmount, 150, 'paidAmount must equal 150')

      // User balance must reflect 3 hours paid (50 * 3 = 150)
      assert.equal(userAfter.walletBalance, initialBalance - 150, 'Wallet balance must be debited for both extensions')
    })

    // 20. Отмена, ожидающая завершения продления
    test('20. Cancellation queued after extension receives up-to-date paidAmount and refunds full amount', async () => {
      const driver = await registerNewDriver('Водитель Отмена Ждет Продления')
      const initialBalance = 2000
      await app.prisma.user.update({ where: { id: driver.userId }, data: { walletBalance: initialBalance } })

      // Create 1-hour booking on sp-sk-01 (rate 50 -> 50 руб)
      const start = new Date(Date.now() + 160 * 3600 * 1000).toISOString()
      const end = new Date(Date.now() + 161 * 3600 * 1000).toISOString()

      const createRes = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        payload: { title: 'Отмена ждет продления', roomId: 'sp-sk-01', startTime: start, endTime: end },
      })
      assert.equal(createRes.statusCode, 201)
      const booking = JSON.parse(createRes.payload)

      // Send extension first, immediately followed by cancellation
      const pExtend = app.inject({
        method: 'POST',
        url: `/api/bookings/${booking.id}/extend`,
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
      })
      const pCancel = app.inject({
        method: 'POST',
        url: `/api/bookings/${booking.id}/cancel`,
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
      })

      const [resExtend, resCancel] = await Promise.all([pExtend, pCancel])

      const bookingAfter = await app.prisma.booking.findUnique({ where: { id: booking.id } })
      const userAfter = await app.prisma.user.findUnique({ where: { id: driver.userId } })

      assert.equal(bookingAfter.status, 'cancelled')
      assert.equal(userAfter.walletBalance, initialBalance, 'Full initial balance must be restored regardless of execution order')
      assert.equal(bookingAfter.paidAmount, 0, 'No remaining paidAmount after full cancellation')

      if (resExtend.statusCode === 200) {
        assert.equal(resCancel.statusCode, 200)
        const cancelBody = JSON.parse(resCancel.payload)
        assert.equal(cancelBody.refundAmount, 100, 'Cancellation following extension must refund full extended cost (100 руб)')
      }
    })

    // 21. Продление, ожидающее завершения отмены
    test('21. Extension queued after cancellation is strictly rejected and does not deduct balance', async () => {
      const driver = await registerNewDriver('Водитель Продление Ждет Отмены')
      const initialBalance = 2000
      await app.prisma.user.update({ where: { id: driver.userId }, data: { walletBalance: initialBalance } })

      const start = new Date(Date.now() + 170 * 3600 * 1000).toISOString()
      const end = new Date(Date.now() + 171 * 3600 * 1000).toISOString()

      const createRes = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        payload: { title: 'Продление ждет отмены', roomId: 'sp-sk-01', startTime: start, endTime: end },
      })
      assert.equal(createRes.statusCode, 201)
      const booking = JSON.parse(createRes.payload)

      // Send cancel first, immediately followed by extension
      const pCancel = app.inject({
        method: 'POST',
        url: `/api/bookings/${booking.id}/cancel`,
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
      })
      const pExtend = app.inject({
        method: 'POST',
        url: `/api/bookings/${booking.id}/extend`,
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
      })

      const [resCancel, resExtend] = await Promise.all([pCancel, pExtend])

      const bookingAfter = await app.prisma.booking.findUnique({ where: { id: booking.id } })
      const userAfter = await app.prisma.user.findUnique({ where: { id: driver.userId } })

      assert.equal(bookingAfter.status, 'cancelled')
      assert.equal(userAfter.walletBalance, initialBalance, 'Initial balance must be restored')

      if (resCancel.statusCode === 200 && resExtend.statusCode === 400) {
        const extendBody = JSON.parse(resExtend.payload)
        assert.ok(extendBody.detail?.includes('Невозможно продлить') || extendBody.title?.includes('Invalid Status Transition'))
      }
    })

    // 22. Согласованность walletBalance, paidAmount, totalAmount, endTime и extendedCount при цепочке операций
    test('22. Strict consistency across walletBalance, paidAmount, totalAmount, endTime and extendedCount', async () => {
      const driver = await registerNewDriver('Водитель Цепочка Согласованности')
      const initialBalance = 5000
      await app.prisma.user.update({ where: { id: driver.userId }, data: { walletBalance: initialBalance } })

      // Create 2-hour booking on sp-sk-01 (rate 50 -> 100 руб)
      const start = new Date(Date.now() + 180 * 3600 * 1000).toISOString()
      const end = new Date(Date.now() + 182 * 3600 * 1000).toISOString()

      const createRes = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        payload: { title: 'Цепочка согласованности', roomId: 'sp-sk-01', startTime: start, endTime: end },
      })
      assert.equal(createRes.statusCode, 201)
      const booking = JSON.parse(createRes.payload)

      // Run 3 concurrent extensions
      const extResults = await Promise.all([
        app.inject({
          method: 'POST',
          url: `/api/bookings/${booking.id}/extend`,
          headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        }),
        app.inject({
          method: 'POST',
          url: `/api/bookings/${booking.id}/extend`,
          headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        }),
        app.inject({
          method: 'POST',
          url: `/api/bookings/${booking.id}/extend`,
          headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        }),
      ])

      for (const res of extResults) {
        assert.equal(res.statusCode, 200, 'Each concurrent extension in fan must succeed')
      }

      const bookingMid = await app.prisma.booking.findUnique({ where: { id: booking.id } })
      const userMid = await app.prisma.user.findUnique({ where: { id: driver.userId } })

      // 2h initial + 3h extensions = 5h total = 250 руб
      const expectedEndMs = new Date(start).getTime() + 5 * 3600 * 1000
      assert.equal(new Date(bookingMid.endTime).getTime(), expectedEndMs)
      assert.equal(bookingMid.extendedCount, 3)
      assert.equal(bookingMid.totalAmount, 250)
      assert.equal(bookingMid.paidAmount, 250)
      assert.equal(userMid.walletBalance, initialBalance - 250)

      // Now cancel via POST and DELETE concurrently
      const [cancPost, cancDel] = await Promise.all([
        app.inject({
          method: 'POST',
          url: `/api/bookings/${booking.id}/cancel`,
          headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        }),
        app.inject({
          method: 'DELETE',
          url: `/api/bookings/${booking.id}`,
          headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        }),
      ])

      const cancelCodes = [cancPost.statusCode, cancDel.statusCode].sort()
      assert.deepEqual(cancelCodes, [200, 400], 'Exactly one cancellation in fan must succeed')

      const bookingFinal = await app.prisma.booking.findUnique({ where: { id: booking.id } })
      const userFinal = await app.prisma.user.findUnique({ where: { id: driver.userId } })

      assert.equal(bookingFinal.status, 'cancelled')
      assert.equal(bookingFinal.paidAmount, 0, 'Remaining paidAmount must be 0')
      assert.equal(userFinal.walletBalance, initialBalance, 'Complete initial balance (5000) must be restored')
    })
  })

  describe('Stage 4 Security Remediations', () => {
    // 1. CORS
    test('Stage 4.1: CORS allows configured trusted origin and rejects untrusted origins (github.io wildcard removed)', async () => {
      // Create production app with explicit ALLOWED_ORIGIN
      process.env.ALLOWED_ORIGIN = 'https://parkix.example.com'
      const trustedApp = await buildApp({
        isProduction: true,
        cookieSecret: 'parkix_prod_test_cookie_secret_32_characters_long!!',
        csrfSecret: 'parkix_prod_test_csrf_secret_32_characters_long!!',
      })
      await trustedApp.ready()

      // 1. Trusted origin receives Access-Control-Allow-Origin
      const trustedRes = await trustedApp.inject({
        method: 'OPTIONS',
        url: '/api/rooms',
        headers: {
          origin: 'https://parkix.example.com',
          'access-control-request-method': 'GET',
        },
      })
      assert.equal(trustedRes.headers['access-control-allow-origin'], 'https://parkix.example.com')
      assert.equal(trustedRes.headers['access-control-allow-credentials'], 'true')

      // 2. Malicious github.io subdomain does NOT receive allow-origin header
      const evilRes = await trustedApp.inject({
        method: 'OPTIONS',
        url: '/api/rooms',
        headers: {
          origin: 'https://evil-attacker.github.io',
          'access-control-request-method': 'GET',
        },
      })
      assert.equal(evilRes.headers['access-control-allow-origin'], undefined, 'Untrusted github.io origin must not get allow-origin')

      // 3. Untrusted origin attempting GET /api/auth/me receives no allow-origin header
      const evilGet = await trustedApp.inject({
        method: 'GET',
        url: '/api/auth/me',
        headers: {
          origin: 'https://evil-attacker.github.io',
        },
      })
      assert.equal(evilGet.headers['access-control-allow-origin'], undefined)

      await trustedApp.close()
      delete process.env.ALLOWED_ORIGIN
    })

    // 2. Availability check data leak
    test('Stage 4.2: POST /api/availability/check does not leak bookingId, title, vehiclePlate or personal info', async () => {
      const driver = await registerNewDriver('Водитель Для Проверки Доступности')
      const start = new Date(Date.now() + 100 * 3600 * 1000).toISOString()
      const end = new Date(Date.now() + 102 * 3600 * 1000).toISOString()

      // Create a booking with title and vehicle plate
      const bookRes = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        payload: {
          title: 'Секретная Бронь Генерального Директора',
          roomId: 'sp-sk-01',
          startTime: start,
          endTime: end,
          vehiclePlate: 'А 999 АА 99',
        },
      })
      assert.equal(bookRes.statusCode, 201)
      const bookingData = JSON.parse(bookRes.payload)

      // Anonymous check availability for overlapping interval
      const checkRes = await app.inject({
        method: 'POST',
        url: '/api/availability/check',
        payload: {
          startTime: start,
          endTime: end,
          roomId: 'sp-sk-01',
        },
      })
      assert.equal(checkRes.statusCode, 200)
      const body = JSON.parse(checkRes.payload)
      assert.equal(body.hasConflict, true)
      assert.ok(Array.isArray(body.conflicts))
      assert.ok(body.conflicts.length > 0)

      const conflict = body.conflicts.find((c: any) => c.roomId === 'sp-sk-01')
      assert.ok(conflict, 'Conflict for sp-sk-01 must be present')
      assert.equal(conflict.roomId, 'sp-sk-01')
      assert.ok(conflict.startTime)
      assert.ok(conflict.endTime)

      // Strictly verify NO PII or internal IDs leak
      assert.equal(conflict.title, undefined, 'title must NOT be present in conflict element')
      assert.equal(conflict.bookingId, undefined, 'bookingId must NOT be present in conflict element')
      assert.equal(conflict.id, undefined, 'id must NOT be present in conflict element')
      assert.equal(conflict.vehiclePlate, undefined, 'vehiclePlate must NOT be present in conflict element')
      assert.equal(conflict.organizerName, undefined, 'organizerName must NOT be present in conflict element')
      assert.equal(checkRes.payload.includes('Секретная Бронь'), false, 'Response payload must not contain secret title')
      assert.equal(checkRes.payload.includes('А 999 АА 99'), false, 'Response payload must not contain license plate')
      assert.equal(checkRes.payload.includes(bookingData.id), false, 'Response payload must not contain internal bookingId')
    })

    // 3. Password verification without plaintext fallback
    test('Stage 4.3: verifyPassword strictly rejects empty hashes, plaintext passwords, and unknown formats', () => {
      // 1. Empty or whitespace passwordHash
      assert.equal(verifyPassword('user123', ''), false)
      assert.equal(verifyPassword('user123', '   '), false)
      assert.equal(verifyPassword('', 'pbkdf2$100000$1112131415161718191a1b1c1d1e1f20$d7a0b3478f020f2d2433f0880d57a5f36dfceb4dad92c0e8f619da37de035b51'), false)

      // 2. Plaintext password stored directly (fallback removed)
      assert.equal(verifyPassword('user123', 'user123'), false, 'Plaintext match must NOT be accepted')
      assert.equal(verifyPassword('admin123', 'admin123'), false, 'Plaintext admin password must NOT be accepted')

      // 3. Unknown or malformed hash format
      assert.equal(verifyPassword('user123', 'sha256$100000$abcdef$123456'), false)
      assert.equal(verifyPassword('user123', 'md5$password'), false)
      assert.equal(verifyPassword('user123', 'pbkdf2$50000$salt$hash'), false)

      // 4. Valid pbkdf2 format verifies correctly
      const validHash = 'pbkdf2$100000$1112131415161718191a1b1c1d1e1f20$d7a0b3478f020f2d2433f0880d57a5f36dfceb4dad92c0e8f619da37de035b51'
      assert.equal(verifyPassword('user123', validHash), true)
      assert.equal(verifyPassword('wrongpass', validHash), false)
    })

    // 4. CSRF origin and referer verification
    test('Stage 4.4: CSRF verifies Referer when Origin is absent, rejects untrusted Referer, and rejects session requests without both', async () => {
      const driver = await loginAsDriver()

      // 1. Request with session cookie but BOTH Origin and Referer missing -> 403 CSRF Origin Verification Failed
      const noOriginNoReferer = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: {
          cookie: driver.cookie,
          'x-csrf-token': driver.csrf,
        },
        skipDefaultOrigin: true,
        payload: {
          title: 'Тест CSRF Без Источника',
          roomId: 'sp-sk-02',
          startTime: new Date(Date.now() + 110 * 3600 * 1000).toISOString(),
          endTime: new Date(Date.now() + 112 * 3600 * 1000).toISOString(),
        },
      })
      assert.equal(noOriginNoReferer.statusCode, 403)
      const errBody1 = JSON.parse(noOriginNoReferer.payload)
      assert.equal(errBody1.title, 'CSRF Origin Verification Failed')

      // 2. Request without Origin, but with valid trusted Referer -> succeeds (passes origin/referer check)
      const validReferer = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: {
          cookie: driver.cookie,
          'x-csrf-token': driver.csrf,
          referer: 'http://localhost/dashboard/bookings',
        },
        skipDefaultOrigin: true,
        payload: {
          title: 'Тест CSRF с валидным Referer',
          roomId: 'sp-sk-02',
          startTime: new Date(Date.now() + 110 * 3600 * 1000).toISOString(),
          endTime: new Date(Date.now() + 112 * 3600 * 1000).toISOString(),
        },
      })
      assert.equal(validReferer.statusCode, 201)

      // 3. Request with untrusted Referer -> 403 CSRF Origin Verification Failed
      const invalidReferer = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: {
          cookie: driver.cookie,
          'x-csrf-token': driver.csrf,
          referer: 'https://evil-phishing-site.com/steal-account',
        },
        skipDefaultOrigin: true,
        payload: {
          title: 'Тест CSRF с невалидным Referer',
          roomId: 'sp-sk-02',
          startTime: new Date(Date.now() + 114 * 3600 * 1000).toISOString(),
          endTime: new Date(Date.now() + 116 * 3600 * 1000).toISOString(),
        },
      })
      assert.equal(invalidReferer.statusCode, 403)
      const errBody3 = JSON.parse(invalidReferer.payload)
      assert.equal(errBody3.title, 'CSRF Origin Verification Failed')

      // 4. Erroneous configuration without scheme (ALLOWED_ORIGIN="api.parkix.ru") with foreign Origin -> strictly 403
      const prevAllowed = process.env.ALLOWED_ORIGIN
      process.env.ALLOWED_ORIGIN = 'api.parkix.ru'
      try {
        const foreignRes = await app.inject({
          method: 'POST',
          url: '/api/bookings',
          headers: {
            host: 'api.parkix.ru',
            cookie: driver.cookie,
            'x-csrf-token': driver.csrf,
            origin: 'https://evil.com',
          },
          payload: {
            title: 'Атака межсайтового запроса',
            roomId: 'sp-sk-02',
            startTime: new Date(Date.now() + 118 * 3600 * 1000).toISOString(),
            endTime: new Date(Date.now() + 120 * 3600 * 1000).toISOString(),
          },
        })
        assert.equal(foreignRes.statusCode, 403, 'Foreign origin must be rejected with 403 even if server Host matches misconfigured ALLOWED_ORIGIN')
        const errBody4 = JSON.parse(foreignRes.payload)
        assert.equal(errBody4.title, 'CSRF Origin Verification Failed')
      } finally {
        if (prevAllowed !== undefined) {
          process.env.ALLOWED_ORIGIN = prevAllowed
        } else {
          delete process.env.ALLOWED_ORIGIN
        }
      }
    })

    // 5. Mask 500 error details in production
    test('Stage 4.5: Global error handler masks 500 error details in production mode', async () => {
      const prodApp = await buildApp({
        isProduction: true,
        cookieSecret: 'parkix_prod_test_cookie_secret_32_characters_long!!',
        csrfSecret: 'parkix_prod_test_csrf_secret_32_characters_long!!',
      })
      // Add a test route throwing an internal server error
      prodApp.get('/api/test-internal-error', async () => {
        throw new Error('Sensitive database credentials connection failure table users column passwordHash')
      })
      await prodApp.ready()

      const res = await prodApp.inject({
        method: 'GET',
        url: '/api/test-internal-error',
      })
      assert.equal(res.statusCode, 500)
      const problem = JSON.parse(res.payload)
      assert.equal(problem.status, 500)
      assert.equal(problem.detail, 'Внутренняя ошибка сервера', 'detail must be masked in production')
      assert.equal(res.payload.includes('Sensitive database credentials'), false, 'Internal exception message must not leak')
      assert.equal(problem.stack, undefined, 'Stack trace must not be present')

      await prodApp.close()
    })

    // 6. Login brute force protection
    test('Stage 4.6: Account-level brute-force protection locks after consecutive failures and resets on success', async () => {
      resetAllLoginAttempts()
      const targetUser = 'test_bruteforce_driver@parkix.ru'

      // Send 5 consecutive failed login attempts
      for (let i = 1; i <= 5; i++) {
        const failRes = await app.inject({
          method: 'POST',
          url: '/api/auth/login',
          remoteAddress: `192.168.200.${i}`, // Rotating IP to test account-level lockout independent of IP
          payload: {
            login: targetUser,
            password: `bad_pass_${i}`,
          },
        })
        assert.equal(failRes.statusCode, 401, `Attempt ${i} must return 401 Unauthorized`)
      }

      // 6th attempt should be locked out with 429
      const lockedRes = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        remoteAddress: '192.168.200.6',
        payload: {
          login: targetUser,
          password: 'even_if_correct_now',
        },
      })
      assert.equal(lockedRes.statusCode, 429, 'Locked account must receive 429 Too Many Requests')
      assert.ok(lockedRes.headers['retry-after'], 'Retry-After header must be set')
      const problem = JSON.parse(lockedRes.payload)
      assert.equal(problem.status, 429)

      // Behavior for non-existent account must be identical (no enumeration)
      const nonExistent = 'nobody_never_existed_12345@parkix.ru'
      for (let i = 1; i <= 5; i++) {
        const failRes = await app.inject({
          method: 'POST',
          url: '/api/auth/login',
          remoteAddress: `192.168.201.${i}`,
          payload: {
            login: nonExistent,
            password: `bad_pass_${i}`,
          },
        })
        assert.equal(failRes.statusCode, 401)
      }
      const lockedNonExistent = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        remoteAddress: '192.168.201.6',
        payload: {
          login: nonExistent,
          password: 'any',
        },
      })
      assert.equal(lockedNonExistent.statusCode, 429, 'Non-existent account must lock out identically')

      // Reset counter on successful login before hitting limit
      const resetUser = await registerNewDriver('Водитель Сброса Счетчика')
      // 2 failed attempts
      for (let i = 1; i <= 2; i++) {
        const fail = await app.inject({
          method: 'POST',
          url: '/api/auth/login',
          payload: { login: resetUser.email, password: 'wrong' },
        })
        assert.equal(fail.statusCode, 401)
      }
      // Successful login resets counter
      const success = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { login: resetUser.email, password: 'Password123!' },
      })
      assert.equal(success.statusCode, 200)

      // Next failure should be attempt 1 again (not locked)
      const failAfterSuccess = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { login: resetUser.email, password: 'wrong_again' },
      })
      assert.equal(failAfterSuccess.statusCode, 401, 'Counter was reset, so 1 failure must not lock')

      resetAllLoginAttempts()
    })
  })

  describe('Stage 5: API, Error Handling and Data Integrity Fixes', () => {
    test('1. Prisma P2002 error mapping returns 409 Conflict with RFC 9457 Problem Details', async () => {
      const driver1 = await registerNewDriver('Водитель Уникальный 1')
      const driver2 = await registerNewDriver('Водитель Уникальный 2')

      // Attempt to change driver2 email to driver1 email via PUT /api/auth/me
      const dupRes = await app.inject({
        method: 'PUT',
        url: '/api/auth/me',
        headers: {
          cookie: driver2.cookie,
          'x-csrf-token': driver2.csrf,
        },
        payload: {
          email: driver1.email,
        },
      })
      assert.equal(dupRes.statusCode, 409)
      const body = JSON.parse(dupRes.payload)
      assert.equal(body.status, 409)
      assert.equal(body.title, 'Conflict')
      assert.ok(body.detail.includes('уникальными данными'))
      assert.equal(body.type, 'https://example.com/problems/conflict')

      // Attempt registration with existing login directly
      const dupReg = await app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: {
          name: 'Дубликат',
          email: driver1.email,
          login: driver1.login,
          password: 'Password123!',
        },
      })
      assert.equal(dupReg.statusCode, 409)
    })

    test('2. Prisma P2025 error mapping returns 404 Not Found with RFC 9457 Problem Details', async () => {
      const driver = await registerNewDriver('Водитель P2025 Тест')

      // Directly trigger a delete on a nonexistent record through an operation throwing P2025
      const notFoundRes = await app.inject({
        method: 'DELETE',
        url: '/api/users/garage/car-non-existent-99999',
        headers: {
          cookie: driver.cookie,
          'x-csrf-token': driver.csrf,
        },
      })
      assert.equal(notFoundRes.statusCode, 404)
      const body = JSON.parse(notFoundRes.payload)
      assert.equal(body.status, 404)
      assert.equal(body.title, 'Car Not Found')
    })

    test('3. Race condition between concurrent cancel and leave on active booking', async () => {
      const driver = await registerNewDriver('Водитель Гонка Отмены и Выезда')
      await app.prisma.user.update({ where: { id: driver.userId }, data: { walletBalance: 5000 } })

      // Create valid future booking and adjust startTime in DB to simulate currently active session
      const baseNow = Date.now()
      const startTime = new Date(baseNow + 60 * 1000).toISOString()
      const endTime = new Date(baseNow + 2 * 3600 * 1000).toISOString()

      const createRes = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        payload: {
          roomId: 'sp-bc-01',
          startTime,
          endTime,
          title: 'Гонка Cancel Leave',
        },
      })
      assert.equal(createRes.statusCode, 201)
      const booking = JSON.parse(createRes.payload)

      // Move startTime into the past so the booking is active and ready for leave
      await app.prisma.booking.update({
        where: { id: booking.id },
        data: { startTime: new Date(baseNow - 10 * 60 * 1000) },
      })

      // Send cancel and leave simultaneously
      const [resCancel, resLeave] = await Promise.all([
        app.inject({
          method: 'POST',
          url: `/api/bookings/${booking.id}/cancel`,
          headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        }),
        app.inject({
          method: 'POST',
          url: `/api/bookings/${booking.id}/leave`,
          headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        }),
      ])

      const statuses = [resCancel.statusCode, resLeave.statusCode].sort()
      assert.deepEqual(statuses, [200, 400], 'Exactly one request must succeed with 200, and one must fail with 400')

      // Verify that the final booking status matches the winning operation
      const finalBooking = await app.prisma.booking.findUnique({ where: { id: booking.id } })
      assert.ok(['cancelled', 'completed'].includes(finalBooking.status))

      if (finalBooking.status === 'completed') {
        // If leave won, cancel must have failed and NO refund was issued
        assert.equal(resLeave.statusCode, 200)
        assert.equal(resCancel.statusCode, 400)
        assert.equal(finalBooking.paidAmount, booking.paidAmount)
      } else {
        // If cancel won, leave must have failed
        assert.equal(resCancel.statusCode, 200)
        assert.equal(resLeave.statusCode, 400)
        assert.equal(finalBooking.status, 'cancelled')
      }

      // Repeat leave on the finalized booking is rejected
      const repeatLeave = await app.inject({
        method: 'POST',
        url: `/api/bookings/${booking.id}/leave`,
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
      })
      assert.equal(repeatLeave.statusCode, 400)
      const repeatBody = JSON.parse(repeatLeave.payload)
      assert.ok(repeatBody.detail.includes('уже завершено или отменено'))
    })

    test('4. PII leakage removal: 409 Booking Conflict does NOT reveal another booking title', async () => {
      const driverA = await registerNewDriver('Водитель Секретный')
      const driverB = await registerNewDriver('Водитель Любопытный')
      await app.prisma.user.update({ where: { id: driverA.userId }, data: { walletBalance: 5000 } })
      await app.prisma.user.update({ where: { id: driverB.userId }, data: { walletBalance: 5000 } })

      const start = new Date(Date.now() + 24 * 3600 * 1000).toISOString()
      const end = new Date(Date.now() + 26 * 3600 * 1000).toISOString()
      const secretTitle = 'Секретная встреча совета директоров Газпром 2026'

      const createARes = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: { cookie: driverA.cookie, 'x-csrf-token': driverA.csrf },
        payload: {
          roomId: 'sp-bc-03',
          startTime: start,
          endTime: end,
          title: secretTitle,
        },
      })
      assert.equal(createARes.statusCode, 201)

      // Driver B tries to book overlapping interval
      const conflictRes = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: { cookie: driverB.cookie, 'x-csrf-token': driverB.csrf },
        payload: {
          roomId: 'sp-bc-03',
          startTime: start,
          endTime: end,
          title: 'Обычная парковка B',
        },
      })
      assert.equal(conflictRes.statusCode, 409)
      const conflictBody = JSON.parse(conflictRes.payload)
      assert.ok(!conflictBody.detail.includes(secretTitle), 'Conflict error must NOT leak secret title of another user')
      assert.ok(!conflictBody.detail.includes('событие'), 'Conflict error must NOT include event title tag')
      assert.ok(conflictBody.detail.includes('sp-bc-03') || conflictBody.detail.includes('BC-03'), 'Conflict error includes spot code')
    })

    test('5. Time interval validation in POST /api/availability/check', async () => {
      // 1. Inverted interval (startTime > endTime) -> 400 Bad Request
      const invertedRes = await app.inject({
        method: 'POST',
        url: '/api/availability/check',
        payload: {
          startTime: '2026-11-20T16:00:00Z',
          endTime: '2026-11-20T12:00:00Z',
        },
      })
      assert.equal(invertedRes.statusCode, 400)
      const invertedBody = JSON.parse(invertedRes.payload)
      assert.equal(invertedBody.title, 'Invalid Time Interval')

      // 2. Equal timestamps (startTime === endTime) -> 400 Bad Request
      const equalRes = await app.inject({
        method: 'POST',
        url: '/api/availability/check',
        payload: {
          startTime: '2026-11-20T12:00:00Z',
          endTime: '2026-11-20T12:00:00Z',
        },
      })
      assert.equal(equalRes.statusCode, 400)

      // 3. Valid interval -> 200 OK
      const validRes = await app.inject({
        method: 'POST',
        url: '/api/availability/check',
        payload: {
          startTime: '2026-11-20T12:00:00Z',
          endTime: '2026-11-20T14:00:00Z',
        },
      })
      assert.equal(validRes.statusCode, 200)
      const validBody = JSON.parse(validRes.payload)
      assert.equal(typeof validBody.hasConflict, 'boolean')
      assert.ok(Array.isArray(validBody.availableRooms))
    })

    test('6. Mass Assignment Protection in PUT /api/bookings/:id', async () => {
      const driver = await registerNewDriver('Водитель Mass Assignment')
      await app.prisma.user.update({ where: { id: driver.userId }, data: { walletBalance: 5000 } })

      const start = new Date(Date.now() + 48 * 3600 * 1000).toISOString()
      const end = new Date(Date.now() + 50 * 3600 * 1000).toISOString()

      const createRes = await app.inject({
        method: 'POST',
        url: '/api/bookings',
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        payload: {
          roomId: 'sp-bc-04',
          startTime: start,
          endTime: end,
          title: 'Исходное бронирование',
        },
      })
      assert.equal(createRes.statusCode, 201)
      const original = JSON.parse(createRes.payload)

      // Malicious payload attempting to update pinCode, qrToken, isOvertime, totalAmount, status
      const hackRes = await app.inject({
        method: 'PUT',
        url: `/api/bookings/${original.id}`,
        headers: { cookie: driver.cookie, 'x-csrf-token': driver.csrf },
        payload: {
          title: 'Законное новое имя',
          pinCode: '#0000',
          qrToken: 'hacked_qr_token_override',
          isOvertime: true,
          totalAmount: 1,
          paidAmount: 1,
          status: 'completed',
          extendedCount: 99,
        },
      })
      assert.equal(hackRes.statusCode, 200)
      const updatedBody = JSON.parse(hackRes.payload)
      assert.equal(updatedBody.title, 'Законное новое имя', 'Allowed field must update')

      // Check DB values directly
      const dbBooking = await app.prisma.booking.findUnique({ where: { id: original.id } })
      assert.equal(dbBooking.pinCode, original.pinCode, 'pinCode must remain unchanged')
      assert.equal(dbBooking.qrToken, original.qrToken, 'qrToken must remain unchanged')
      assert.equal(dbBooking.isOvertime, false, 'isOvertime must remain unchanged')
      assert.equal(dbBooking.totalAmount, original.totalAmount, 'totalAmount must remain unchanged')
      assert.equal(dbBooking.paidAmount, original.paidAmount, 'paidAmount must remain unchanged')
      assert.equal(dbBooking.status, 'confirmed', 'status must remain confirmed')
      assert.equal(dbBooking.extendedCount, 0, 'extendedCount must remain 0')
    })

    test('7. Server pagination in GET /api/rooms and GET /api/parking-spots', async () => {
      // Page 1, limit 5
      const page1Res = await app.inject({
        method: 'GET',
        url: '/api/rooms?page=1&limit=5',
      })
      assert.equal(page1Res.statusCode, 200)
      const page1 = JSON.parse(page1Res.payload)
      assert.equal(page1.page, 1)
      assert.equal(page1.limit, 5)
      assert.equal(page1.items.length, 5)
      assert.ok(page1.total >= 5)

      // Page 2, limit 5
      const page2Res = await app.inject({
        method: 'GET',
        url: '/api/rooms?page=2&limit=5',
      })
      assert.equal(page2Res.statusCode, 200)
      const page2 = JSON.parse(page2Res.payload)
      assert.equal(page2.page, 2)
      assert.equal(page2.limit, 5)
      assert.equal(page2.items.length, 5)
      assert.notEqual(page1.items[0].id, page2.items[0].id, 'Page 1 and Page 2 must return different items')

      // Invalid page (page=0) -> 400 Bad Request
      const invalidPageRes = await app.inject({
        method: 'GET',
        url: '/api/rooms?page=0',
      })
      assert.equal(invalidPageRes.statusCode, 400)

      // Invalid limit (limit=150) -> 400 Bad Request
      const invalidLimitRes = await app.inject({
        method: 'GET',
        url: '/api/rooms?limit=150',
      })
      assert.equal(invalidLimitRes.statusCode, 400)
    })

    test('8. POST /api/users/garage returns 201 Created', async () => {
      const driver = await registerNewDriver('Водитель Создание Авто 201')
      const addCarRes = await app.inject({
        method: 'POST',
        url: '/api/users/garage',
        headers: {
          cookie: driver.cookie,
          'x-csrf-token': driver.csrf,
        },
        payload: {
          plate: 'М 100 ММ 77',
          model: 'Lixiang L9',
          vehClass: 'suv',
          cityTag: 'МСК',
        },
      })
      assert.equal(addCarRes.statusCode, 201, 'Vehicle creation must return 201 Created')
      const car = JSON.parse(addCarRes.payload)
      assert.equal(car.plate, 'М 100 ММ 77')
      assert.equal(car.model, 'Lixiang L9')
    })
  })

  describe('Stage 10: Password Hashing (600,000 iters), Progressive Rehash & Anti-Bypass Lockout', () => {
    test('1. hashPassword generates 600,000 iterations format and verifyPassword verifies it', () => {
      const pwd = 'TestSuperPassword2026!'
      const hash = hashPassword(pwd)
      assert.ok(hash.startsWith('pbkdf2$600000$'), 'Hash must start with pbkdf2$600000$')
      assert.equal(verifyPassword(pwd, hash), true)
      assert.equal(verifyPassword('WrongPassword', hash), false)
      assert.equal(needsPasswordRehash(hash), false)
    })

    test('2. verifyPassword supports legacy 100,000 iterations and needsPasswordRehash detects it', () => {
      const pwd = 'LegacyPassword123'
      const legacyHash = hashPassword(pwd, undefined, LEGACY_PBKDF2_ITERATIONS)
      assert.ok(legacyHash.startsWith('pbkdf2$100000$'), 'Legacy hash must start with pbkdf2$100000$')
      assert.equal(verifyPassword(pwd, legacyHash), true)
      assert.equal(verifyPassword('WrongPassword', legacyHash), false)
      assert.equal(needsPasswordRehash(legacyHash), true, 'Legacy hash must require rehash')
    })

    test('3. Progressive rehash: User with legacy 100,000 iteration hash is upgraded to 600,000 upon login', async () => {
      const userLogin = `legacy_user_${Date.now()}`
      const password = 'CorrectPassword2026'
      const legacyHash = hashPassword(password, undefined, 100_000)

      // Directly create user with legacy 100,000 hash
      const user = await app.prisma.user.create({
        data: {
          login: userLogin,
          email: `${userLogin}@parkix.local`,
          passwordHash: legacyHash,
          name: 'Legacy User',
          role: 'user',
        },
      })

      assert.ok(user.passwordHash.startsWith('pbkdf2$100000$'))

      // Perform login
      const loginRes = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: {
          login: userLogin,
          password,
        },
      })
      assert.equal(loginRes.statusCode, 200)

      // Fetch user from DB and verify hash was upgraded
      const upgradedUser = await app.prisma.user.findUnique({
        where: { id: user.id },
      })
      assert.ok(upgradedUser.passwordHash.startsWith('pbkdf2$600000$'), 'Password hash must be upgraded to 600,000 iterations')
      assert.equal(verifyPassword(password, upgradedUser.passwordHash), true)
    })

    test('4. Anti-bypass lockout: rotating login identifier (login, email, phone, plate) cannot bypass account lockout', async () => {
      resetAllLoginAttempts()
      const userLogin = `lockout_target_${Date.now()}`
      const userEmail = `${userLogin}@parkix.test`
      const userPhone = '+79998887766'
      const userPlate = 'У 999 УУ 99'
      const correctPassword = 'RealPassword999'

      await app.prisma.user.create({
        data: {
          login: userLogin,
          email: userEmail,
          phone: userPhone,
          vehiclePlate: userPlate,
          passwordHash: hashPassword(correctPassword),
          role: 'user',
        },
      })

      // Fail 5 times with email
      for (let i = 0; i < 5; i++) {
        const failRes = await app.inject({
          method: 'POST',
          url: '/api/auth/login',
          payload: { login: userEmail, password: 'BadPassword' },
        })
        assert.equal(failRes.statusCode, 401)
      }

      // 6th attempt with email is locked with 429
      const lockedEmailRes = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { login: userEmail, password: 'BadPassword' },
      })
      assert.equal(lockedEmailRes.statusCode, 429, 'Email must be locked')

      // Now attempt with login -> MUST BE LOCKED with 429 because underlying user.id is locked
      const lockedLoginRes = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { login: userLogin, password: correctPassword },
      })
      assert.equal(lockedLoginRes.statusCode, 429, 'Login must be locked even with correct password due to account-level lockout')

      // Now attempt with phone -> MUST BE LOCKED with 429
      const lockedPhoneRes = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { login: userPhone, password: correctPassword },
      })
      assert.equal(lockedPhoneRes.statusCode, 429, 'Phone must be locked due to account-level lockout')

      // Now attempt with plate -> MUST BE LOCKED with 429
      const lockedPlateRes = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { login: userPlate, password: correctPassword },
      })
      assert.equal(lockedPlateRes.statusCode, 429, 'Plate must be locked due to account-level lockout')
    })

    test('5. Production fail-fast rejects known default placeholder secrets', async () => {
      for (const placeholder of KNOWN_PLACEHOLDER_SECRETS) {
        await assert.rejects(
          async () => {
            await buildApp({
              isProduction: true,
              cookieSecret: placeholder,
              csrfSecret: 'a-totally-valid-and-long-enough-custom-csrf-secret-32-chars',
            })
          },
          /CRITICAL: Default or placeholder COOKIE_SECRET cannot be used in production environment/
        )

        await assert.rejects(
          async () => {
            await buildApp({
              isProduction: true,
              cookieSecret: 'a-totally-valid-and-long-enough-custom-cookie-secret-32-chars',
              csrfSecret: placeholder,
            })
          },
          /CRITICAL: Default or placeholder CSRF_SECRET cannot be used in production environment/
        )
      }
    })
  })
})
