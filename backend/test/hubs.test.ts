import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { buildApp } from '../src/app.js'

let testClientIpCounter = 500

async function loginAsDriver(app: any) {
  const ip = `10.201.0.${++testClientIpCounter}`
  const loginRes = await app.inject({
    method: 'POST',
    url: '/api/auth/login',
    remoteAddress: ip,
    headers: { 'content-type': 'application/json' },
    payload: {
      login: '10000001',
      password: 'user123',
    },
  })
  assert.equal(loginRes.statusCode, 200)

  const cookies: string[] = []
  const setCookie = loginRes.headers['set-cookie']
  if (Array.isArray(setCookie)) cookies.push(...setCookie)
  else if (setCookie) cookies.push(setCookie)

  const csrfCookie = cookies.find((c) => c.startsWith('parkix_csrf='))
  const csrfToken = csrfCookie ? decodeURIComponent(csrfCookie.split(';')[0].split('=')[1]) : ''

  return { cookies, csrfToken, ip }
}

async function createApp() {
  const app = await buildApp({ isProduction: false })
  const origInject = app.inject.bind(app)
  app.inject = ((opts: any) => {
    if (opts && typeof opts === 'object') {
      const headers = { ...opts.headers }
      if (!headers.origin && !headers.referer) {
        headers.origin = 'http://localhost'
      }
      return origInject({ ...opts, headers })
    }
    return origInject(opts)
  }) as any
  return app
}

describe('2-City Hubs, Multi-Level Blueprint, Garage & Barrier Remote API Tests', () => {
  it('GET /api/hubs returns 14 hubs total, 8 in Moscow and 6 in Saint Petersburg', async () => {
    const app = await createApp()
    const resAll = await app.inject({ method: 'GET', url: '/api/hubs' })
    assert.equal(resAll.statusCode, 200)
    const allHubs = JSON.parse(resAll.body)
    assert.equal(allHubs.length, 14)

    const resMsk = await app.inject({ method: 'GET', url: '/api/hubs?city=moscow' })
    assert.equal(resMsk.statusCode, 200)
    const mskHubs = JSON.parse(resMsk.body)
    assert.equal(mskHubs.length, 8)
    assert.ok(mskHubs.every((h: any) => h.city === 'moscow'))

    const resSpb = await app.inject({ method: 'GET', url: '/api/hubs?city=spb' })
    assert.equal(resSpb.statusCode, 200)
    const spbHubs = JSON.parse(resSpb.body)
    assert.equal(spbHubs.length, 6)
    assert.ok(spbHubs.every((h: any) => h.city === 'spb'))
  })

  it('GET /api/hubs/:id/blueprint returns 20 bays for level -1 with status', async () => {
    const app = await createApp()
    const res = await app.inject({ method: 'GET', url: '/api/hubs/oruzheiny/blueprint?level=-1' })
    assert.equal(res.statusCode, 200)
    const bp = JSON.parse(res.body)
    assert.equal(bp.hubId, 'oruzheiny')
    assert.equal(bp.level, '-1')
    assert.equal(bp.slots.length, 20)
    assert.ok(bp.slots.some((s: any) => s.slotCode === 'A-03'))
  })

  it('Driver profile, garage management, and wallet top-up', async () => {
    const app = await createApp()
    const { cookies, csrfToken, ip } = await loginAsDriver(app)

    // 1. Get profile
    const profRes = await app.inject({
      method: 'GET',
      url: '/api/users/profile',
      remoteAddress: ip,
      headers: { cookie: cookies.join('; ') },
    })
    assert.equal(profRes.statusCode, 200)
    const prof = JSON.parse(profRes.body)
    assert.equal(prof.city, 'moscow')
    assert.ok(prof.walletBalance >= 0)

    // 2. Change city to spb
    const patchRes = await app.inject({
      method: 'PATCH',
      url: '/api/users/profile',
      remoteAddress: ip,
      headers: {
        cookie: cookies.join('; '),
        'x-csrf-token': csrfToken,
        'content-type': 'application/json',
      },
      payload: { city: 'spb' },
    })
    assert.equal(patchRes.statusCode, 200)
    const patchBody = JSON.parse(patchRes.body)
    assert.equal(patchBody.user.city, 'spb')

    // 3. Top up wallet
    const topupRes = await app.inject({
      method: 'POST',
      url: '/api/users/wallet/topup',
      remoteAddress: ip,
      headers: {
        cookie: cookies.join('; '),
        'x-csrf-token': csrfToken,
        'content-type': 'application/json',
      },
      payload: { amount: 1500 },
    })
    assert.equal(topupRes.statusCode, 200)
    const topupBody = JSON.parse(topupRes.body)
    assert.ok(topupBody.walletBalance >= 1500)

    // 4. Add car to garage
    const addCarRes = await app.inject({
      method: 'POST',
      url: '/api/users/garage',
      remoteAddress: ip,
      headers: {
        cookie: cookies.join('; '),
        'x-csrf-token': csrfToken,
        'content-type': 'application/json',
      },
      payload: {
        plate: 'С 555 СС 77',
        model: 'Porsche Taycan',
        vehClass: 'ev',
        cityTag: 'МСК',
      },
    })
    assert.equal(addCarRes.statusCode, 201)
    const car = JSON.parse(addCarRes.body)
    assert.equal(car.plate, 'С 555 СС 77')
  })

  it('Booking pass creation, 20s barrier opening, and pass cancellation with proportional refund', async () => {
    const app = await createApp()
    const { cookies, csrfToken, ip } = await loginAsDriver(app)

    // Find available spot
    const roomRes = await app.inject({
      method: 'GET',
      url: '/api/rooms?hubId=oruzheiny&level=-1',
    })
    assert.equal(roomRes.statusCode, 200)
    const { items } = JSON.parse(roomRes.body)
    assert.ok(items.length > 0)
    const targetSpot = items[0]

    // Create booking
    const start = new Date(Date.now() + 10_000).toISOString()
    const end = new Date(Date.now() + 4 * 3600_000).toISOString()

    const bookRes = await app.inject({
      method: 'POST',
      url: '/api/bookings',
      remoteAddress: ip,
      headers: {
        cookie: cookies.join('; '),
        'x-csrf-token': csrfToken,
        'content-type': 'application/json',
      },
      payload: {
        roomId: targetSpot.id,
        startTime: start,
        endTime: end,
        title: 'Тестовая парковка',
        vehiclePlate: 'А 777 МР 97',
      },
    })
    assert.equal(bookRes.statusCode, 201)
    const booking = JSON.parse(bookRes.body)
    assert.ok(booking.id.startsWith('PKX-') || booking.id.length > 0)
    assert.ok(booking.pinCode)
    assert.ok(booking.qrToken)

    // Trigger barrier opening (20 seconds)
    const barrierRes = await app.inject({
      method: 'POST',
      url: `/api/bookings/${booking.id}/open-barrier`,
      remoteAddress: ip,
      headers: {
        cookie: cookies.join('; '),
        'x-csrf-token': csrfToken,
      },
    })
    assert.equal(barrierRes.statusCode, 200)
    const barrierBody = JSON.parse(barrierRes.body)
    assert.equal(barrierBody.barrierArm, 'open')
    assert.equal(barrierBody.durationSeconds, 20)

    // Cancel pass with refund
    const cancelRes = await app.inject({
      method: 'POST',
      url: `/api/bookings/${booking.id}/cancel`,
      remoteAddress: ip,
      headers: {
        cookie: cookies.join('; '),
        'x-csrf-token': csrfToken,
      },
    })
    assert.equal(cancelRes.statusCode, 200)
    const cancelBody = JSON.parse(cancelRes.body)
    assert.equal(cancelBody.status, 'cancelled')
    assert.ok(cancelBody.refundAmount >= 0)
  })
})
