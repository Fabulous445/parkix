import React from 'react'

interface MobileDrawerProps {
  isOpen: boolean
  walletBalance: number
  passesCount: number
  isAuthenticated: boolean
  onClose: () => void
  onOpenProfile: () => void
  onOpenAuth: () => void
  onScrollTo: (sectionId: string) => void
}

export const MobileDrawer: React.FC<MobileDrawerProps> = ({
  isOpen,
  walletBalance,
  passesCount,
  isAuthenticated,
  onClose,
  onOpenProfile,
  onOpenAuth,
  onScrollTo,
}) => {
  if (!isOpen) return null

  return (
    <div
      id="mobileNavDrawer"
      className="lg:hidden border-t px-4 pt-3 pb-6 space-y-2"
      style={{ backgroundColor: 'var(--bg-surface)' }}
    >
      {isAuthenticated ? (
        <button
          onClick={() => {
            onOpenProfile()
            onClose()
          }}
          className="w-full text-left px-4 py-3 rounded-xl surface-elevated text-sm font-semibold flex items-center justify-between border border-[#FF4F00]/40 cursor-pointer"
        >
          <span>Профиль, Город и Parkix Pay</span>
          <span className="font-mono text-xs text-[#FF4F00] font-bold">
            {walletBalance.toLocaleString('ru-RU')} ₽
          </span>
        </button>
      ) : (
        <button
          onClick={() => {
            onOpenAuth()
            onClose()
          }}
          className="w-full text-left px-4 py-3 rounded-xl bg-accent-orange text-white text-sm font-semibold flex items-center justify-between cursor-pointer"
        >
          <span>Войти в личный кабинет Parkix</span>
          <span className="font-mono text-xs font-bold">→</span>
        </button>
      )}

      <button
        onClick={() => {
          onScrollTo('blueprint-section')
          onClose()
        }}
        className="w-full text-left px-4 py-3 rounded-xl surface-elevated text-sm font-medium flex items-center justify-between"
      >
        <span>1. Инженерная схема и маршрут</span>
        <span className="font-mono text-xs accent-orange">20 боксов</span>
      </button>

      <button
        onClick={() => {
          onScrollTo('calculator-section')
          onClose()
        }}
        className="w-full text-left px-4 py-3 rounded-xl surface-elevated text-sm font-medium flex items-center justify-between"
      >
        <span>2. Калькулятор и госномер</span>
        <span className="font-mono text-xs text-sec">Онлайн</span>
      </button>

      <button
        onClick={() => {
          onScrollTo('my-passes')
          onClose()
        }}
        className="w-full text-left px-4 py-3 rounded-xl surface-elevated text-sm font-medium"
      >
        3. Мои пропуска и шлагбаум
      </button>

      <button
        onClick={() => {
          onScrollTo('tariffs-section')
          onClose()
        }}
        className="w-full text-left px-4 py-3 rounded-xl surface-elevated text-sm font-medium"
      >
        4. Тарифные планы
      </button>
    </div>
  )
}
