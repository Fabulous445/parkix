import { createContext, useContext, useState, type ReactNode } from 'react'

export interface TimezoneOption {
  value: string
  label: string
  city: string
  offset: string
}

export const TIMEZONE_OPTIONS: TimezoneOption[] = [
  { value: 'Europe/Kaliningrad', city: 'Калининград', label: 'Калининград (MSK-1, UTC+2)', offset: 'UTC+2' },
  { value: 'Europe/Moscow', city: 'Москва', label: 'Москва, Санкт-Петербург (MSK, UTC+3)', offset: 'UTC+3' },
  { value: 'Europe/Samara', city: 'Самара', label: 'Самара, Саратов (MSK+1, UTC+4)', offset: 'UTC+4' },
  { value: 'Asia/Yekaterinburg', city: 'Екатеринбург', label: 'Екатеринбург, Челябинск (MSK+2, UTC+5)', offset: 'UTC+5' },
  { value: 'Asia/Omsk', city: 'Омск', label: 'Омск (MSK+3, UTC+6)', offset: 'UTC+6' },
  { value: 'Asia/Novosibirsk', city: 'Новосибирск', label: 'Новосибирск, Томск (MSK+4, UTC+7)', offset: 'UTC+7' },
  { value: 'Asia/Krasnoyarsk', city: 'Красноярск', label: 'Красноярск (MSK+4, UTC+7)', offset: 'UTC+7' },
  { value: 'Asia/Irkutsk', city: 'Иркутск', label: 'Иркутск, Улан-Удэ (MSK+5, UTC+8)', offset: 'UTC+8' },
  { value: 'Asia/Yakutsk', city: 'Якутск', label: 'Якутск (MSK+6, UTC+9)', offset: 'UTC+9' },
  { value: 'Asia/Vladivostok', city: 'Владивосток', label: 'Владивосток, Хабаровск (MSK+7, UTC+10)', offset: 'UTC+10' },
  { value: 'Asia/Magadan', city: 'Магадан', label: 'Магадан, Сахалин (MSK+8, UTC+11)', offset: 'UTC+11' },
  { value: 'Asia/Kamchatka', city: 'Камчатка', label: 'Петропавловск-Камчатский (MSK+9, UTC+12)', offset: 'UTC+12' },
  { value: 'UTC', city: 'UTC', label: 'UTC (Всемирное координированное время)', offset: 'UTC+0' },
  { value: 'Europe/London', city: 'Лондон', label: 'Лондон (GMT / BST, UTC+0/+1)', offset: 'UTC+0/+1' },
  { value: 'Europe/Berlin', city: 'Берлин', label: 'Берлин, Париж, Рим (CET / CEST, UTC+1/+2)', offset: 'UTC+1/+2' },
  { value: 'Asia/Dubai', city: 'Дубай', label: 'Дубай (GST, UTC+4)', offset: 'UTC+4' },
  { value: 'Asia/Almaty', city: 'Алматы', label: 'Алматы, Астана (UTC+5)', offset: 'UTC+5' },
  { value: 'Asia/Tashkent', city: 'Ташкент', label: 'Ташкент (UTC+5)', offset: 'UTC+5' },
  { value: 'Asia/Tokyo', city: 'Токио', label: 'Токио (JST, UTC+9)', offset: 'UTC+9' },
  { value: 'America/New_York', city: 'Нью-Йорк', label: 'Нью-Йорк (EST / EDT, UTC-5/-4)', offset: 'UTC-5/-4' },
  { value: 'America/Los_Angeles', city: 'Лос-Анджелес', label: 'Лос-Анджелес (PST / PDT, UTC-8/-7)', offset: 'UTC-8/-7' },
]

export function getSystemTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Moscow'
  } catch {
    return 'Europe/Moscow'
  }
}

interface TimezoneContextType {
  timezone: string
  setTimezone: (tz: string) => void
  resetToSystem: () => void
  isCustom: boolean
  systemTimezone: string
}

const TimezoneContext = createContext<TimezoneContextType | undefined>(undefined)

const STORAGE_KEY = 'parkix_user_timezone'

export function TimezoneProvider({ children }: { children: ReactNode }) {
  const systemTimezone = getSystemTimezone()
  const [timezone, setTimezoneState] = useState<string>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY)
      if (stored) return stored
    } catch {
      // silent
    }
    return systemTimezone
  })

  const setTimezone = (newTz: string) => {
    setTimezoneState(newTz)
    try {
      localStorage.setItem(STORAGE_KEY, newTz)
      window.dispatchEvent(new CustomEvent('timezonechange', { detail: newTz }))
    } catch {
      // silent
    }
  }

  const resetToSystem = () => {
    const sys = getSystemTimezone()
    setTimezoneState(sys)
    try {
      localStorage.removeItem(STORAGE_KEY)
      window.dispatchEvent(new CustomEvent('timezonechange', { detail: sys }))
    } catch {
      // silent
    }
  }

  const isCustom = timezone !== systemTimezone

  return (
    <TimezoneContext.Provider
      value={{
        timezone,
        setTimezone,
        resetToSystem,
        isCustom,
        systemTimezone,
      }}
    >
      {children}
    </TimezoneContext.Provider>
  )
}

export function useTimezone() {
  const context = useContext(TimezoneContext)
  if (!context) {
    // Fallback if accessed outside provider
    const sys = getSystemTimezone()
    return {
      timezone: sys,
      setTimezone: () => {},
      resetToSystem: () => {},
      isCustom: false,
      systemTimezone: sys,
    }
  }
  return context
}
