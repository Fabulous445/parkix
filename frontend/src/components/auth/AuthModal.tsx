import React, { useState, useEffect } from 'react'
import type { CityCode } from '../../types/parking'
import { formatGostPlate } from '../../utils/plateFormatter'

interface AuthModalProps {
  isOpen: boolean
  onClose?: () => void
  onLogin: (loginVal: string, passwordVal: string) => Promise<{ success: boolean; error?: string }>
  onRegister: (data: {
    name: string
    login?: string
    contact: string
    password: string
    vehiclePlate?: string
    city?: CityCode
  }) => Promise<{ success: boolean; error?: string }>
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  onLogin,
  onRegister,
}) => {
  const [activeTab, setActiveTab] = useState<'login' | 'register'>('login')
  const [loginVal, setLoginVal] = useState('')
  const [passwordVal, setPasswordVal] = useState('')
  const [regName, setRegName] = useState('')
  const [regLogin, setRegLogin] = useState('')
  const [regPhone, setRegPhone] = useState('')
  const [regPlate, setRegPlate] = useState('')
  const [regCity, setRegCity] = useState<CityCode>('moscow')
  const [regPassword, setRegPassword] = useState('')
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && onClose) {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  if (!isOpen) return null

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)
    setLoading(true)
    const res = await onLogin(loginVal, passwordVal)
    setLoading(false)
    if (!res.success) {
      setErrorMsg(res.error || 'Ошибка входа')
    }
  }

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)
    setLoading(true)
    const res = await onRegister({
      name: regName,
      login: regLogin.trim().toLowerCase(),
      contact: regPhone,
      password: regPassword,
      vehiclePlate: formatGostPlate(regPlate.trim()),
      city: regCity,
    })
    setLoading(false)
    if (!res.success) {
      setErrorMsg(res.error || 'Ошибка регистрации')
    }
  }

  return (
    <div
      id="authModal"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md overflow-y-auto cursor-pointer"
    >
      <div
        className="surface-card rounded-3xl max-w-md w-full p-6 sm:p-8 shadow-2xl border my-auto relative cursor-default"
        style={{ borderColor: 'var(--border-strong)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="absolute top-5 right-5 w-8 h-8 rounded-lg surface-elevated flex items-center justify-center hover:border-current cursor-pointer text-sec hover:text-current transition-colors"
            aria-label="Закрыть"
          >
            ✕
          </button>
        )}
        <div className="text-center mb-6">
          <div
            className="w-14 h-14 rounded-2xl flex items-center justify-center border mx-auto mb-3 shadow-lg shrink-0"
            style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-strong)' }}
          >
            <img src={`${import.meta.env.BASE_URL}logo.svg`} alt="Parkix" className="w-10 h-10 object-contain rounded-xl" />
          </div>
          <h2 className="font-display font-bold text-2xl tracking-tight">PARKIX</h2>
          <p className="text-xs font-mono text-sec mt-1">
            Умная городская парковка & онлайн бронирование мест
          </p>
        </div>

        {/* Tab Switcher */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl surface-elevated mb-5">
          <button
            type="button"
            onClick={() => {
              setActiveTab('login')
              setErrorMsg(null)
            }}
            className={`py-2 rounded-lg text-xs font-semibold transition-all ${
              activeTab === 'login' ? 'btn-primary' : 'text-sec hover:text-current'
            }`}
          >
            Вход в систему
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('register')
              setErrorMsg(null)
            }}
            className={`py-2 rounded-lg text-xs font-semibold transition-all ${
              activeTab === 'register' ? 'btn-primary' : 'text-sec hover:text-current'
            }`}
          >
            Регистрация водителя
          </button>
        </div>

        {errorMsg && (
          <div className="mb-4 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs font-mono">
            {errorMsg}
          </div>
        )}

        {activeTab === 'login' ? (
          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div>
              <label className="block text-[11px] font-mono uppercase text-sec mb-1">
                Логин, Телефон или Госномер
              </label>
              <input
                type="text"
                value={loginVal}
                onChange={(e) => setLoginVal(e.target.value)}
                required
                className="w-full h-11 px-3 rounded-xl surface-elevated text-xs font-mono focus:outline-none focus:border-[#FF4F00]"
                placeholder="alex_driver или +7 (999) 000-00-00"
              />
            </div>
            <div>
              <label className="block text-[11px] font-mono uppercase text-sec mb-1">Пароль</label>
              <input
                type="password"
                value={passwordVal}
                onChange={(e) => setPasswordVal(e.target.value)}
                required
                className="w-full h-11 px-3 rounded-xl surface-elevated text-xs font-mono focus:outline-none focus:border-[#FF4F00]"
                placeholder="••••••••"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 px-4 rounded-xl bg-accent-orange text-white font-display font-bold text-sm shadow-sm transition-transform active:scale-98"
            >
              {loading ? 'Проверка...' : 'Войти в Parkix'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleRegisterSubmit} className="space-y-3.5">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-mono uppercase text-sec mb-1">
                  Имя и Фамилия
                </label>
                <input
                  type="text"
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  required
                  className="w-full h-10 px-3 rounded-xl surface-elevated text-xs focus:outline-none focus:border-[#FF4F00]"
                  placeholder="Алексей Морозов"
                />
              </div>
              <div>
                <label className="block text-[11px] font-mono uppercase text-sec mb-1">
                  Логин
                </label>
                <input
                  type="text"
                  value={regLogin}
                  onChange={(e) => setRegLogin(e.target.value.toLowerCase().replace(/[^a-z0-9_.-]/g, ''))}
                  required
                  minLength={3}
                  maxLength={30}
                  className="w-full h-10 px-3 rounded-xl surface-elevated text-xs font-mono focus:outline-none focus:border-[#FF4F00]"
                  placeholder="alex_driver"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-mono uppercase text-sec mb-1">Телефон</label>
                <input
                  type="text"
                  value={regPhone}
                  onChange={(e) => setRegPhone(e.target.value)}
                  required
                  className="w-full h-10 px-3 rounded-xl surface-elevated text-xs font-mono focus:outline-none focus:border-[#FF4F00]"
                  placeholder="+7 (999) 000-00-00"
                />
              </div>
              <div>
                <label className="block text-[11px] font-mono uppercase text-sec mb-1">
                  Госномер автомобиля
                </label>
                <input
                  type="text"
                  value={regPlate}
                  onChange={(e) => setRegPlate(formatGostPlate(e.target.value))}
                  required
                  maxLength={14}
                  className="w-full h-10 px-3 rounded-xl surface-elevated text-xs font-mono uppercase focus:outline-none focus:border-[#FF4F00]"
                  placeholder="А 777 АА 97"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-mono uppercase text-sec mb-1">Город</label>
                <select
                  value={regCity}
                  onChange={(e) => setRegCity(e.target.value as CityCode)}
                  className="w-full h-10 px-3 rounded-xl surface-elevated text-xs font-mono focus:outline-none"
                >
                  <option value="moscow">Москва (8 БЦ)</option>
                  <option value="spb">Санкт-Петербург (6 БЦ)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-mono uppercase text-sec mb-1">Пароль</label>
                <input
                  type="password"
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  required
                  className="w-full h-10 px-3 rounded-xl surface-elevated text-xs font-mono focus:outline-none focus:border-[#FF4F00]"
                  placeholder="••••••••"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 px-4 rounded-xl bg-accent-orange text-white font-display font-bold text-sm shadow-sm transition-transform active:scale-98"
            >
              {loading ? 'Создание аккаунта...' : 'Зарегистрироваться'}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
