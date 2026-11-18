import type { FastifyError, FastifySchemaValidationError } from 'fastify'
import type { SchemaErrorDataVar } from 'fastify/types/schema.js'
import { Type as T, type Static } from '@sinclair/typebox'

/**
 * Custom ValidationError wrapper matching FastifyError.
 */
export class ValidationProblem extends Error implements FastifyError {
  public readonly name = 'ValidationError'
  public readonly code = 'FST_ERR_VALIDATION'
  public readonly statusCode = 400
  public readonly validation: FastifySchemaValidationError[]
  public readonly validationContext: SchemaErrorDataVar

  constructor(
    message: string,
    errs: FastifySchemaValidationError[],
    ctx: SchemaErrorDataVar,
    options?: ErrorOptions
  ) {
    super(message, options)
    this.validation = errs
    this.validationContext = ctx
  }
}

/**
 * RFC 9457 Problem Details schema
 */
export const ProblemDetails = T.Object(
  {
    type: T.String({ description: 'URI reference identifying the problem type', default: 'about:blank' }),
    title: T.String({ description: 'Short summary of the problem' }),
    status: T.Integer({ minimum: 100, maximum: 599, description: 'HTTP status code' }),
    detail: T.Optional(T.String({ description: 'Human-readable explanation specific to this occurrence' })),
    instance: T.Optional(T.String({ description: 'URI reference identifying the specific occurrence' })),
    errorsText: T.Optional(T.String({ description: 'Aggregated validation error messages' })),
  },
  { additionalProperties: true }
)
export type ProblemDetails = Static<typeof ProblemDetails>

/**
 * System Health schema
 */
export const Health = T.Object({
  ok: T.Boolean({ description: 'Service health status' }),
  timestamp: T.Optional(T.String({ description: 'Server UTC timestamp' })),
  database: T.Optional(T.String({ description: 'Database status' })),
})
export type Health = Static<typeof Health>

/**
 * User schema
 */
export const User = T.Object({
  id: T.String({ description: 'User identifier' }),
  email: T.Optional(T.String({ description: 'User email' })),
  name: T.Optional(T.Union([T.String(), T.Null()])),
  login: T.Optional(T.String({ description: 'User unique login' })),
  phone: T.Optional(T.Union([T.String(), T.Null()])),
  role: T.Optional(T.Literal('user')),
  vehiclePlate: T.Optional(T.Union([T.String(), T.Null()])),
  city: T.Optional(T.String({ description: 'Selected division city: moscow | spb' })),
  walletBalance: T.Optional(T.Number({ description: 'Parkix Pay balance in rubles' })),
  createdAt: T.Optional(T.String()),
  updatedAt: T.Optional(T.String()),
})
export type User = Static<typeof User>

/**
 * Hub schema (Automated Parking Center)
 */
export const Hub = T.Object({
  id: T.String({ description: 'Hub identifier (e.g. oruzheiny, city, lakhta)' }),
  city: T.String({ description: 'Division city: moscow | spb' }),
  name: T.String({ description: 'Hub business center name' }),
  district: T.String({ description: 'District and metro' }),
  address: T.String({ description: 'Full physical address' }),
  ceiling: T.String({ description: 'Ceiling clearance height, e.g. 2.40 м' }),
  hourlyRate: T.Number({ description: 'Base hourly rate in rubles' }),
  dailyRate: T.Number({ description: 'Base daily rate in rubles' }),
  monthlyRate: T.Number({ description: 'Base monthly rate in rubles' }),
  occupiedSeeds: T.Array(T.Integer(), { description: 'Seed occupied bay indices' }),
  freeSlotsCount: T.Optional(T.Integer()),
  totalSlotsCount: T.Optional(T.Integer()),
  createdAt: T.Optional(T.String()),
  updatedAt: T.Optional(T.String()),
})
export type Hub = Static<typeof Hub>

/**
 * Car schema (ANPR Garage vehicle)
 */
export const Car = T.Object({
  id: T.String({ description: 'Car identifier' }),
  userId: T.String({ description: 'Owner user ID' }),
  plate: T.String({ description: 'License plate number' }),
  model: T.String({ description: 'Car make and model' }),
  vehClass: T.String({ description: 'Vehicle class: sedan | suv | ev' }),
  cityTag: T.String({ description: 'City tag: МСК | СПБ' }),
  createdAt: T.Optional(T.String()),
  updatedAt: T.Optional(T.String()),
})
export type Car = Static<typeof Car>

/**
 * User Profile schema
 */
export const UserProfile = T.Object({
  id: T.String(),
  email: T.String(),
  name: T.Optional(T.Union([T.String(), T.Null()])),
  login: T.Optional(T.String()),
  phone: T.Optional(T.Union([T.String(), T.Null()])),
  role: T.Optional(T.String()),
  city: T.String(),
  walletBalance: T.Number(),
  vehiclePlate: T.Optional(T.Union([T.String(), T.Null()])),
  cars: T.Array(Car),
})
export type UserProfile = Static<typeof UserProfile>

/**
 * Room schema
 */
export const RoomStatusEnum = T.Union([
  T.Literal('available'),
  T.Literal('reserved'),
  T.Literal('maintenance'),
])
export type RoomStatusEnum = Static<typeof RoomStatusEnum>

export const Room = T.Object({
  id: T.String({ description: 'Room identifier' }),
  code: T.String({ description: 'Room code/number' }),
  name: T.String({ description: 'Room human-readable name' }),
  capacity: T.Integer({ minimum: 0, description: 'Maximum capacity' }),
  equipment: T.Array(T.String(), { description: 'Equipment tags' }),
  status: RoomStatusEnum,
  note: T.Optional(T.Union([T.String(), T.Null()])),
  zone: T.Optional(T.String({ description: 'Parking zone: business | shopping | hub | residential' })),
  hourlyRate: T.Optional(T.Number({ description: 'Hourly parking rate in rubles' })),
  locationHint: T.Optional(T.String({ description: 'Navigation hint (e.g. У лифта №1)' })),
  features: T.Optional(T.Array(T.String(), { description: 'Parking features: ev_charging, oversized_suv, disabled, covered' })),
  hubId: T.Optional(T.Union([T.String(), T.Null()])),
  city: T.Optional(T.String()),
  level: T.Optional(T.String()),
  sector: T.Optional(T.String()),
  slotCode: T.Optional(T.Union([T.String(), T.Null()])),
  isEv: T.Optional(T.Boolean()),
  isXxl: T.Optional(T.Boolean()),
  isNearLift: T.Optional(T.Boolean()),
  walkMeters: T.Optional(T.Integer()),
  createdAt: T.Optional(T.String({ format: 'date-time' })),
  updatedAt: T.Optional(T.String({ format: 'date-time' })),
})
export type Room = Static<typeof Room>

export const RoomCreate = T.Object({
  code: T.String({ minLength: 1, description: 'Unique room number or code' }),
  name: T.String({ minLength: 1, description: 'Room name' }),
  capacity: T.Integer({ minimum: 1, description: 'Room capacity' }),
  equipment: T.Optional(T.Array(T.String(), { default: [] })),
  status: T.Optional(RoomStatusEnum),
  note: T.Optional(T.String()),
  zone: T.Optional(T.String()),
  hourlyRate: T.Optional(T.Number()),
  locationHint: T.Optional(T.String()),
  features: T.Optional(T.Array(T.String())),
})
export type RoomCreate = Static<typeof RoomCreate>

export const RoomUpdate = T.Partial(RoomCreate)
export type RoomUpdate = Static<typeof RoomUpdate>

// Alias for Parking Spot
export const ParkingSpot = Room
export type ParkingSpot = Room
export const ParkingSpotCreate = RoomCreate
export type ParkingSpotCreate = RoomCreate
export const ParkingSpotUpdate = RoomUpdate
export type ParkingSpotUpdate = RoomUpdate

/**
 * Booking schema
 */
export const BookingStatusEnum = T.Union([
  T.Literal('confirmed'),
  T.Literal('cancelled'),
  T.Literal('completed'),
  T.Literal('overtime'),
  T.Literal('pending'),
  T.Literal('draft'),
])
export type BookingStatusEnum = Static<typeof BookingStatusEnum>

export const Booking = T.Object({
  id: T.String({ description: 'Booking identifier' }),
  title: T.String({ description: 'Booking title/event name' }),
  type: T.Optional(T.String()),
  roomId: T.String({ description: 'Reserved room/spot ID' }),
  roomCode: T.Optional(T.String()),
  roomName: T.Optional(T.String()),
  userId: T.Optional(T.Union([T.String(), T.Null()])),
  organizerName: T.Optional(T.Union([T.String(), T.Null()])),
  organizerEmail: T.Optional(T.Union([T.String(), T.Null()])),
  startTime: T.String({ format: 'date-time', description: 'Start time in UTC ISO-8601' }),
  endTime: T.String({ format: 'date-time', description: 'End time in UTC ISO-8601' }),
  status: BookingStatusEnum,
  prepMinutesBefore: T.Optional(T.Integer()),
  prepMinutesAfter: T.Optional(T.Integer()),
  vehiclePlate: T.Optional(T.String({ description: 'License plate number, e.g. А123ВС 777' })),
  totalAmount: T.Optional(T.Number({ description: 'Total price in rubles' })),
  paidAmount: T.Optional(T.Number({ description: 'Amount paid via Parkix Pay' })),
  pinCode: T.Optional(T.Union([T.String(), T.Null()])),
  qrToken: T.Optional(T.Union([T.String(), T.Null()])),
  hubId: T.Optional(T.String()),
  hubName: T.Optional(T.String()),
  level: T.Optional(T.String()),
  slotCode: T.Optional(T.String()),
  city: T.Optional(T.String()),
  durationSeconds: T.Optional(T.Integer()),
  remainingSeconds: T.Optional(T.Integer()),
  isOvertime: T.Optional(T.Boolean({ description: 'True if vehicle stayed past end time' })),
  extendedCount: T.Optional(T.Integer({ description: 'Number of times booking was extended' })),
  createdAt: T.Optional(T.String({ format: 'date-time' })),
  updatedAt: T.Optional(T.String({ format: 'date-time' })),
})
export type Booking = Static<typeof Booking>

export const BookingCreate = T.Object({
  title: T.String({ minLength: 1, description: 'Event / Booking title' }),
  roomId: T.String({ minLength: 1, description: 'Target spot/room ID' }),
  startTime: T.String({ format: 'date-time', description: 'UTC ISO-8601 start timestamp' }),
  endTime: T.String({ format: 'date-time', description: 'UTC ISO-8601 end timestamp' }),
  userId: T.Optional(T.String()),
  organizerName: T.Optional(T.String()),
  organizerEmail: T.Optional(T.String()),
  type: T.Optional(T.String({ default: 'standard' })),
  status: T.Optional(BookingStatusEnum),
  prepMinutesBefore: T.Optional(T.Integer({ default: 0 })),
  prepMinutesAfter: T.Optional(T.Integer({ default: 0 })),
  vehiclePlate: T.Optional(T.String()),
  totalAmount: T.Optional(T.Number()),
  paymentMethod: T.Optional(T.String({ default: 'wallet' })),
  tariff: T.Optional(T.Union([T.Literal('hourly'), T.Literal('daily'), T.Literal('monthly')])),
  duration: T.Optional(T.Number()),
  promoCode: T.Optional(T.String()),
  addons: T.Optional(
    T.Object({
      evCharge: T.Optional(T.Boolean()),
      wash: T.Optional(T.Boolean()),
      valet: T.Optional(T.Boolean()),
    })
  ),
})
export type BookingCreate = Static<typeof BookingCreate>

export const BookingUpdate = T.Partial(BookingCreate)
export type BookingUpdate = Static<typeof BookingUpdate>

// Alias for Parking Booking
export const ParkingBooking = Booking
export type ParkingBooking = Booking
export const ParkingBookingCreate = BookingCreate
export type ParkingBookingCreate = BookingCreate

/**
 * Availability check
 */
export const AvailabilityCheckRequest = T.Object({
  startTime: T.String({ format: 'date-time' }),
  endTime: T.String({ format: 'date-time' }),
  roomId: T.Optional(T.String()),
  minCapacity: T.Optional(T.Integer()),
  equipment: T.Optional(T.Array(T.String())),
})
export type AvailabilityCheckRequest = Static<typeof AvailabilityCheckRequest>

export const AvailabilityCheckResponse = T.Object({
  availableRooms: T.Array(Room),
  hasConflict: T.Boolean(),
  conflicts: T.Array(
    T.Object({
      roomId: T.String(),
      startTime: T.String(),
      endTime: T.String(),
    })
  ),
})
export type AvailabilityCheckResponse = Static<typeof AvailabilityCheckResponse>

/**
 * Authentication schemas
 */
export const LoginBody = T.Object({
  login: T.String({ minLength: 1, description: 'User login, email or phone' }),
  password: T.String({ minLength: 1, description: 'Password' }),
})
export type LoginBody = Static<typeof LoginBody>

export const RegisterBody = T.Object({
  name: T.String({ minLength: 1, description: 'Full name' }),
  contact: T.Optional(T.String({ minLength: 3, description: 'Email or phone number' })),
  login: T.Optional(T.String({ minLength: 1, description: 'Login' })),
  email: T.Optional(T.String({ minLength: 3, description: 'Email' })),
  phone: T.Optional(T.String({ description: 'Phone number' })),
  password: T.String({ minLength: 4, description: 'Password' }),
  vehiclePlate: T.Optional(T.String({ description: 'License plate' })),
  city: T.Optional(T.String({ description: 'City code: moscow | spb' })),
  role: T.Optional(T.String({ description: 'Role' })),
})
export type RegisterBody = Static<typeof RegisterBody>

export const AuthResponse = T.Object({
  ok: T.Boolean(),
  user: User,
  csrfToken: T.String(),
})
export type AuthResponse = Static<typeof AuthResponse>
