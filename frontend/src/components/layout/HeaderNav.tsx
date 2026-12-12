import React from 'react'
import type { CityCode, DriverProfile } from '../../types/parking'

interface HeaderNavProps {
  city: CityCode
  userProfile: DriverProfile
  passesCount: number
  theme: 'dark' | 'light'
  isAuthenticated: boolean
  onToggleTheme: () => void
  onOpenProfile: () => void
  onOpenAuth: () => void
  onToggleMobileDrawer: () => void
  onScrollTo: (sectionId: string) => void
}

export const HeaderNav: React.FC<HeaderNavProps> = ({
  city,
  userProfile,
  passesCount,
  theme,
  isAuthenticated,
  onToggleTheme,
  onOpenProfile,
  onOpenAuth,
  onToggleMobileDrawer,
  onScrollTo,
}) => {
  const getInitials = (name: string) => {
    const parts = (name || 'Водитель').trim().split(/\s+/)
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase()
    return parts[0].slice(0, 2).toUpperCase()
  }

  const formatShortName = (name: string) => {
    const parts = (name || 'Водитель').trim().split(/\s+/)
    if (parts.length >= 2) return `${parts[0][0]}. ${parts[1]}`
    return parts[0]
  }

  const isMsk = city === 'moscow'

  return (
    <header className="sticky top-0 z-40 surface-glass">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-16 sm:h-20 flex items-center justify-between gap-3 min-w-0">
        {/* Brand Identity + Read-Only City Status Badge */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-3 group focus:outline-none min-w-0">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center border border-current shrink-0 transition-transform duration-300 group-hover:scale-105"
              style={{ backgroundColor: 'var(--bg-elevated)' }}
            >
              <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <path d="M5 20V4h8.5a4.5 4.5 0 0 1 0 9H5" strokeLinecap="square" />
                <rect x="15" y="15" width="5" height="5" fill="#FF4F00" stroke="none" />
              </svg>
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-display font-bold text-xl tracking-tight">PARKIX</span>
                <span
                  onClick={(e) => {
                    e.preventDefault()
                    onOpenProfile()
                  }}
                  title="Смена города выполняется в Профиле пользователя"
                  className="text-[10px] font-mono uppercase px-2 py-0.5 rounded border font-semibold text-[#FF4F00] cursor-pointer whitespace-nowrap"
                  style={{ backgroundColor: 'var(--bg-elevated)' }}
                >
                  {isMsk ? 'МОСКВА' : 'САНКТ-ПЕТЕРБУРГ'}
                </span>
              </div>
              <p className="text-[11px] text-mut hidden xl:block truncate">
                Инженерная сеть автоматизированных паркингов
              </p>
            </div>
          </div>
        </div>

        {/* Desktop Navigation */}
        <nav className="hidden lg:flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onScrollTo('blueprint-section')}
            className="px-3 py-2 rounded-lg text-sm font-medium text-sec hover:text-current transition-colors"
          >
            Схема и маршрут
          </button>
          <button
            type="button"
            onClick={() => onScrollTo('calculator-section')}
            className="px-3 py-2 rounded-lg text-sm font-medium text-sec hover:text-current transition-colors"
          >
            Калькулятор
          </button>
          <button
            type="button"
            onClick={() => onScrollTo('my-passes')}
            className="px-3 py-2 rounded-lg text-sm font-medium text-sec hover:text-current transition-colors"
          >
            Пропуска
          </button>
          <button
            type="button"
            onClick={() => onScrollTo('tariffs-section')}
            className="px-3 py-2 rounded-lg text-sm font-medium text-sec hover:text-current transition-colors"
          >
            Тарифы
          </button>
        </nav>

        {/* Right Controls: User Profile Button / Login Button + Theme Toggle + Mobile Menu */}
        <div className="flex items-center gap-2 shrink-0">
          {isAuthenticated ? (
            /* User Profile & Wallet Trigger Button */
            <button
              type="button"
              onClick={onOpenProfile}
              className="surface-elevated px-2.5 sm:px-3 py-1.5 rounded-xl flex items-center gap-2.5 hover:border-[#FF4F00] transition-all focus:outline-none cursor-pointer"
              title="Личный кабинет, выбор города, Мой гараж и кошелёк Parkix Pay"
            >
              <div className="w-7 h-7 rounded-lg bg-accent-orange text-white font-mono text-xs font-bold flex items-center justify-center shrink-0">
                {getInitials(userProfile.name)}
              </div>
              <div className="text-left hidden sm:block leading-tight min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-semibold truncate max-w-[100px]">
                    {formatShortName(userProfile.name)}
                  </span>
                  <span className="w-1.5 h-1.5 rounded-full bg-[#10B981] shrink-0" title="Профиль активен"></span>
                </div>
                <div className="text-[10px] font-mono text-[#FF4F00] font-semibold whitespace-nowrap">
                  {userProfile.walletBalance.toLocaleString('ru-RU')} ₽
                </div>
              </div>
            </button>
          ) : (
            /* Guest Login Button */
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-3.5 py-1.5 rounded-xl bg-accent-orange text-white text-xs font-semibold hover:opacity-95 transition-all flex items-center gap-1.5 cursor-pointer shadow-sm"
              title="Войти в личный кабинет Parkix"
            >
              <span>Войти</span>
            </button>
          )}

          {/* Theme Switcher Button */}
          <button
            type="button"
            onClick={onToggleTheme}
            title={`Переключить тему (${theme === 'dark' ? 'Светлая' : 'Тёмная'})`}
            className="surface-elevated px-2.5 py-2 rounded-xl text-xs font-mono font-medium flex items-center gap-1.5 hover:border-current focus:outline-none"
          >
            {theme === 'dark' ? (
              <svg className="w-4 h-4 text-[#FF4F00]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
              </svg>
            ) : (
              <svg className="w-4 h-4 text-[#FF4F00]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="5" />
                <line x1="12" y1="1" x2="12" y2="3" />
                <line x1="12" y1="21" x2="12" y2="23" />
                <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
                <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
                <line x1="1" y1="12" x2="3" y2="12" />
                <line x1="21" y1="12" x2="23" y2="12" />
              </svg>
            )}
            <span className="hidden xl:inline">{theme === 'dark' ? 'Тёмная' : 'Светлая'}</span>
          </button>

          {/* Mobile Burger Button */}
          <button
            type="button"
            onClick={onToggleMobileDrawer}
            aria-label="Меню"
            className="lg:hidden surface-elevated p-2.5 rounded-xl"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          </button>
        </div>
      </div>
    </header>
  )
}
