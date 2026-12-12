/**
 * Date and timezone utilities for Parkix Smart Parking.
 * Stores all timestamps in UTC (ISO-8601 / RFC 3339).
 * Displays times converted to the user's active/configured timezone.
 */

const STORAGE_KEY = 'parkix_user_timezone'

export function getUserTimezone(): string {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved) return saved
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Moscow'
  } catch {
    return 'Europe/Moscow'
  }
}

export function setUserTimezone(tz: string): void {
  try {
    localStorage.setItem(STORAGE_KEY, tz)
    window.dispatchEvent(new CustomEvent('timezonechange', { detail: tz }))
  } catch {
    // silent
  }
}

/**
 * Converts a Date object or date string to strict UTC ISO-8601 string.
 */
export function toUtcIsoString(date: Date | string | number): string {
  const d = new Date(date)
  if (isNaN(d.getTime())) {
    throw new Error('Invalid date')
  }
  return d.toISOString()
}

/**
 * Formats a UTC ISO-8601 string into localized date/time representation
 * respecting the user's active configured timezone.
 */
export function formatUtcToLocal(
  utcIsoString: string | null | undefined,
  includeTime = true,
  customTz?: string
): string {
  if (!utcIsoString) return '—'
  const d = new Date(utcIsoString)
  if (isNaN(d.getTime())) return '—'

  const timeZone = customTz || getUserTimezone()

  return new Intl.DateTimeFormat('ru-RU', {
    timeZone,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    ...(includeTime
      ? {
          hour: '2-digit',
          minute: '2-digit',
        }
      : {}),
  }).format(d)
}

/**
 * Formats start and end UTC timestamps into a clean time range in user configured timezone.
 * e.g. "12.10.2026, 14:00 – 16:00"
 */
export function formatTimeRange(
  startUtc: string,
  endUtc: string,
  customTz?: string
): string {
  const s = new Date(startUtc)
  const e = new Date(endUtc)
  if (isNaN(s.getTime()) || isNaN(e.getTime())) return '—'

  const timeZone = customTz || getUserTimezone()

  const datePart = new Intl.DateTimeFormat('ru-RU', {
    timeZone,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(s)

  const startTimePart = new Intl.DateTimeFormat('ru-RU', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
  }).format(s)

  const endTimePart = new Intl.DateTimeFormat('ru-RU', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
  }).format(e)

  return `${datePart}, ${startTimePart} – ${endTimePart}`
}

/**
 * Converts a Date to format required by <input type="datetime-local" /> in local time: YYYY-MM-DDTHH:mm
 */
export function toLocalDatetimeInput(date: Date): string {
  const pad = (n: number) => n.toString().padStart(2, '0')
  const y = date.getFullYear()
  const m = pad(date.getMonth() + 1)
  const d = pad(date.getDate())
  const h = pad(date.getHours())
  const min = pad(date.getMinutes())
  return `${y}-${m}-${d}T${h}:${min}`
}

/**
 * Parses <input type="datetime-local" /> value (e.g. "2026-10-12T14:30") into a UTC ISO string.
 */
export function parseLocalInputToUtc(localInputVal: string): string {
  const date = new Date(localInputVal)
  return date.toISOString()
}
