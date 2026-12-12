import type { BookingDto } from '../api/bookingsApi'
import type { ActivePass, CityCode, ParkingBay } from '../types/parking'

/**
 * Resolves full database Room ID from hubId, level, and slotCode.
 * If existing Room ID is already known (from blueprint slots or bays),
 * it is returned directly, ensuring no duplicate 'sp-' prefix.
 */
export function resolveRoomId(
  hubId: string,
  level: string,
  slotCode: string,
  baysOrExistingRoomId?: Array<Pick<ParkingBay, 'code' | 'roomId'>> | string
): string {
  let existingRoomId: string | undefined

  if (typeof baysOrExistingRoomId === 'string') {
    existingRoomId = baysOrExistingRoomId
  } else if (Array.isArray(baysOrExistingRoomId)) {
    const matched = baysOrExistingRoomId.find((b) => b.code === slotCode)
    existingRoomId = matched?.roomId
  }

  if (existingRoomId) {
    return existingRoomId.startsWith('sp-') ? existingRoomId : `sp-${existingRoomId}`
  }

  const cleanHub = hubId.replace(/^sp-/, '')
  const baseCode = `${cleanHub}-${level}-${slotCode}`
  return baseCode.startsWith('sp-') ? baseCode : `sp-${baseCode}`
}

/**
 * Maps frontend city code to ANPR vehicle garage cityTag ('МСК' or 'СПБ').
 */
export function mapCityToTag(city: CityCode): 'МСК' | 'СПБ' {
  return city === 'spb' ? 'СПБ' : 'МСК'
}

/**
 * Maps server-side BookingDto into UI-ready ActivePass model.
 * Preserves exact server booking ID, status, and financial amounts.
 * If server did not return PIN, falls back to '—' (no client-side random PIN).
 */
export function mapServerBookingToPass(
  b: BookingDto,
  nowMs: number = Date.now()
): ActivePass {
  const startMs = b.startTime ? new Date(b.startTime).getTime() : nowMs
  const endMs = b.endTime ? new Date(b.endTime).getTime() : nowMs + 3600_000
  const totalSec = b.durationSeconds ?? Math.max(1, Math.round((endMs - startMs) / 1000))
  const remSec = b.remainingSeconds ?? Math.max(0, Math.round((endMs - nowMs) / 1000))

  const cleanRoomId = b.roomId?.replace(/^sp-/, '') || ''
  const hubId = b.hubId || cleanRoomId.split('-')[0] || 'oruzheiny'
  const level = b.level || cleanRoomId.split('-')[1] || '-1'
  const slotCode = b.slotCode || cleanRoomId.split('-').slice(2).join('-') || 'A-01'
  const cityCode: CityCode = (b.city === 'spb' || b.city === 'СПБ') ? 'spb' : 'moscow'
  const hubName = b.hubName || b.roomName || 'Парковочный комплекс'
  const paid = b.paidAmount ?? b.totalAmount ?? 0

  return {
    id: b.id,
    city: cityCode,
    hubId,
    hubName,
    level,
    slotCode,
    plate: b.vehiclePlate || '',
    pin: b.pinCode || '—',
    remainingSeconds: remSec,
    totalSeconds: totalSec,
    totalPaid: paid,
    summary: b.title || `Бронь ${slotCode} • Оплачено ${paid.toLocaleString('ru-RU')} ₽`,
    createdAt: b.createdAt || new Date(nowMs).toISOString(),
  }
}
