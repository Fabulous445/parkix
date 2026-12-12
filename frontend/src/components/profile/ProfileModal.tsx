import React, { useState } from 'react'
import type { CityCode, DriverProfile, UserCar } from '../../types/parking'
import { formatGostPlate } from '../../utils/plateFormatter'

interface ProfileModalProps {
  isOpen: boolean
  profile: DriverProfile
  city: CityCode
  garage: UserCar[]
  isWalletLoading?: boolean
  isGarageLoading?: boolean
  onClose: () => void
  onCityChange: (city: CityCode) => void
  onTopUpWallet: (amount: number) => void
  onAddCar: (plate: string, model: string, vehClass: 'sedan' | 'suv' | 'ev') => void
  onDeleteCar: (carId: string) => void
  onSelectCar: (carId: string) => void
  onLogout: () => void
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  isOpen,
  profile,
  city,
  garage,
  isWalletLoading,
  isGarageLoading,
  onClose,
  onCityChange,
  onTopUpWallet,
  onAddCar,
  onDeleteCar,
  onSelectCar,
  onLogout,
}) => {
  const [newPlate, setNewPlate] = useState('')
  const [newModel, setNewModel] = useState('')
  const [newClass, setNewClass] = useState<'sedan' | 'suv' | 'ev'>('sedan')
  const [anprAutoOpen, setAnprAutoOpen] = useState(true)
  const [edoDiadoc, setEdoDiadoc] = useState(true)

  if (!isOpen) return null

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!newPlate.trim()) return
    onAddCar(formatGostPlate(newPlate.trim()), newModel.trim() || 'Автомобиль', newClass)
    setNewPlate('')
    setNewModel('')
  }

  return (
    <div
      id="profileModal"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="surface-card rounded-2xl max-w-2xl w-full p-6 shadow-2xl border my-8"
        style={{ borderColor: 'var(--border-strong)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-4 mb-5 border-b">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-accent-orange text-white font-mono font-bold text-sm flex items-center justify-center">
              {profile.name ? profile.name.slice(0, 2).toUpperCase() : 'АВ'}
            </div>
            <div>
              <h3 className="font-display font-bold text-lg">{profile.name}</h3>
              <p className="font-mono text-xs text-sec">
                {profile.phone} • {profile.email}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg surface-elevated flex items-center justify-center hover:border-current"
          >
            ✕
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
          {/* Left Column: City Selection & Parkix Pay */}
          <div className="md:col-span-5 min-w-0 space-y-4">
            {/* Exclusive City Selector */}
            <div
              className="surface-elevated rounded-xl p-4 border-2"
              style={{ borderColor: 'var(--accent-primary)' }}
            >
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-[10px] font-mono uppercase text-[#FF4F00] font-bold">
                  Город обслуживания
                </label>
                <span className="text-[9px] font-mono text-sec">Загрузка БЦ</span>
              </div>
              <p className="text-[11px] text-sec mb-2.5 leading-snug">
                Выбор города определяет доступные парковочные комплексы, тарифы и регион ANPR:
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onCityChange('moscow')}
                  className={`py-2.5 px-2 rounded-lg text-xs font-mono font-semibold truncate transition-all ${
                    city === 'moscow'
                      ? 'btn-primary'
                      : 'surface-card text-sec hover:text-current'
                  }`}
                >
                  Москва (8)
                </button>
                <button
                  type="button"
                  onClick={() => onCityChange('spb')}
                  className={`py-2.5 px-2 rounded-lg text-xs font-mono font-semibold truncate transition-all ${
                    city === 'spb'
                      ? 'btn-primary'
                      : 'surface-card text-sec hover:text-current'
                  }`}
                >
                  СПб (6)
                </button>
              </div>
            </div>

            {/* Wallet Card */}
            <div
              className="surface-elevated rounded-xl p-4 border"
              style={{ borderColor: 'var(--border-strong)' }}
            >
              <div className="flex items-center justify-between text-[10px] font-mono uppercase text-sec mb-1">
                <span>БАЛАНС PARKIX PAY</span>
                <span className="text-[#10B981]">● АВТОСПИСАНИЕ</span>
              </div>
              <div id="profileWalletBalance" className="font-display font-bold text-3xl mb-3">
                {profile.walletBalance.toLocaleString('ru-RU')} ₽
              </div>
              <div className="text-[10px] font-mono uppercase text-mut mb-2">
                Быстрое пополнение по СБП:
              </div>
              <div className="grid grid-cols-3 gap-1.5 font-mono text-xs">
                <button
                  type="button"
                  disabled={isWalletLoading}
                  onClick={() => onTopUpWallet(1000)}
                  className="py-2 rounded-lg surface-card hover:border-[#FF4F00] font-semibold disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  {isWalletLoading ? '...' : '+1 000 ₽'}
                </button>
                <button
                  type="button"
                  disabled={isWalletLoading}
                  onClick={() => onTopUpWallet(3000)}
                  className="py-2 rounded-lg surface-card hover:border-[#FF4F00] font-semibold disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  {isWalletLoading ? '...' : '+3 000 ₽'}
                </button>
                <button
                  type="button"
                  disabled={isWalletLoading}
                  onClick={() => onTopUpWallet(5000)}
                  className="py-2 rounded-lg bg-accent-orange text-white font-semibold disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  {isWalletLoading ? '...' : '+5 000 ₽'}
                </button>
              </div>
            </div>

            {/* Automation Preferences */}
            <div className="surface-elevated rounded-xl p-4 space-y-2.5 text-xs">
              <div className="text-[10px] font-mono uppercase text-sec">Настройки автодопуска</div>
              <label className="flex items-center justify-between cursor-pointer">
                <span className="text-sec">Автооткрытие по госномеру</span>
                <input
                  type="checkbox"
                  checked={anprAutoOpen}
                  onChange={(e) => setAnprAutoOpen(e.target.checked)}
                  className="w-4 h-4 accent-[#FF4F00]"
                />
              </label>
              <label className="flex items-center justify-between cursor-pointer">
                <span className="text-sec">Акты УПД в Диадок (ЭДО)</span>
                <input
                  type="checkbox"
                  checked={edoDiadoc}
                  onChange={(e) => setEdoDiadoc(e.target.checked)}
                  className="w-4 h-4 accent-[#FF4F00]"
                />
              </label>
            </div>
          </div>

          {/* Right Column: My Garage */}
          <div className="md:col-span-7 min-w-0 flex flex-col justify-between space-y-4">
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-mono uppercase font-bold">
                  Мой гараж автомобилей (Профиль для ANPR)
                </span>
                <span id="profileGarageCounter" className="text-[11px] font-mono text-sec">
                  {garage.length} авто
                </span>
              </div>
              <div id="profileGarageList" className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {garage.map((car) => (
                  <div
                    key={car.id}
                    className="p-3 rounded-xl surface-elevated flex items-center justify-between gap-3 border border-transparent hover:border-current"
                  >
                    <div
                      className="min-w-0 flex-1 cursor-pointer"
                      onClick={() => {
                        onSelectCar(car.id)
                        onClose()
                      }}
                    >
                      <div className="flex items-center gap-2">
                        <strong className="font-mono text-xs">{formatGostPlate(car.plate)}</strong>
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded surface-card text-sec">
                          {car.vehClass.toUpperCase()}
                        </span>
                      </div>
                      <p className="text-xs text-sec truncate">{car.model}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectCar(car.id)
                          onClose()
                        }}
                        className="text-xs text-[#FF4F00] font-mono hover:underline"
                      >
                        Выбрать
                      </button>
                      {garage.length > 1 && (
                        <button
                          type="button"
                          disabled={isGarageLoading}
                          onClick={() => onDeleteCar(car.id)}
                          className="text-xs text-red-400 font-mono hover:underline ml-2 disabled:opacity-50 cursor-pointer"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Add New Vehicle Form */}
            <form onSubmit={handleAddSubmit} className="surface-elevated rounded-xl p-4 border-t space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase text-sec font-semibold">
                  Добавить автомобиль в гараж
                </span>
                <span className="text-[10px] font-mono text-[#FF4F00]">Реестр авто</span>
              </div>

              {/* Generous inputs with visible labels */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] font-mono uppercase text-sec mb-1">
                    Госномер (РФ ГОСТ)
                  </label>
                  <input
                    type="text"
                    placeholder="О 888 ОО 178"
                    value={newPlate}
                    onChange={(e) => setNewPlate(formatGostPlate(e.target.value))}
                    maxLength={14}
                    required
                    className="w-full h-10 px-3 rounded-lg surface-card font-mono font-bold uppercase text-xs focus:outline-none focus:border-[#FF4F00]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-mono uppercase text-sec mb-1">
                    Марка и модель
                  </label>
                  <input
                    type="text"
                    placeholder="Porsche Taycan 4S"
                    value={newModel}
                    onChange={(e) => setNewModel(e.target.value)}
                    required
                    className="w-full h-10 px-3 rounded-lg surface-card text-xs focus:outline-none focus:border-[#FF4F00]"
                  />
                </div>
              </div>

              {/* Styled Vehicle Class Switcher (No unstyled OS select) */}
              <div>
                <label className="block text-[10px] font-mono uppercase text-sec mb-1">
                  Габарит ТС
                </label>
                <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl surface-card">
                  <button
                    type="button"
                    onClick={() => setNewClass('sedan')}
                    className={`py-1.5 px-2 rounded-lg text-xs font-semibold font-mono transition-all cursor-pointer ${
                      newClass === 'sedan' ? 'btn-primary' : 'surface-elevated text-sec hover:text-current'
                    }`}
                  >
                    Седан
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewClass('suv')}
                    className={`py-1.5 px-2 rounded-lg text-xs font-semibold font-mono transition-all cursor-pointer ${
                      newClass === 'suv' ? 'btn-primary' : 'surface-elevated text-sec hover:text-current'
                    }`}
                  >
                    SUV XXL
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewClass('ev')}
                    className={`py-1.5 px-2 rounded-lg text-xs font-semibold font-mono transition-all cursor-pointer ${
                      newClass === 'ev' ? 'btn-primary' : 'surface-elevated text-sec hover:text-current'
                    }`}
                  >
                    EV
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isGarageLoading}
                className="w-full py-2.5 px-3 rounded-xl bg-accent-orange text-white text-xs font-semibold font-mono cursor-pointer transition-transform active:scale-98 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isGarageLoading ? 'Добавление в гараж...' : '+ Добавить автомобиль в гараж'}
              </button>
            </form>
          </div>
        </div>

        <div className="pt-4 mt-5 border-t flex justify-between items-center">
          <button
            type="button"
            onClick={onLogout}
            className="text-xs font-mono text-red-400 hover:underline"
          >
            Выйти из учётной записи
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl surface-elevated text-xs font-mono font-semibold"
          >
            Закрыть
          </button>
        </div>
      </div>
    </div>
  )
}
