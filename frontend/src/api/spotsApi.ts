import { http } from './http'

export type SpotStatus = 'available' | 'reserved' | 'maintenance'
export type ParkingZone = 'business' | 'shopping' | 'hub' | 'residential'

export interface SpotDto {
  id: string
  code: string
  name: string
  capacity: number
  equipment: string[]
  status: SpotStatus
  floor?: number
  zone?: ParkingZone | string
  hourlyRate?: number
  locationHint?: string
  features?: string[]
  description?: string | null
  note?: string | null
  createdAt?: string
  updatedAt?: string
}

// Aliases for seamless migration
export type RoomStatus = SpotStatus
export type RoomDto = SpotDto
export type ParkingSpotDto = SpotDto

export function getSpotFloor(spot: { code?: string; floor?: number }): number {
  if (spot.floor) return spot.floor
  if (spot.code) {
    const digit = parseInt(spot.code[0], 10)
    if (!isNaN(digit) && digit >= 1 && digit <= 9) return digit
  }
  return 1
}
export const getRoomFloor = getSpotFloor

export interface SpotsResponseDto {
  items: SpotDto[]
  page: number
  total: number
}
export type RoomsResponseDto = SpotsResponseDto

export interface FetchSpotsParams {
  search?: string
  status?: string
  zone?: string
  feature?: string
  minCapacity?: number
  page?: number
}
export type FetchRoomsParams = FetchSpotsParams

export async function fetchSpots(params: FetchSpotsParams = {}): Promise<SpotsResponseDto> {
  const { data } = await http.get<SpotsResponseDto>('/rooms', { params })
  return data
}
export const fetchRooms = fetchSpots
export const fetchParkingSpots = fetchSpots

export async function getSpot(id: string): Promise<SpotDto> {
  const { data } = await http.get<SpotDto>(`/rooms/${id}`)
  return data
}
export const getRoom = getSpot
