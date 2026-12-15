import { test, describe, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { buildApp } from '../src/app.js'
import { resetAllLoginAttempts } from '../src/services/auth.js'

describe('Comprehensive End-to-End User Scenarios Automated Test Suite', { concurrency: 1 }, () => {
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

  test('Full 9-Step User Journey: Register, Login, Garage, Topup, Book, Extend, Barrier, Blueprint & Cancel/Leave', async () => {
    resetAllLoginAttempts()

    // -------------------------------------------------------------
    // Step 1: Регистрация и Вход
    // -------------------------------------------------------------
    const timestamp = Date.now()
    const userEmail = `e2e_driver_${timestamp}@parkix.test`
    const userPassword = 'StrongPassword2026!'
    const userName = 'Иван Тестовый'
    const userPlate = 'Е 777 ЕЕ 777'

    const regRes = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        name: userName,
        email: userEmail,
        password: userPassword,
        vehiclePlate: userPlate,
      },
    })
    assert.equal(regRes.statusCode, 201, 'Registration must return 201 Created')
    const regBody = JSON.parse(regRes.payload)
    assert.equal(regBody.ok, true)
    assert.equal(regBody.user.email, userEmail)
    assert.equal(regBody.user.role, 'user', 'Role must be user')

    const sessionCookie = extractCookie(regRes, 'parkix_session')
    const csrfCookie = extractCookie(regRes, 'parkix_csrf')
    assert.ok(sessionCookie, 'Session cookie must be set on registration')
    assert.ok(csrfCookie, 'CSRF cookie must be set on registration')

    const authHeaders = {
      cookie: `parkix_session=${sessionCookie}; parkix_csrf=${csrfCookie}`,
      'x-csrf-token': csrfCookie,
    }

    // Verify login with correct credentials
    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: {
        login: userEmail,
        password: userPassword,
      },
    })
    assert.equal(loginRes.statusCode, 200, 'Login must succeed with 200 OK')
    const loginBody = JSON.parse(loginRes.payload)
    assert.equal(loginBody.user.id, regBody.user.id)

    // -------------------------------------------------------------
    // Step 2: Добавление автомобиля в гараж
    // -------------------------------------------------------------
    const addCarRes = await app.inject({
      method: 'POST',
      url: '/api/users/garage',
      headers: authHeaders,
      payload: {
        plate: 'Х 123 ХХ 777',
        model: 'Zeekr 001',
        vehClass: 'ev',
        cityTag: 'МСК',
      },
    })
    assert.equal(addCarRes.statusCode, 201, 'Car creation must return 201 Created')
    const createdCar = JSON.parse(addCarRes.payload)
    assert.equal(createdCar.plate, 'Х 123 ХХ 777')
    assert.equal(createdCar.model, 'Zeekr 001')
    assert.equal(createdCar.vehClass, 'ev')

    // -------------------------------------------------------------
    // Step 3: Пополнение демонстрационного баланса
    // -------------------------------------------------------------
    const profileBefore = await app.inject({
      method: 'GET',
      url: '/api/users/profile',
      headers: authHeaders,
    })
    assert.equal(profileBefore.statusCode, 200)
    const initialBalance = JSON.parse(profileBefore.payload).walletBalance

    const topupRes = await app.inject({
      method: 'POST',
      url: '/api/users/wallet/topup',
      headers: authHeaders,
      payload: {
        amount: 3000,
      },
    })
    assert.equal(topupRes.statusCode, 200, 'Topup must return 200 OK')
    const topupBody = JSON.parse(topupRes.payload)
    assert.equal(topupBody.walletBalance, initialBalance + 3000, 'Balance must increase by 3000')

    // -------------------------------------------------------------
    // Step 4: Создание бронирования
    // -------------------------------------------------------------
    const nowBase = Date.now()
    const startTime = new Date(nowBase + 50).toISOString()
    const endTime = new Date(nowBase + 2 * 3600 * 1000).toISOString() // 2 hours

    const bookRes = await app.inject({
      method: 'POST',
      url: '/api/bookings',
      headers: authHeaders,
      payload: {
        title: 'Тестовая поездка E2E',
        roomId: 'sp-oruzheiny--1-A-01', // Оружейный A-01, rate 290/hr -> 580 rubles
        startTime,
        endTime,
        vehiclePlate: createdCar.plate,
      },
    })
    assert.equal(bookRes.statusCode, 201, 'Booking must return 201 Created')
    const booking = JSON.parse(bookRes.payload)
    assert.ok(booking.id.startsWith('PKX-'), 'Booking ID must have PKX- prefix')
    assert.equal(booking.status, 'confirmed')
    assert.equal(booking.paidAmount, 580)
    assert.ok(booking.pinCode, 'PIN code must be generated')
    assert.ok(booking.qrToken, 'QR token must be generated')

    // Verify balance debited by 580
    const profileAfterBook = await app.inject({
      method: 'GET',
      url: '/api/users/profile',
      headers: authHeaders,
    })
    const balanceAfterBook = JSON.parse(profileAfterBook.payload).walletBalance
    assert.equal(balanceAfterBook, initialBalance + 3000 - 580)

    // -------------------------------------------------------------
    // Step 5: Продление на один час (+1ч)
    // -------------------------------------------------------------
    const extendRes = await app.inject({
      method: 'POST',
      url: `/api/bookings/${booking.id}/extend`,
      headers: authHeaders,
    })
    assert.equal(extendRes.statusCode, 200, 'Booking extension must return 200 OK')
    const extendedBooking = JSON.parse(extendRes.payload)
    assert.equal(extendedBooking.extendedCount, 1)
    assert.equal(extendedBooking.paidAmount, 870) // 580 + 290 = 870

    const expectedNewEnd = new Date(nowBase + 3 * 3600 * 1000).getTime()
    assert.equal(new Date(extendedBooking.endTime).getTime(), expectedNewEnd)

    // -------------------------------------------------------------
    // Step 6: Открытие демонстрационного шлагбаума
    // -------------------------------------------------------------
    const barrierRes = await app.inject({
      method: 'POST',
      url: `/api/bookings/${booking.id}/open-barrier`,
      headers: authHeaders,
    })
    assert.equal(barrierRes.statusCode, 200, 'Barrier open trigger must return 200 OK')
    const barrierBody = JSON.parse(barrierRes.payload)
    assert.equal(barrierBody.ok, true)
    assert.equal(barrierBody.barrierArm, 'open')
    assert.equal(barrierBody.durationSeconds, 20)
    assert.match(barrierBody.message, /Демонстрационный шлагбаум открыт на 20 секунд/i)

    // -------------------------------------------------------------
    // Step 7: Отображение актуального баланса и занятости мест
    // -------------------------------------------------------------
    await new Promise((r) => setTimeout(r, 100))
    const blueprintRes = await app.inject({
      method: 'GET',
      url: '/api/hubs/oruzheiny/blueprint?level=-1',
      headers: authHeaders,
    })
    assert.equal(blueprintRes.statusCode, 200)
    const blueprintBody = JSON.parse(blueprintRes.payload)
    assert.equal(blueprintBody.hubId, 'oruzheiny')
    assert.equal(blueprintBody.level, '-1')
    assert.equal(blueprintBody.slots.length, 20)

    // The booked slot A-01 (sp-oruzheiny--1-A-01) must have status user-booked for the owner
    const slotA01 = blueprintBody.slots.find((s: any) => s.id === 'sp-oruzheiny--1-A-01' || s.slotCode === 'A-01')
    assert.ok(slotA01, 'Slot A-01 must be present on blueprint')
    assert.equal(slotA01.status, 'user-booked', 'Slot status must be user-booked for authenticated owner')

    // -------------------------------------------------------------
    // Step 8: Отмена и возврат средств
    // -------------------------------------------------------------
    const cancelRes = await app.inject({
      method: 'DELETE',
      url: `/api/bookings/${booking.id}`,
      headers: authHeaders,
    })
    assert.equal(cancelRes.statusCode, 200, 'Pass cancellation must return 200 OK')
    const cancelBody = JSON.parse(cancelRes.payload)
    assert.equal(cancelBody.ok, true)
    assert.equal(cancelBody.refundAmount, 870, 'Full paidAmount must be refunded since booking is in future')

    const profileAfterCancel = await app.inject({
      method: 'GET',
      url: '/api/users/profile',
      headers: authHeaders,
    })
    const balanceAfterCancel = JSON.parse(profileAfterCancel.payload).walletBalance
    assert.equal(balanceAfterCancel, initialBalance + 3000, 'Balance must be fully restored upon cancellation')

    // -------------------------------------------------------------
    // Step 9: Завершение парковки (Leave)
    // -------------------------------------------------------------
    // Create an active booking to test leaving/vacating the spot
    const activeStart = new Date(Date.now() + 50).toISOString()
    const activeEnd = new Date(Date.now() + 2 * 3600 * 1000).toISOString()

    const book2Res = await app.inject({
      method: 'POST',
      url: '/api/bookings',
      headers: authHeaders,
      payload: {
        title: 'Бронь для выезда',
        roomId: 'sp-oruzheiny--1-A-02',
        startTime: activeStart,
        endTime: activeEnd,
      },
    })
    assert.equal(book2Res.statusCode, 201)
    const booking2 = JSON.parse(book2Res.payload)

    await new Promise((r) => setTimeout(r, 100))

    const leaveRes = await app.inject({
      method: 'POST',
      url: `/api/bookings/${booking2.id}/leave`,
      headers: authHeaders,
    })
    assert.equal(leaveRes.statusCode, 200, 'Leave booking must return 200 OK')
    const leaveBody = JSON.parse(leaveRes.payload)
    assert.equal(leaveBody.status, 'completed', 'Booking status must transition to completed upon leaving')
  })
})
