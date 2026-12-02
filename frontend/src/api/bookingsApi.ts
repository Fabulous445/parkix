import { http } from './http'
import type { RoomDto } from './spotsApi'

export interface BookingDto {
  id: string
  title: string
  type?: string
  roomId: string
  roomCode?: string
  roomName?: string
  userId?: string | null
  organizerName?: string | null
  organizerEmail?: string | null
  vehiclePlate?: string
  totalAmount?: number
  paidAmount?: number
  pinCode?: string
  qrToken?: string
  hubId?: string
  hubName?: string
  level?: string
  slotCode?: string
  city?: string
  durationSeconds?: number
  remainingSeconds?: number
  isOvertime?: boolean
  extendedCount?: number
  startTime: string // UTC ISO-8601
  endTime: string   // UTC ISO-8601
  status: 'confirmed' | 'cancelled' | 'pending' | 'draft' | 'completed' | 'overtime'
  prepMinutesBefore?: number
  prepMinutesAfter?: number
  createdAt?: string
  updatedAt?: string
}

export type ParkingBookingDto = BookingDto

export interface BookingCreateDto {
  title: string
  roomId: string
  startTime: string // UTC ISO-8601
  endTime: string   // UTC ISO-8601
  userId?: string
  organizerName?: string
  organizerEmail?: string
  type?: string
  status?: 'confirmed' | 'cancelled' | 'pending' | 'draft'
  prepMinutesBefore?: number
  prepMinutesAfter?: number
  vehiclePlate?: string
  totalAmount?: number
  paymentMethod?: string
  tariff?: 'hourly' | 'daily' | 'monthly'
  duration?: number
  promoCode?: string
  addons?: {
    evCharge?: boolean
    wash?: boolean
    valet?: boolean
  }
}

export type ParkingBookingCreateDto = BookingCreateDto

export interface AvailabilityCheckDto {
  availableRooms: RoomDto[]
  hasConflict: boolean
  conflicts: Array<{
    roomId: string
    startTime: string
    endTime: string
  }>
}

export async function fetchBookings(params: { roomId?: string; status?: string; userId?: string } = {}): Promise<BookingDto[]> {
  const { data } = await http.get<BookingDto[]>('/bookings', { params })
  return data
}

export async function createBooking(payload: BookingCreateDto): Promise<BookingDto> {
  const { data } = await http.post<BookingDto>('/bookings', payload)
  return data
}

export async function updateBooking(id: string, payload: Partial<BookingCreateDto>): Promise<BookingDto> {
  const { data } = await http.put<BookingDto>(`/bookings/${id}`, payload)
  return data
}

export async function deleteBooking(id: string): Promise<{ ok: boolean; refundAmount?: number }> {
  const { data } = await http.delete<{ ok: boolean; refundAmount?: number }>(`/bookings/${id}`)
  return data
}

export async function extendBooking(id: string): Promise<BookingDto> {
  const { data } = await http.post<BookingDto>(`/bookings/${id}/extend`)
  return data
}

export async function leaveBooking(id: string): Promise<BookingDto> {
  const { data } = await http.post<BookingDto>(`/bookings/${id}/leave`)
  return data
}

export async function checkAvailability(payload: {
  startTime: string
  endTime: string
  roomId?: string
  minCapacity?: number
}): Promise<AvailabilityCheckDto> {
  const { data } = await http.post<AvailabilityCheckDto>('/availability/check', payload)
  return data
}
