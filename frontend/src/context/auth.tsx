import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { http, extractErrorMessage } from '@/api/http'
import type { CityCode } from '../types/parking'

export type UserRole = 'user'

export interface UserBrief {
  id: string
  login: string
  name: string
  email: string
  phone?: string
  role: UserRole
  vehiclePlate?: string
}

export interface StoredAccount extends UserBrief {
  passwordHash?: string
  password?: string
  createdAt?: string
}

export interface RegisterDriverData {
  name: string
  contact: string // Phone or email
  login?: string
  password: string
  vehiclePlate?: string
  city?: CityCode
}

export interface AuthContextValue {
  user: UserBrief | null
  isAuthenticated: boolean
  loading: boolean
  accounts: StoredAccount[]
  login(loginVal: string, passwordVal: string): Promise<{ success: boolean; error?: string }>
  registerDriver(data: RegisterDriverData): Promise<{ success: boolean; error?: string }>
  registerOrActivate?(
    loginVal: string,
    passwordVal: string,
    nameVal: string
  ): Promise<{ success: boolean; error?: string }>
  signOut(): void
  updateProfile(data: {
    name?: string
    email?: string
    phone?: string
    vehiclePlate?: string
    password?: string
  }): Promise<{ success: boolean; error?: string }>
}

const AuthContext = createContext<AuthContextValue | null>(null)

// Sanitized mock accounts export retained for type compatibility
export const INITIAL_ACCOUNTS: StoredAccount[] = [
  {
    id: 'u-10000001',
    login: '10000001',
    name: 'Алексей Морозов',
    email: 'alexey@parkix.ru',
    role: 'user',
    vehiclePlate: 'А 777 АА 11',
  },
  {
    id: 'u-10000002',
    login: '10000002',
    name: 'Иван Смирнов',
    email: 'ivan@parkix.ru',
    role: 'user',
    vehiclePlate: 'О 123 ОО 777',
  },
  {
    id: 'u-10000003',
    login: '10000003',
    name: 'Елена Васильева',
    email: 'elena@parkix.ru',
    role: 'user',
    vehiclePlate: 'В 999 ВВ 77',
  },
]

function purgeLegacyStorageSecrets() {
  try {
    localStorage.removeItem('parkix:user')
    localStorage.removeItem('parkix:accounts')
    localStorage.removeItem('rb:accounts')
    localStorage.removeItem('rb:user')
    localStorage.removeItem('roombook_notifications')
    localStorage.removeItem('roombook_read_notifs')
    sessionStorage.removeItem('parkix:user')
    sessionStorage.removeItem('parkix:accounts')
  } catch {
    // ignore storage access errors
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserBrief | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    // 1. Purge any insecure secrets previously stored in browser storage
    purgeLegacyStorageSecrets()

    // 2. Hydrate session from server via HttpOnly cookie
    http
      .get('/auth/me')
      .then((res) => {
        if (res.data?.ok && res.data?.user) {
          const u = res.data.user
          const brief: UserBrief = {
            id: u.id,
            login: u.login,
            name: u.name || '',
            email: u.email,
            phone: u.phone || undefined,
            role: 'user',
            vehiclePlate: u.vehiclePlate || undefined,
          }
          setUser(brief)
        } else {
          setUser(null)
        }
      })
      .catch(() => {
        setUser(null)
      })
      .finally(() => {
        setLoading(false)
      })

    // 3. Handle session expiration event dispatched by HTTP interceptor
    const handleAuthExpired = () => {
      setUser(null)
      purgeLegacyStorageSecrets()
    }

    window.addEventListener('parkix:auth-expired', handleAuthExpired)
    return () => {
      window.removeEventListener('parkix:auth-expired', handleAuthExpired)
    }
  }, [])

  const login = useCallback(
    async (loginVal: string, passwordVal: string): Promise<{ success: boolean; error?: string }> => {
      const cleanLogin = loginVal.trim()
      const cleanPass = passwordVal.trim()

      if (!cleanLogin) {
        return { success: false, error: 'Введите телефон, email или логин.' }
      }
      if (!cleanPass) {
        return { success: false, error: 'Введите пароль.' }
      }

      try {
        const res = await http.post('/auth/login', {
          login: cleanLogin,
          password: cleanPass,
        })

        if (res.data?.ok && res.data?.user) {
          const u = res.data.user
          const brief: UserBrief = {
            id: u.id,
            login: u.login,
            name: u.name || '',
            email: u.email,
            phone: u.phone || undefined,
            role: 'user',
            vehiclePlate: u.vehiclePlate || undefined,
          }
          setUser(brief)
          return { success: true }
        }
        return { success: false, error: 'Неверный ответ сервера' }
      } catch (err: unknown) {
        return { success: false, error: extractErrorMessage(err) }
      }
    },
    []
  )

  const registerDriver = useCallback(
    async (data: RegisterDriverData): Promise<{ success: boolean; error?: string }> => {
      const cleanName = data.name.trim()
      const cleanContact = data.contact.trim()
      const cleanLogin = data.login?.trim().toLowerCase()
      const cleanPass = data.password.trim()

      if (!cleanName) {
        return { success: false, error: 'Укажите ваше имя или ФИО.' }
      }
      if (cleanLogin && cleanLogin.length < 3) {
        return { success: false, error: 'Логин должен содержать не менее 3 символов.' }
      }
      if (!cleanContact) {
        return { success: false, error: 'Укажите номер телефона или email.' }
      }
      if (cleanPass.length < 4) {
        return { success: false, error: 'Пароль должен быть не менее 4 символов.' }
      }

      try {
        const res = await http.post('/auth/register', {
          name: cleanName,
          contact: cleanContact,
          login: cleanLogin || undefined,
          password: cleanPass,
          vehiclePlate: data.vehiclePlate?.trim() || undefined,
          city: data.city || undefined,
        })

        if (res.data?.ok && res.data?.user) {
          const u = res.data.user
          const brief: UserBrief = {
            id: u.id,
            login: u.login,
            name: u.name || '',
            email: u.email,
            phone: u.phone || undefined,
            role: 'user',
            vehiclePlate: u.vehiclePlate || undefined,
          }
          setUser(brief)
          return { success: true }
        }
        return { success: false, error: 'Не удалось завершить регистрацию' }
      } catch (err: unknown) {
        return { success: false, error: extractErrorMessage(err) }
      }
    },
    []
  )

  const registerOrActivate = useCallback(
    async (
      loginVal: string,
      passwordVal: string,
      nameVal: string
    ): Promise<{ success: boolean; error?: string }> => {
      const cleanLogin = loginVal.trim()
      const cleanPass = passwordVal.trim()
      const cleanName = nameVal.trim()

      if (!/^\d{8}$/.test(cleanLogin)) {
        return { success: false, error: 'Логин должен состоять ровно из 8 цифр (выдается организацией).' }
      }
      if (!cleanName) {
        return { success: false, error: 'Укажите ФИО пользователя.' }
      }
      if (cleanPass.length < 4) {
        return { success: false, error: 'Пароль должен содержать не менее 4 символов.' }
      }

      try {
        const res = await http.post('/auth/register', {
          login: cleanLogin,
          name: cleanName,
          password: cleanPass,
        })

        if (res.data?.ok && res.data?.user) {
          const u = res.data.user
          const brief: UserBrief = {
            id: u.id,
            login: u.login,
            name: u.name || '',
            email: u.email,
            phone: u.phone || undefined,
            role: 'user',
            vehiclePlate: u.vehiclePlate || undefined,
          }
          setUser(brief)
          return { success: true }
        }
        return { success: false, error: 'Не удалось завершить активацию' }
      } catch (err: unknown) {
        return { success: false, error: extractErrorMessage(err) }
      }
    },
    []
  )

  const signOut = useCallback(() => {
    http.post('/auth/logout').catch(() => {})
    purgeLegacyStorageSecrets()
    setUser(null)
  }, [])

  const updateProfile = useCallback(
    async (data: {
      name?: string
      email?: string
      phone?: string
      vehiclePlate?: string
      password?: string
    }): Promise<{ success: boolean; error?: string }> => {
      if (!user) {
        return { success: false, error: 'Пользователь не авторизован.' }
      }
      try {
        const res = await http.put('/auth/me', data)
        if (res.data?.ok && res.data?.user) {
          const u = res.data.user
          const brief: UserBrief = {
            id: u.id,
            login: u.login,
            name: u.name || '',
            email: u.email,
            phone: u.phone || undefined,
            role: 'user',
            vehiclePlate: u.vehiclePlate || undefined,
          }
          setUser(brief)
          return { success: true }
        }
        return { success: true }
      } catch (err: unknown) {
        return { success: false, error: extractErrorMessage(err) }
      }
    },
    [user]
  )

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isAuthenticated: !!user,
      loading,
      accounts: INITIAL_ACCOUNTS,
      login,
      registerDriver,
      registerOrActivate,
      signOut,
      updateProfile,
    }),
    [
      user,
      loading,
      login,
      registerDriver,
      registerOrActivate,
      signOut,
      updateProfile,
    ]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
