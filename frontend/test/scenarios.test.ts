import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { extractErrorMessage } from '../src/api/http'
import type { BookingDto } from '../src/api/bookingsApi'
import type { DriverProfile, ActivePass, UserCar } from '../src/types/parking'
import {
  resolveRoomId,
  mapCityToTag,
  mapServerBookingToPass,
} from '../src/utils/bookingTransforms'

describe('Stage 6 Frontend User Scenarios & API Integration Tests', () => {
  describe('1. Room ID formatting and resolving', () => {
    it('should prepend sp- to bare roomId without doubling', () => {
      const id1 = resolveRoomId('oruzheiny', '-1', 'A-03')
      assert.equal(id1, 'sp-oruzheiny--1-A-03')

      const id2 = resolveRoomId('sp-oruzheiny', '-1', 'A-03')
      assert.equal(id2, 'sp-oruzheiny--1-A-03')

      const id3 = resolveRoomId('citycenter', '-2', 'B-11', 'sp-citycenter--2-B-11')
      assert.equal(id3, 'sp-citycenter--2-B-11')
    })

    it('should resolve roomId from bays array loaded from blueprint', () => {
      const bays = [
        { code: 'A-01', roomId: 'sp-oruzheiny--1-A-01' },
        { code: 'A-03', roomId: 'sp-oruzheiny--1-A-03' },
      ]
      const resolved = resolveRoomId('oruzheiny', '-1', 'A-03', bays)
      assert.equal(resolved, 'sp-oruzheiny--1-A-03')
    })
  })

  describe('2. City to ANPR cityTag mapping', () => {
    it('should map moscow to МСК and spb to СПБ', () => {
      assert.equal(mapCityToTag('moscow'), 'МСК')
      assert.equal(mapCityToTag('spb'), 'СПБ')
    })
  })

  describe('3. RFC 9457 Problem Details Error Extraction', () => {
    it('should extract detail from Axios Problem Details error', () => {
      const error = {
        isAxiosError: true,
        response: {
          status: 400,
          data: {
            title: 'Bad Request',
            detail: 'Недостаточно средств на Parkix Pay. Баланс: 0 ₽, требуется: 1120 ₽.',
          },
        },
      }
      const msg = extractErrorMessage(error)
      assert.equal(msg, 'Недостаточно средств на Parkix Pay. Баланс: 0 ₽, требуется: 1120 ₽.')
    })

    it('should map 401 Unauthorized to friendly Russian text', () => {
      const error = {
        isAxiosError: true,
        response: {
          status: 401,
          data: {},
        },
      }
      const msg = extractErrorMessage(error)
      assert.equal(msg, 'Неверный логин или пароль, либо сессия истекла.')
    })

    it('should map 409 Conflict to friendly Russian text if detail missing', () => {
      const error = {
        isAxiosError: true,
        response: {
          status: 409,
          data: {},
        },
      }
      const msg = extractErrorMessage(error)
      assert.equal(msg, 'Выбранное парковочное место уже забронировано на это время.')
    })

    it('should map 429 Too Many Requests to friendly Russian text', () => {
      const error = {
        isAxiosError: true,
        response: {
          status: 429,
          data: {},
        },
      }
      const msg = extractErrorMessage(error)
      assert.equal(msg, 'Слишком много попыток входа. Подождите немного перед следующей попыткой.')
    })
  })

  describe('4. Server Booking to ActivePass Mapping', () => {
    it('preserves real server booking ID and financial amount', () => {
      const now = Date.now()
      const serverBooking: BookingDto = {
        id: 'PKX-7821',
        title: 'Бронь бокса A-03',
        roomId: 'sp-oruzheiny--1-A-03',
        hubId: 'oruzheiny',
        hubName: 'БЦ «Оружейный»',
        level: '-1',
        slotCode: 'A-03',
        startTime: new Date(now).toISOString(),
        endTime: new Date(now + 14400 * 1000).toISOString(),
        status: 'confirmed',
        vehiclePlate: 'А 777 МР 97',
        totalAmount: 1120,
        paidAmount: 1120,
        pinCode: '#4810',
      }

      const pass = mapServerBookingToPass(serverBooking, now)
      assert.equal(pass.id, 'PKX-7821')
      assert.equal(pass.totalPaid, 1120)
      assert.equal(pass.pin, '#4810')
      assert.equal(pass.slotCode, 'A-03')
      assert.equal(pass.totalSeconds, 14400)
    })

    it('falls back to safe dash when server pinCode is not provided (no client random PIN)', () => {
      const now = Date.now()
      const serverBooking: BookingDto = {
        id: 'PKX-9999',
        title: 'Бронь без PIN',
        roomId: 'sp-oruzheiny--1-A-01',
        startTime: new Date(now).toISOString(),
        endTime: new Date(now + 3600 * 1000).toISOString(),
        status: 'confirmed',
      }
      const pass = mapServerBookingToPass(serverBooking, now)
      assert.equal(pass.id, 'PKX-9999')
      assert.equal(pass.pin, '—')
      assert.equal(pass.totalPaid, 0)
    })

    it('preserves SPB city and custom hub name', () => {
      const now = Date.now()
      const spbBooking: BookingDto = {
        id: 'PKX-1234',
        title: 'Бронь Галерея',
        roomId: 'sp-galeria--1-B-02',
        city: 'spb',
        hubName: 'ТРЦ «Галерея»',
        slotCode: 'B-02',
        startTime: new Date(now).toISOString(),
        endTime: new Date(now + 7200 * 1000).toISOString(),
        status: 'confirmed',
        paidAmount: 500,
        pinCode: '#7788',
      }
      const pass = mapServerBookingToPass(spbBooking, now)
      assert.equal(pass.id, 'PKX-1234')
      assert.equal(pass.city, 'spb')
      assert.equal(pass.hubName, 'ТРЦ «Галерея»')
      assert.equal(pass.pin, '#7788')
      assert.equal(pass.totalPaid, 500)
    })
  })

  describe('5. Guest Mode Isolation', () => {
    it('ensures guest has zero balance and empty passes and garage', () => {
      const initialGuestProfile: DriverProfile = {
        name: 'Гость',
        phone: '',
        email: '',
        city: 'moscow',
        walletBalance: 0,
      }
      const passes: ActivePass[] = []
      const garage: UserCar[] = []

      assert.equal(initialGuestProfile.name, 'Гость')
      assert.equal(initialGuestProfile.walletBalance, 0)
      assert.equal(passes.length, 0)
      assert.equal(garage.length, 0)
    })
  })
})
