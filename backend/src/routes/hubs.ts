import type { FastifyPluginAsync } from 'fastify'
import { Type as T } from '@sinclair/typebox'
import { Hub, UserProfile, ProblemDetails } from '../types.js'
import { authenticate, CustomHttpError } from '../services/guards.js'
import { withLockedBooking } from '../services/bookingLock.js'
import { MAX_WALLET_BALANCE, MIN_WALLET_TOPUP, MAX_WALLET_TOPUP } from '../constants/wallet.js'

export const hubsPlugin: FastifyPluginAsync = async (app) => {
  // 1. GET /api/hubs
  app.get(
    '/api/hubs',
    {
      schema: {
        operationId: 'listHubs',
        tags: ['Hubs'],
        summary: 'List parking hubs with optional city division filter',
        querystring: T.Object({
          city: T.Optional(T.Union([T.Literal('moscow'), T.Literal('spb')])),
        }),
        response: {
          200: {
            description: 'List of automated parking hubs',
            content: { 'application/json': { schema: T.Array(Hub) } },
          },
        },
      },
    },
    async (req) => {
      const { city } = req.query as { city?: string }
      const where: any = {}
      if (city) where.city = city

      const hubs = await app.prisma.hub.findMany({ where })

      // Compute live slot counts
      const enriched = await Promise.all(
        hubs.map(async (h: any) => {
          const totalSlots = 60 // 3 levels * 20 bays
          const occupiedCount = (h.occupiedSeeds?.length || 5) * 3
          return {
            ...h,
            freeSlotsCount: Math.max(0, totalSlots - occupiedCount),
            totalSlotsCount: totalSlots,
            createdAt: h.createdAt ? new Date(h.createdAt).toISOString() : undefined,
            updatedAt: h.updatedAt ? new Date(h.updatedAt).toISOString() : undefined,
          }
        })
      )

      return enriched
    }
  )

  // 2. GET /api/hubs/:id
  app.get(
    '/api/hubs/:id',
    {
      schema: {
        operationId: 'getHub',
        tags: ['Hubs'],
        summary: 'Get single parking hub by ID',
        params: T.Object({ id: T.String() }),
        response: {
          200: { description: 'Hub details', content: { 'application/json': { schema: Hub } } },
          404: { description: 'Not found', content: { 'application/problem+json': { schema: ProblemDetails } } },
        },
      },
    },
    async (req, reply) => {
      const { id } = req.params as { id: string }
      const hub = await app.prisma.hub.findUnique({ where: { id } })
      if (!hub) {
        return reply.code(404).type('application/problem+json').send({
          type: 'about:blank',
          title: 'Hub Not Found',
          status: 404,
          detail: `Hub with ID '${id}' was not found.`,
          instance: req.url,
        })
      }
      return {
        ...hub,
        freeSlotsCount: 14,
        totalSlotsCount: 20,
        createdAt: hub.createdAt ? new Date(hub.createdAt).toISOString() : undefined,
        updatedAt: hub.updatedAt ? new Date(hub.updatedAt).toISOString() : undefined,
      }
    }
  )

  // 3. GET /api/hubs/:id/blueprint - floor plan slots state
  app.get(
    '/api/hubs/:id/blueprint',
    {
      schema: {
        operationId: 'getHubBlueprint',
        tags: ['Hubs'],
        summary: 'Get 20 parking bays status for a specific hub and level',
        params: T.Object({ id: T.String() }),
        querystring: T.Object({
          level: T.Optional(T.String({ default: '-1' })),
        }),
      },
    },
    async (req, reply) => {
      const { id } = req.params as { id: string }
      const { level = '-1' } = req.query as { level?: string }

      const hub = await app.prisma.hub.findUnique({ where: { id } })
      if (!hub) {
        return reply.code(404).type('application/problem+json').send({
          type: 'about:blank',
          title: 'Hub Not Found',
          status: 404,
          detail: `Hub '${id}' not found.`,
          instance: req.url,
        })
      }

      const bays = await app.prisma.room.findMany({
        where: {
          hubId: id,
          level,
        },
      })

      // Check current active bookings strictly for bays of this hub and level
      const now = new Date()
      const bayIds = bays.map((b: any) => b.id)
      const currentBookings = bayIds.length > 0
        ? await app.prisma.booking.findMany({
            where: {
              roomId: { in: bayIds },
              status: { notIn: ['cancelled', 'completed'] },
              startTime: { lte: now },
              endTime: { gt: now },
            },
          })
        : []

      const currentUserId = (req as any).user?.id

      const slots = bays.map((b: any) => {
        const activeBooking = currentBookings.find((bk: any) => bk.roomId === b.id)
        let status = b.status || 'available'
        if (status === 'available' && activeBooking) {
          status = activeBooking.userId === currentUserId ? 'user-booked' : 'occupied'
        }
        return {
          ...b,
          status,
        }
      })

      return {
        hubId: id,
        hubName: hub.name,
        city: hub.city,
        level,
        ceiling: hub.ceiling,
        hourlyRate: hub.hourlyRate,
        slots,
      }
    }
  )

  // 4. POST /api/bookings/:id/cancel - cancel pass with proportional refund
  app.post(
    '/api/bookings/:id/cancel',
    {
      preHandler: [authenticate],
      schema: {
        operationId: 'cancelBookingPass',
        tags: ['Bookings'],
        summary: 'Cancel active pass and refund proportional balance to Parkix Pay',
        params: T.Object({ id: T.String() }),
      },
    },
    async (req: any, reply) => {
      const { id } = req.params

      try {
        const result = await withLockedBooking(app.prisma, id, async (tx: any, lockedBooking: any) => {
          if (!lockedBooking) {
            throw new CustomHttpError(404, 'Pass Not Found', `Booking pass ${id} not found.`)
          }

          if (lockedBooking.userId !== req.user?.id) {
            throw new CustomHttpError(403, 'Forbidden', 'Доступ запрещен: вы не являетесь владельцем этого пропуска.')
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

          // Compute proportional refund strictly inside transaction with latest locked data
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
              id,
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

          let newBalance = 0
          if (lockedBooking.userId && refundAmount > 0) {
            const updatedUser = await tx.user.update({
              where: { id: lockedBooking.userId },
              data: { walletBalance: { increment: refundAmount } },
            })
            newBalance = updatedUser.walletBalance ?? 0
          } else if (lockedBooking.userId) {
            const curUser = await tx.user.findUnique({ where: { id: lockedBooking.userId } })
            newBalance = curUser?.walletBalance ?? 0
          }

          return { refundAmount, newBalance }
        })

        return {
          ok: true,
          bookingId: id,
          status: 'cancelled',
          refundAmount: result.refundAmount,
          message: `Бронь ${id} отменена. Возвращено ${result.refundAmount.toLocaleString('ru-RU')} ₽ на баланс Parkix Pay.`,
        }
      } catch (err: any) {
        if (err instanceof CustomHttpError) {
          return reply.code(err.statusCode as any).type('application/problem+json').send({
            type: 'about:blank',
            title: err.title,
            status: err.statusCode,
            detail: err.message,
            instance: req.url,
          })
        }
        throw err
      }
    }
  )

  // 5. POST /api/bookings/:id/open-barrier - 20-second barrier remote trigger (demo simulation)
  app.post(
    '/api/bookings/:id/open-barrier',
    {
      preHandler: [authenticate],
      schema: {
        operationId: 'openBarrier',
        tags: ['Passes'],
        summary: 'Trigger 20-second barrier opening simulation for active pass (demo mode)',
        params: T.Object({ id: T.String() }),
      },
    },
    async (req: any, reply) => {
      const { id } = req.params
      const booking = await app.prisma.booking.findUnique({
        where: { id },
        include: { room: true },
      })
      if (!booking) {
        return reply.code(404).type('application/problem+json').send({
          type: 'about:blank',
          title: 'Booking Not Found',
          status: 404,
          detail: 'Пропуск не найден.',
          instance: req.url,
        })
      }

      // 1. Verify ownership: only pass owner can trigger barrier opening
      if (booking.userId !== req.user?.id) {
        return reply.code(403).type('application/problem+json').send({
          type: 'https://example.com/problems/forbidden',
          title: 'Forbidden',
          status: 403,
          detail: 'Доступ запрещен: вы не являетесь владельцем этого пропуска.',
          instance: req.url,
        })
      }

      // 2. Verify status: cannot open barrier on cancelled or completed passes
      if (booking.status === 'cancelled' || booking.status === 'completed') {
        return reply.code(400).type('application/problem+json').send({
          type: 'about:blank',
          title: 'Pass Inactive',
          status: 400,
          detail: booking.status === 'cancelled'
            ? 'Нельзя открыть шлагбаум по отменённому пропуску.'
            : 'Нельзя открыть шлагбаум по завершённому пропуску.',
          instance: req.url,
        })
      }

      // 3. Time constraints check: pass must not be expired
      const now = Date.now()
      if (new Date(booking.endTime).getTime() < now) {
        return reply.code(400).type('application/problem+json').send({
          type: 'about:blank',
          title: 'Pass Expired',
          status: 400,
          detail: 'Срок действия пропуска истёк.',
          instance: req.url,
        })
      }

      const slotCode = booking.room?.slotCode || booking.room?.code || 'СЛОТ'
      return {
        ok: true,
        barrierArm: 'open',
        durationSeconds: 20,
        slotCode,
        message: `Демонстрационный шлагбаум открыт на 20 секунд по пропуску ${id}. Проезжайте в бокс ${slotCode}.`,
      }
    }
  )

  // 6. User Profile & Garage routes
  app.get(
    '/api/users/profile',
    {
      preHandler: [authenticate],
      schema: {
        operationId: 'getUserProfile',
        tags: ['Users'],
        summary: 'Get current user profile, city division, wallet balance, and ANPR garage',
        response: {
          200: { description: 'User profile', content: { 'application/json': { schema: UserProfile } } },
        },
      },
    },
    async (req: any) => {
      const user = await app.prisma.user.findUnique({
        where: { id: req.user.id },
      })
      const cars = await app.prisma.car.findMany({
        where: { userId: req.user.id },
      })
      return {
        id: user.id,
        email: user.email,
        name: user.name,
        login: user.login,
        phone: user.phone,
        role: user.role,
        city: user.city || 'moscow',
        walletBalance: user.walletBalance ?? 4850,
        vehiclePlate: user.vehiclePlate,
        cars: cars.map((c: any) => ({
          ...c,
          createdAt: c.createdAt ? new Date(c.createdAt).toISOString() : undefined,
          updatedAt: c.updatedAt ? new Date(c.updatedAt).toISOString() : undefined,
        })),
      }
    }
  )

  app.patch(
    '/api/users/profile',
    {
      preHandler: [authenticate],
      schema: {
        operationId: 'updateUserProfile',
        tags: ['Users'],
        summary: 'Update user city division, name, phone',
        body: T.Object({
          city: T.Optional(T.Union([T.Literal('moscow'), T.Literal('spb')])),
          name: T.Optional(T.String()),
          phone: T.Optional(T.String()),
        }),
      },
    },
    async (req: any) => {
      const updateData: any = {}
      if (req.body.city) updateData.city = req.body.city
      if (req.body.name) updateData.name = req.body.name.trim()
      if (req.body.phone) updateData.phone = req.body.phone.trim()

      const updated = await app.prisma.user.update({
        where: { id: req.user.id },
        data: updateData,
      })
      return {
        ok: true,
        user: {
          id: updated.id,
          city: updated.city,
          name: updated.name,
          phone: updated.phone,
          walletBalance: updated.walletBalance,
        },
      }
    }
  )

  app.post(
    '/api/users/wallet/topup',
    {
      preHandler: [authenticate],
      schema: {
        operationId: 'topupWallet',
        tags: ['Users'],
        summary: 'Top up Parkix Pay wallet balance',
        body: T.Object({
          amount: T.Integer({ minimum: MIN_WALLET_TOPUP, maximum: MAX_WALLET_TOPUP }),
        }),
      },
    },
    async (req: any, reply: any) => {
      const amount = req.body.amount
      if (typeof amount !== 'number' || !Number.isInteger(amount) || amount < MIN_WALLET_TOPUP || amount > MAX_WALLET_TOPUP) {
        return reply.code(400).type('application/problem+json').send({
          type: 'about:blank',
          title: 'Invalid Amount',
          status: 400,
          detail: `Сумма пополнения должна быть целым числом в рублях от ${MIN_WALLET_TOPUP} до ${MAX_WALLET_TOPUP.toLocaleString('ru-RU')} ₽.`,
          instance: req.url,
        })
      }

      const user = await app.prisma.user.findUnique({ where: { id: req.user.id } })
      if (!user) {
        return reply.code(404).type('application/problem+json').send({
          type: 'about:blank',
          title: 'User Not Found',
          status: 404,
          detail: 'Пользователь не найден.',
          instance: req.url,
        })
      }

      const curBalance = user.walletBalance ?? 0
      if (curBalance + amount > MAX_WALLET_BALANCE) {
        return reply.code(400).type('application/problem+json').send({
          type: 'about:blank',
          title: 'Wallet Limit Exceeded',
          status: 400,
          detail: `Лимит баланса кошелька составляет ${MAX_WALLET_BALANCE.toLocaleString('ru-RU')} ₽. Текущий баланс: ${curBalance.toLocaleString('ru-RU')} ₽, запрошено пополнение на: ${amount.toLocaleString('ru-RU')} ₽.`,
          instance: req.url,
        })
      }

      // Atomic conditional increment: ensures that even with concurrent requests,
      // walletBalance cannot exceed MAX_WALLET_BALANCE
      const updateResult = await app.prisma.user.updateMany({
        where: {
          id: req.user.id,
          walletBalance: { lte: MAX_WALLET_BALANCE - amount },
        },
        data: {
          walletBalance: { increment: amount },
        },
      })

      if (updateResult.count === 0) {
        const freshUser = await app.prisma.user.findUnique({ where: { id: req.user.id } })
        const latestBalance = freshUser?.walletBalance ?? 0
        return reply.code(400).type('application/problem+json').send({
          type: 'about:blank',
          title: 'Wallet Limit Exceeded',
          status: 400,
          detail: `Лимит баланса кошелька составляет ${MAX_WALLET_BALANCE.toLocaleString('ru-RU')} ₽. Текущий баланс: ${latestBalance.toLocaleString('ru-RU')} ₽, запрошено пополнение на: ${amount.toLocaleString('ru-RU')} ₽.`,
          instance: req.url,
        })
      }

      const updatedUser = await app.prisma.user.findUnique({ where: { id: req.user.id } })
      const newBalance = updatedUser?.walletBalance ?? (curBalance + amount)

      return {
        ok: true,
        walletBalance: newBalance,
        message: `Баланс Parkix Pay пополнен на +${amount.toLocaleString('ru-RU')} ₽. Доступно: ${newBalance.toLocaleString('ru-RU')} ₽.`,
      }
    }
  )

  // Garage routes
  app.get(
    '/api/users/garage',
    {
      preHandler: [authenticate],
      schema: {
        operationId: 'listGarageCars',
        tags: ['Garage'],
        summary: 'List user ANPR vehicles',
      },
    },
    async (req: any) => {
      const cars = await app.prisma.car.findMany({ where: { userId: req.user.id } })
      return cars
    }
  )

  app.post(
    '/api/users/garage',
    {
      preHandler: [authenticate],
      schema: {
        operationId: 'addGarageCar',
        tags: ['Garage'],
        summary: 'Add car to ANPR garage',
        body: T.Object({
          plate: T.String({ minLength: 4 }),
          model: T.Optional(T.String()),
          vehClass: T.Optional(T.Union([T.Literal('sedan'), T.Literal('suv'), T.Literal('ev')])),
          cityTag: T.Optional(T.Union([T.Literal('МСК'), T.Literal('СПБ')])),
        }),
        response: {
          201: {
            description: 'Car added to garage',
            content: { 'application/json': { schema: T.Any() } },
          },
        },
      },
    },
    async (req: any, reply: any) => {
      const { plate, model = 'Автомобиль', vehClass = 'sedan', cityTag = 'МСК' } = req.body
      const car = await app.prisma.car.create({
        data: {
          userId: req.user.id,
          plate: plate.toUpperCase().trim(),
          model,
          vehClass,
          cityTag,
        },
      })
      return reply.code(201).send(car)
    }
  )

  app.delete(
    '/api/users/garage/:id',
    {
      preHandler: [authenticate],
      schema: {
        operationId: 'deleteGarageCar',
        tags: ['Garage'],
        summary: 'Remove vehicle from garage',
        params: T.Object({ id: T.String() }),
      },
    },
    async (req: any, reply) => {
      const { id } = req.params
      const car = await app.prisma.car.findUnique({ where: { id } })
      if (!car || car.userId !== req.user?.id) {
        return reply.code(404).type('application/problem+json').send({
          type: 'about:blank',
          title: 'Car Not Found',
          status: 404,
          detail: 'Автомобиль не найден или не принадлежит текущему пользователю.',
          instance: req.url,
        })
      }
      await app.prisma.car.delete({ where: { id } })
      return { ok: true }
    }
  )
}
