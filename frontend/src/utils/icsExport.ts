import type { BookingDto } from '@/api/bookingsApi'

function formatIcsDateTime(isoString: string): string {
  const d = new Date(isoString)
  if (isNaN(d.getTime())) return ''
  const pad = (n: number) => n.toString().padStart(2, '0')
  const y = d.getUTCFullYear()
  const m = pad(d.getUTCMonth() + 1)
  const day = pad(d.getUTCDate())
  const h = pad(d.getUTCHours())
  const min = pad(d.getUTCMinutes())
  const s = pad(d.getUTCSeconds())
  return `${y}${m}${day}T${h}${min}${s}Z`
}

function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\n/g, '\\n')
}

export function generateIcsContent(
  booking: BookingDto,
  roomName = 'Парковочное место',
  roomCode = '—'
): string {
  const startUtc = formatIcsDateTime(booking.startTime)
  const endUtc = formatIcsDateTime(booking.endTime)
  const nowUtc = formatIcsDateTime(new Date().toISOString())
  const title = escapeIcsText(booking.title)
  const location = escapeIcsText(`Паркоместо #${roomCode} (${roomName})`)
  const organizer = escapeIcsText(
    booking.organizerName || booking.organizerEmail || 'Parkix Smart Parking'
  )
  const description = escapeIcsText(
    `Стоянка: ${booking.title}\nГосномер авто: ${booking.vehiclePlate || '—'}\nВодитель: ${
      booking.organizerName || ''
    } (${booking.organizerEmail || ''})\nЛокация: Паркоместо #${roomCode} — ${roomName}`
  )

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Parkix Smart Parking//RU',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:booking-${booking.id}@parkix.ru`,
    `DTSTAMP:${nowUtc}`,
    `DTSTART:${startUtc}`,
    `DTEND:${endUtc}`,
    `SUMMARY:${title}`,
    `LOCATION:${location}`,
    `DESCRIPTION:${description}`,
    `ORGANIZER;CN=${organizer}:mailto:${booking.organizerEmail || 'noreply@parkix.ru'}`,
    'STATUS:CONFIRMED',
    'TRANSP:OPAQUE',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n')
}

export function downloadBookingIcs(
  booking: BookingDto,
  roomName = 'Парковочное место',
  roomCode = '—'
): void {
  const ics = generateIcsContent(booking, roomName, roomCode)
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.setAttribute('download', `booking-${booking.id}.ics`)
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}
