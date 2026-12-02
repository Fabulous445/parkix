export type CityCode = 'moscow' | 'spb'

export interface HubData {
  id: string
  city: CityCode
  indexStr: string
  name: string
  district: string
  address: string
  ceiling: string
  hourlyRate: number
  dailyRate: number
  monthlyRate: number
  occupiedSeeds: number[]
}

export type BayStatus = 'free' | 'occupied' | 'user-booked'

export interface ParkingBay {
  roomId?: string
  code: string
  row: string
  rowIdx: number
  colIndex: number
  xCenter: number
  yTop: number
  yBottom: number
  yCenter: number
  aisleY: number
  aisleName: string
  entryDirY: number
  parkedAngle: number
  openEdge: 'bottom' | 'top' | 'left' | 'right'
  status: BayStatus
  hasEv: boolean
  isXxl: boolean
  isNearLift: boolean
  walkMeters: number
  dims: string
  distToLift: string
  evPower: string
}

export interface ActivePass {
  id: string
  city: CityCode
  hubId: string
  hubName: string
  level: string
  slotCode: string
  plate: string
  summary: string
  pin: string
  totalPaid: number
  totalSeconds: number
  remainingSeconds: number
  createdAt?: string
}

export interface UserCar {
  id: string
  plate: string
  model: string
  vehClass: 'sedan' | 'suv' | 'ev'
  cityTag: 'МСК' | 'СПБ' | CityCode
}

export interface DriverProfile {
  name: string
  contact?: string
  phone?: string
  email?: string
  city: CityCode
  walletBalance: number
  garage?: UserCar[]
}

export type BlueprintFilter = 'all' | 'free' | 'ev' | 'xxl' | 'lift'
export type TariffType = 'hourly' | 'daily' | 'monthly'
export type TariffMode = TariffType
export type VehicleClass = 'sedan' | 'suv' | 'ev'
export type VehicleType = VehicleClass
