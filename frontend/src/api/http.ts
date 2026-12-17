import axios, { type AxiosError } from 'axios'

const API_BASE = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL) || '/api'

export const http = axios.create({
  baseURL: API_BASE,
  timeout: 10_000,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
})

let memoryCsrfToken: string | null = null

export function setCsrfToken(token: string | null): void {
  memoryCsrfToken = token
}

/**
 * Extract CSRF token from in-memory cache (for cross-origin deployments)
 * or non-HttpOnly cookie 'parkix_csrf'. Never accesses HttpOnly session cookie.
 */
export function getCsrfToken(): string | null {
  if (memoryCsrfToken) return memoryCsrfToken
  if (typeof document === 'undefined') return null
  const match = document.cookie.match(/(?:^|;\s*)parkix_csrf=([^;]+)/)
  return match ? decodeURIComponent(match[1]) : null
}

http.interceptors.request.use((config) => {
  // Prevent duplicate /api/api prefix if callers pass a path starting with /api/
  if (config.url?.startsWith('/api/')) {
    config.url = config.url.slice(4)
  }
  // Never read or inject localStorage secrets or client-spoofed roles!
  // Attach CSRF token for state-mutating requests
  const method = config.method?.toLowerCase()
  if (method && ['post', 'put', 'delete', 'patch'].includes(method)) {
    const csrf = getCsrfToken()
    if (csrf) {
      config.headers.set('X-CSRF-Token', csrf)
    }
  }
  return config
})

export interface ProblemDetailsError {
  type?: string
  title?: string
  status?: number
  detail?: string
  instance?: string
  errorsText?: string
  message?: string
}

export function extractErrorMessage(err: unknown): string {
  if (axios.isAxiosError(err)) {
    const axiosErr = err as AxiosError<ProblemDetailsError>
    if (axiosErr.response?.data) {
      const data = axiosErr.response.data
      if (data.detail) return data.detail
      if (data.title && data.title !== 'Bad Request' && data.title !== 'Internal Server Error') return data.title
      if (data.errorsText) return data.errorsText
      if (data.message && !data.message.startsWith('Route ')) return data.message
    }
    if (axiosErr.response?.status === 401) {
      return 'Неверный логин или пароль, либо сессия истекла.'
    }
    if (axiosErr.response?.status === 403) {
      return 'Доступ запрещён. Недостаточно прав для выполнения действия.'
    }
    if (axiosErr.response?.status === 404) {
      return 'Серверный ресурс или запрашиваемое место не найдено.'
    }
    if (axiosErr.response?.status === 409) {
      return 'Выбранное парковочное место уже забронировано на это время.'
    }
    if (axiosErr.response?.status === 429) {
      return 'Слишком много попыток входа. Подождите немного перед следующей попыткой.'
    }
    if (axiosErr.response?.status && axiosErr.response.status >= 500) {
      return 'Внутренняя ошибка сервера. Пожалуйста, повторите попытку позже.'
    }
    return axiosErr.message || 'Произошла непредвиденная сетевая ошибка.'
  }
  if (err instanceof Error) {
    return err.message
  }
  return String(err)
}

http.interceptors.response.use(
  (response) => {
    const url = response.config?.url || ''
    if (url.includes('/auth/logout')) {
      setCsrfToken(null)
    } else if (response.data && typeof response.data.csrfToken === 'string' && response.data.csrfToken) {
      setCsrfToken(response.data.csrfToken)
    }
    return response
  },
  (error) => {
    if (axios.isAxiosError(error) && error.response?.status === 401) {
      const url = error.config?.url || ''
      // Prevent recursion loops for initial session check or login attempt
      if (!url.includes('/auth/me') && !url.includes('/auth/login')) {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('parkix:auth-expired'))
        }
      }
    }
    return Promise.reject(error)
  }
)
