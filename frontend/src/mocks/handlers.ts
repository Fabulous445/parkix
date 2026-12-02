import { http, HttpResponse } from 'msw'
import { mockRooms, mockBookings } from './data'
import type { BookingDto } from '@/api/bookingsApi'

let inMemoryRooms = [...mockRooms]
let inMemoryBookings: BookingDto[] = [...mockBookings]

export const handlers = [
  // Health
  http.get('/api/health', () => {
    return HttpResponse.json({ ok: true, timestamp: new Date().toISOString(), database: 'mock' })
  }),

  // Users
  http.get('/api/users', () => {
    return HttpResponse.json([
      { id: 'u-1', email: 'alexey@parkix.ru', name: 'Алексей Морозов' },
      { id: 'u-2', email: 'ivan@parkix.ru', name: 'Иван Смирнов' },
      { id: 'u-3', email: 'elena@parkix.ru', name: 'Елена Васильева' },
    ])
  }),

  // Rooms
  http.get('/api/rooms', ({ request }) => {
    const url = new URL(request.url)
    const page = Number(url.searchParams.get('page') ?? '1')
    const search = url.searchParams.get('search')?.toLowerCase()
    const status = url.searchParams.get('status')
    const minCap = Number(url.searchParams.get('minCapacity') ?? '0')

    let filtered = [...inMemoryRooms]
    if (status) filtered = filtered.filter((r) => r.status === status)
    if (minCap > 0) filtered = filtered.filter((r) => r.capacity >= minCap)
    if (search) {
      filtered = filtered.filter(
        (r) => r.name.toLowerCase().includes(search) || r.code.toLowerCase().includes(search)
      )
    }

    return HttpResponse.json({
      items: filtered,
      page,
      total: filtered.length,
    })
  }),

  http.get('/api/rooms/:id', ({ params }) => {
    const room = inMemoryRooms.find((r) => r.id === params.id)
    if (!room) {
      return HttpResponse.json({ title: 'Room Not Found', status: 404 }, { status: 404 })
    }
    return HttpResponse.json(room)
  }),

  // Bookings
  http.get('/api/bookings', ({ request }) => {
    const url = new URL(request.url)
    const roomId = url.searchParams.get('roomId')
    const status = url.searchParams.get('status')
    const userId = url.searchParams.get('userId')

    let list = inMemoryBookings.map((b) => {
      const r = inMemoryRooms.find((rm) => rm.id === b.roomId)
      return {
        ...b,
        roomCode: b.roomCode || r?.code,
        roomName: b.roomName || r?.name,
      }
    })
    if (roomId) list = list.filter((b) => b.roomId === roomId)
    if (status) list = list.filter((b) => b.status === status)
    if (userId) list = list.filter((b) => b.userId === userId)

    return HttpResponse.json(list)
  }),

  http.post('/api/bookings', async ({ request }) => {
    const body = (await request.json()) as any
    const start = new Date(body.startTime)
    const end = new Date(body.endTime)

    if (isNaN(start.getTime()) || isNaN(end.getTime()) || start >= end) {
      return HttpResponse.json(
        {
          type: 'about:blank',
          title: 'Invalid Time Interval',
          status: 400,
          detail: 'Start time must be strictly before end time.',
        },
        { status: 400 }
      )
    }

    const room = inMemoryRooms.find((r) => r.id === body.roomId)
    if (!room) {
      return HttpResponse.json(
        {
          type: 'about:blank',
          title: 'Room Not Found',
          status: 400,
          detail: `Room with ID ${body.roomId} does not exist.`,
        },
        { status: 400 }
      )
    }

    // Interval collision detection: (start < existing.end) AND (end > existing.start)
    const conflicts = inMemoryBookings.filter((b) => {
      if (b.roomId !== body.roomId || b.status === 'cancelled') return false
      const bStart = new Date(b.startTime)
      const bEnd = new Date(b.endTime)
      return bStart < end && bEnd > start
    })

    if (conflicts.length > 0) {
      const first = conflicts[0]
      return HttpResponse.json(
        {
          type: 'https://example.com/problems/booking-conflict',
          title: 'Booking Conflict',
          status: 409,
          detail: `Паркоместо '${room.name}' (#${room.code}) уже забронировано на интервал ${first.startTime} - ${first.endTime} (стоянка: "${first.title}").`,
        },
        { status: 409 }
      )
    }

    const newBooking: BookingDto = {
      id: `b-${Date.now()}`,
      title: body.title,
      type: body.type || 'meeting',
      roomId: body.roomId,
      roomCode: room.code,
      roomName: room.name,
      userId: body.userId || (request.headers.get('x-user-id') ?? undefined),
      organizerName: body.organizerName || 'Пользователь',
      organizerEmail: body.organizerEmail || 'user@example.com',
      startTime: start.toISOString(),
      endTime: end.toISOString(),
      status: body.status || 'confirmed',
    }
    inMemoryBookings.push(newBooking)
    return HttpResponse.json(newBooking, { status: 201 })
  }),

  http.put('/api/bookings/:id', async ({ params, request }) => {
    const existing = inMemoryBookings.find((b) => b.id === params.id)
    if (!existing) {
      return HttpResponse.json(
        {
          type: 'about:blank',
          title: 'Booking Not Found',
          status: 404,
          detail: `Бронирование с ID ${params.id} не найдено.`,
        },
        { status: 404 }
      )
    }

    const isPast = new Date(existing.endTime).getTime() < Date.now()
    if (isPast) {
      return HttpResponse.json(
        {
          type: 'https://example.com/problems/forbidden',
          title: 'Forbidden',
          status: 403,
          detail: 'Редактирование завершённых бронирований отключено для пользователей.',
        },
        { status: 403 }
      )
    }

    const body = (await request.json()) as any
    const start = body.startTime ? new Date(body.startTime) : new Date(existing.startTime)
    const end = body.endTime ? new Date(body.endTime) : new Date(existing.endTime)

    if (isNaN(start.getTime()) || isNaN(end.getTime()) || start >= end) {
      return HttpResponse.json(
        {
          type: 'about:blank',
          title: 'Invalid Interval',
          status: 400,
          detail: 'Время начала должно быть строго раньше времени окончания.',
        },
        { status: 400 }
      )
    }

    const roomId = body.roomId || existing.roomId
    const conflicts = inMemoryBookings.filter((b) => {
      if (b.id === params.id || b.status === 'cancelled') return false
      if (b.roomId !== roomId) return false
      const bStart = new Date(b.startTime)
      const bEnd = new Date(b.endTime)
      return bStart < end && bEnd > start
    })

    if (conflicts.length > 0) {
      return HttpResponse.json(
        {
          type: 'https://example.com/problems/booking-conflict',
          title: 'Booking Conflict',
          status: 409,
          detail: 'Редактируемый интервал пересекается с другим существующим бронированием.',
        },
        { status: 409 }
      )
    }

    const updated: BookingDto = {
      ...existing,
      ...body,
      startTime: start.toISOString(),
      endTime: end.toISOString(),
    }
    inMemoryBookings = inMemoryBookings.map((b) => (b.id === params.id ? updated : b))
    return HttpResponse.json(updated)
  }),

  http.delete('/api/bookings/:id', ({ params }) => {
    const existing = inMemoryBookings.find((b) => b.id === params.id)
    const isPast = existing ? new Date(existing.endTime).getTime() < Date.now() : false

    if (existing && isPast) {
      return HttpResponse.json(
        {
          type: 'https://example.com/problems/forbidden',
          title: 'Forbidden',
          status: 403,
          detail: 'Удаление завершённых бронирований отключено для пользователей.',
        },
        { status: 403 }
      )
    }

    inMemoryBookings = inMemoryBookings.filter((b) => b.id !== params.id)
    return HttpResponse.json({ ok: true })
  }),

  http.post('/api/bookings/:id/extend', ({ params }) => {
    const existing = inMemoryBookings.find((b) => b.id === params.id)
    if (!existing) {
      return HttpResponse.json(
        { type: 'about:blank', title: 'Not Found', status: 404, detail: 'Booking not found' },
        { status: 404 }
      )
    }
    const currentEnd = new Date(existing.endTime).getTime()
    const newEnd = new Date(currentEnd + 3600_000).toISOString()
    const updated: BookingDto = {
      ...existing,
      endTime: newEnd,
      extendedCount: (existing.extendedCount || 0) + 1,
      totalAmount: (existing.totalAmount || 200) + 200,
    }
    inMemoryBookings = inMemoryBookings.map((b) => (b.id === params.id ? updated : b))
    return HttpResponse.json(updated)
  }),

  http.post('/api/bookings/:id/leave', ({ params }) => {
    const existing = inMemoryBookings.find((b) => b.id === params.id)
    if (!existing) {
      return HttpResponse.json(
        { type: 'about:blank', title: 'Not Found', status: 404, detail: 'Booking not found' },
        { status: 404 }
      )
    }
    const updated: BookingDto = {
      ...existing,
      status: 'cancelled',
      endTime: new Date().toISOString(),
    }
    inMemoryBookings = inMemoryBookings.map((b) => (b.id === params.id ? updated : b))
    return HttpResponse.json(updated)
  }),

  http.post('/api/availability/check', async ({ request }) => {
    const body = (await request.json()) as any
    const start = new Date(body.startTime)
    const end = new Date(body.endTime)

    const conflicts = inMemoryBookings.filter((b) => {
      if (b.status === 'cancelled') return false
      if (body.roomId && b.roomId !== body.roomId) return false
      const bStart = new Date(b.startTime)
      const bEnd = new Date(b.endTime)
      return bStart < end && bEnd > start
    })

    const conflictRoomIds = new Set(conflicts.map((c) => c.roomId))
    const available = inMemoryRooms.filter((r) => !conflictRoomIds.has(r.id))

    return HttpResponse.json({
      availableRooms: available,
      hasConflict: conflicts.length > 0,
      conflicts: conflicts.map((c) => ({
        roomId: c.roomId,
        bookingId: c.id,
        title: c.title,
        startTime: c.startTime,
        endTime: c.endTime,
      })),
    })
  }),
]
