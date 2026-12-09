import React, { useState, useEffect } from 'react'
import type { HubData, ParkingBay, TariffType, VehicleClass, UserCar } from '../../types/parking'
import { GostPlateInput } from './GostPlateInput'

interface BookingCalculatorProps {
  hubs: HubData[]
  currentHub: HubData
  selectedBay?: ParkingBay
  garageCars: UserCar[]
  walletBalance: number
  tariff?: TariffType
  isLoading?: boolean
  isAuthenticated?: boolean
  isBlueprintError?: boolean
  onOpenAuth?: () => void
  onTariffChange?: (t: TariffType) => void
  onSelectHub: (hubId: string) => void
  onVehicleClassChange: (vc: VehicleClass) => void
  onOpenGarage: () => void
  onCompleteBooking: (bookingData: {
    hubId: string
    slotCode: string
    tariff: TariffType
    duration: number
    vehiclePlate: string
    addons: { evCharge: boolean; wash: boolean; valet: boolean }
    promoCode: string
    totalPrice: number
    paymentMethod: 'wallet'
  }) => void
}

export const BookingCalculator: React.FC<BookingCalculatorProps> = ({
  hubs,
  currentHub,
  selectedBay,
  garageCars,
  walletBalance: _walletBalance,
  tariff: propTariff,
  isLoading,
  isAuthenticated,
  isBlueprintError,
  onOpenAuth,
  onTariffChange: propOnTariffChange,
  onSelectHub,
  onVehicleClassChange,
  onOpenGarage,
  onCompleteBooking,
}) => {
  const [internalTariff, setInternalTariff] = useState<TariffType>('hourly')
  const tariff = propTariff ?? internalTariff

  const handleTariffChange = (newTariff: TariffType) => {
    if (propOnTariffChange) {
      propOnTariffChange(newTariff)
    } else {
      setInternalTariff(newTariff)
    }
    if (newTariff === 'hourly') {
      setDuration(4)
    } else if (newTariff === 'daily') {
      setDuration(2)
    } else {
      setDuration(1)
    }
  }

  const [duration, setDuration] = useState<number>(4)
  const [vehicleClass, setVehicleClass] = useState<VehicleClass>('sedan')
  const [plate, setPlate] = useState<string>('А 777 МР 97')
  const [evCharge, setEvCharge] = useState<boolean>(false)
  const [carWash, setCarWash] = useState<boolean>(false)
  const [valet, setValet] = useState<boolean>(false)
  const [promoCode, setPromoCode] = useState<string>('')
  const [promoApplied, setPromoApplied] = useState<{ code: string; percent: number } | null>(null)
  const [promoError, setPromoError] = useState<string | null>(null)
  const paymentMethod = 'wallet' as const

  // One-time 8% discount for first booking
  const [isFirstBooking, setIsFirstBooking] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false
    return localStorage.getItem('parkix:first_booking_used') !== 'true'
  })

  // Synchronize duration limits when tariff changes externally
  useEffect(() => {
    if (propTariff === 'hourly') {
      setDuration((prev) => (prev > 24 ? 4 : prev))
    } else if (propTariff === 'daily') {
      setDuration((prev) => (prev > 14 ? 1 : prev))
    } else if (propTariff === 'monthly') {
      setDuration((prev) => (prev > 12 ? 1 : prev))
    }
  }, [propTariff])

  // Hub Dropdown state
  const [isHubDropdownOpen, setIsHubDropdownOpen] = useState(false)
  const [hubSearchQuery, setHubSearchQuery] = useState('')

  const filteredHubs = hubs.filter(
    (h) =>
      h.name.toLowerCase().includes(hubSearchQuery.toLowerCase()) ||
      h.district.toLowerCase().includes(hubSearchQuery.toLowerCase()) ||
      h.address.toLowerCase().includes(hubSearchQuery.toLowerCase())
  )

  const handleApplyPromo = (code: string) => {
    const clean = code.trim().toUpperCase()
    if (clean === 'PARK15') {
      setPromoApplied({ code: 'PARK15', percent: 15 })
      setPromoError(null)
    } else if (!clean) {
      setPromoApplied(null)
      setPromoError(null)
    } else {
      setPromoApplied(null)
      setPromoError('Неверный промокод')
    }
  }

  // Calculate pricing
  let calculatedBase = 0
  if (tariff === 'hourly') {
    calculatedBase = currentHub.hourlyRate * duration
    if (duration >= 12) calculatedBase *= 0.85
    else if (duration >= 6) calculatedBase *= 0.90
  } else if (tariff === 'daily') {
    calculatedBase = currentHub.dailyRate * duration
    if (duration >= 7) calculatedBase *= 0.80
  } else {
    calculatedBase = currentHub.monthlyRate * duration
    if (duration >= 12) calculatedBase *= 0.80
    else if (duration >= 6) calculatedBase *= 0.90
  }
  const rawBase = Math.round(calculatedBase)

  const addonsTotal =
    (evCharge ? 450 : 0) + (carWash ? 950 : 0) + (valet ? 1200 : 0)
  const subtotal = rawBase + addonsTotal

  const promoDiscount = promoApplied
    ? Math.round((subtotal * promoApplied.percent) / 100)
    : 0

  const firstBookingDiscount = isFirstBooking
    ? Math.round(subtotal * 0.08)
    : 0

  const finalTotal = Math.max(0, subtotal - promoDiscount - firstBookingDiscount)

  const maxDuration = tariff === 'hourly' ? 24 : tariff === 'daily' ? 14 : 12

  const isSlotUnavailable = Boolean(isBlueprintError || !selectedBay || !selectedBay.roomId)

  const handleStepDuration = (delta: number) => {
    setDuration((prev) => Math.max(1, Math.min(maxDuration, prev + delta)))
  }

  const handleSubmit = () => {
    if (isLoading || isSlotUnavailable) return

    if (isAuthenticated === false && onOpenAuth) {
      onOpenAuth()
      return
    }

    if (!selectedBay) return

    // Mark first booking as used once submitted
    if (isFirstBooking) {
      localStorage.setItem('parkix:first_booking_used', 'true')
      setIsFirstBooking(false)
    }

    onCompleteBooking({
      hubId: currentHub.id,
      slotCode: selectedBay.code,
      tariff,
      duration,
      vehiclePlate: plate,
      addons: { evCharge, wash: carWash, valet },
      promoCode: promoApplied?.code || '',
      totalPrice: finalTotal,
      paymentMethod,
    })
  }

  const durationUnitLabel =
    tariff === 'hourly' ? 'ч' : tariff === 'daily' ? 'сут' : 'мес'

  return (
    <div
      id="calculator-section"
      className="surface-card rounded-2xl p-5 sm:p-6 lg:sticky lg:top-24 overflow-hidden"
    >
      <div className="flex items-center justify-between gap-2 pb-4 mb-5 border-b min-w-0">
        <div className="min-w-0">
          <span className="text-[11px] font-mono uppercase accent-orange block">
            ТЕРМИНАЛ ОФОРМЛЕНИЯ
          </span>
          <h3 className="font-display font-bold text-lg sm:text-xl truncate">
            Параметры аренды и пропуск
          </h3>
        </div>
        <span
          id="calcActiveSlotBadge"
          className={`px-3 py-1 rounded-lg surface-elevated font-mono font-bold text-sm shrink-0 ${selectedBay ? 'text-[#FF4F00]' : 'text-sec'}`}
        >
          {selectedBay?.code || 'Не выбран'}
        </span>
      </div>

      {/* Hub Selector Bar with Dropdown */}
      <div className="mb-5 relative">
        <label className="block text-[11px] font-mono uppercase text-sec mb-2">
          01 / Парковочный комплекс
        </label>
        <button
          type="button"
          onClick={() => setIsHubDropdownOpen((o) => !o)}
          className="w-full h-11 px-3 rounded-xl surface-elevated text-left flex items-center justify-between gap-2 hover:border-current overflow-hidden cursor-pointer"
        >
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#FF4F00]/15 text-[#FF4F00] font-bold shrink-0">
                HUB
              </span>
              <span className="text-xs sm:text-sm font-semibold truncate">{currentHub.name}</span>
            </div>
            <div className="text-[10px] font-mono text-sec truncate">
              {currentHub.district} • {currentHub.hourlyRate} ₽/ч
            </div>
          </div>
          <span className="text-sec text-xs">▼</span>
        </button>

        {isHubDropdownOpen && (
          <div
            className="absolute left-0 right-0 top-full mt-2 z-50 surface-card rounded-2xl shadow-2xl border overflow-hidden"
            style={{ borderColor: 'var(--border-strong)' }}
          >
            <div className="p-3 border-b" style={{ backgroundColor: 'var(--bg-elevated)' }}>
              <input
                type="text"
                value={hubSearchQuery}
                onChange={(e) => setHubSearchQuery(e.target.value)}
                placeholder="Поиск БЦ или района..."
                className="w-full h-9 px-3 rounded-lg surface-card text-xs font-mono focus:outline-none focus:border-[#FF4F00]"
              />
            </div>
            <div className="hub-dropdown-list max-h-56 overflow-y-auto">
              {filteredHubs.map((h, idx) => (
                <div
                  key={h.id}
                  onClick={() => {
                    onSelectHub(h.id)
                    setIsHubDropdownOpen(false)
                  }}
                  className={`p-3 border-b hover:bg-[#FF4F00]/10 cursor-pointer flex items-center justify-between gap-2 text-xs font-mono ${
                    h.id === currentHub.id ? 'bg-[#FF4F00]/15 font-bold' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] text-sec">{idx + 1}.</span>
                      <strong className="truncate font-sans">{h.name}</strong>
                    </div>
                    <span className="text-[10px] text-sec truncate block">
                      {h.district} • {h.address}
                    </span>
                  </div>
                  <span className="text-[11px] text-[#FF4F00] shrink-0 font-bold">
                    {h.hourlyRate} ₽/ч
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Vehicle Class Selector */}
      <div className="mb-5">
        <label className="block text-[11px] font-mono uppercase text-sec mb-2">
          02 / Габарит ТС
        </label>
        <div className="grid grid-cols-3 gap-1 p-1 h-11 rounded-xl surface-elevated">
          <button
            type="button"
            onClick={() => {
              setVehicleClass('sedan')
              onVehicleClassChange('sedan')
            }}
            className={`h-full rounded-lg text-xs font-semibold transition-all truncate px-1 cursor-pointer ${
              vehicleClass === 'sedan' ? 'btn-primary' : 'text-sec hover:text-current'
            }`}
          >
            Седан
          </button>
          <button
            type="button"
            onClick={() => {
              setVehicleClass('suv')
              onVehicleClassChange('suv')
            }}
            className={`h-full rounded-lg text-xs font-semibold transition-all truncate px-1 cursor-pointer ${
              vehicleClass === 'suv' ? 'btn-primary' : 'text-sec hover:text-current'
            }`}
          >
            SUV XXL
          </button>
          <button
            type="button"
            onClick={() => {
              setVehicleClass('ev')
              onVehicleClassChange('ev')
            }}
            className={`h-full rounded-lg text-xs font-semibold transition-all truncate px-1 cursor-pointer ${
              vehicleClass === 'ev' ? 'btn-primary' : 'text-sec hover:text-current'
            }`}
          >
            EV
          </button>
        </div>
      </div>

      {/* Tariff Mode Switcher */}
      <div className="mb-5">
        <label className="block text-[11px] font-mono uppercase text-sec mb-2">
          03 / Тарифная сетка
        </label>
        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl surface-elevated">
          <button
            type="button"
            onClick={() => handleTariffChange('hourly')}
            className={`calc-tariff-btn py-2 px-1 rounded-lg text-xs font-semibold transition-all truncate cursor-pointer ${
              tariff === 'hourly' ? 'btn-primary' : 'text-sec hover:text-current'
            }`}
          >
            Почасовой
          </button>
          <button
            type="button"
            onClick={() => handleTariffChange('daily')}
            className={`calc-tariff-btn py-2 px-1 rounded-lg text-xs font-semibold transition-all truncate cursor-pointer ${
              tariff === 'daily' ? 'btn-primary' : 'text-sec hover:text-current'
            }`}
          >
            Сутки
          </button>
          <button
            type="button"
            onClick={() => handleTariffChange('monthly')}
            className={`calc-tariff-btn py-2 px-1 rounded-lg text-xs font-semibold transition-all truncate cursor-pointer ${
              tariff === 'monthly' ? 'btn-primary' : 'text-sec hover:text-current'
            }`}
          >
            Месяц
          </button>
        </div>
      </div>

      {/* Duration Slider + Stepper */}
      <div className="mb-5 surface-elevated p-4 rounded-xl">
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className="text-xs text-sec truncate">
            {tariff === 'hourly'
              ? 'Длительность сессии:'
              : tariff === 'daily'
              ? 'Срок действия:'
              : 'Срок действия абонемента:'}
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleStepDuration(-1)}
              className="w-7 h-7 rounded-lg surface-card font-mono font-bold text-sm flex items-center justify-center hover:border-current cursor-pointer"
            >
              −
            </button>
            <span className="font-mono font-bold text-sm sm:text-base min-w-[70px] text-center">
              {duration} {durationUnitLabel}
            </span>
            <button
              type="button"
              onClick={() => handleStepDuration(1)}
              className="w-7 h-7 rounded-lg surface-card font-mono font-bold text-sm flex items-center justify-center hover:border-current cursor-pointer"
            >
              +
            </button>
          </div>
        </div>
        <input
          type="range"
          min="1"
          max={maxDuration}
          value={duration}
          onChange={(e) => setDuration(Number(e.target.value))}
          className="arch-slider my-1 w-full cursor-pointer"
        />
        <div className="flex justify-between text-[10px] font-mono text-mut mt-1">
          {tariff === 'hourly' && (
            <>
              <span>1 ч</span>
              <span>6 ч (-10%)</span>
              <span>12 ч (-15%)</span>
              <span>24 ч</span>
            </>
          )}
          {tariff === 'daily' && (
            <>
              <span>1 сут</span>
              <span>3 сут</span>
              <span>7 сут (-20%)</span>
              <span>14 сут</span>
            </>
          )}
          {tariff === 'monthly' && (
            <>
              <span>1 мес</span>
              <span>3 мес</span>
              <span>6 мес (-10%)</span>
              <span>12 мес (-20%)</span>
            </>
          )}
        </div>
      </div>

      {/* Service Add-ons */}
      <div className="mb-5">
        <label className="block text-[11px] font-mono uppercase text-sec mb-2">
          Дополнительные сервисы на слоте
        </label>
        <div className="space-y-2">
          <label className="flex items-center justify-between gap-2 p-3 rounded-xl surface-elevated cursor-pointer hover:border-current transition-colors min-w-0">
            <div className="flex items-center gap-3 min-w-0">
              <input
                type="checkbox"
                checked={evCharge}
                onChange={(e) => setEvCharge(e.target.checked)}
                className="w-4 h-4 accent-[#FF4F00] rounded cursor-pointer shrink-0"
              />
              <div className="min-w-0">
                <span className="text-xs font-medium block truncate">
                  Сессия зарядки EV (22 кВт Type 2)
                </span>
                <span className="text-[10px] text-mut block truncate">Буфер до 60 кВт·ч</span>
              </div>
            </div>
            <span className="font-mono text-xs font-semibold shrink-0">+450 ₽</span>
          </label>
          <label className="flex items-center justify-between gap-2 p-3 rounded-xl surface-elevated cursor-pointer hover:border-current transition-colors min-w-0">
            <div className="flex items-center gap-3 min-w-0">
              <input
                type="checkbox"
                checked={carWash}
                onChange={(e) => setCarWash(e.target.checked)}
                className="w-4 h-4 accent-[#FF4F00] rounded cursor-pointer shrink-0"
              />
              <div className="min-w-0">
                <span className="text-xs font-medium block truncate">
                  Детейлинг-мойка на паркинге
                </span>
                <span className="text-[10px] text-mut block truncate">
                  Без перемещения автомобиля
                </span>
              </div>
            </div>
            <span className="font-mono text-xs font-semibold shrink-0">+950 ₽</span>
          </label>
          <label className="flex items-center justify-between gap-2 p-3 rounded-xl surface-elevated cursor-pointer hover:border-current transition-colors min-w-0">
            <div className="flex items-center gap-3 min-w-0">
              <input
                type="checkbox"
                checked={valet}
                onChange={(e) => setValet(e.target.checked)}
                className="w-4 h-4 accent-[#FF4F00] rounded cursor-pointer shrink-0"
              />
              <div className="min-w-0">
                <span className="text-xs font-medium block truncate">
                  Valet-сервис (подача ко входу БЦ)
                </span>
                <span className="text-[10px] text-mut block truncate">
                  Прием и подача автомобиля
                </span>
              </div>
            </div>
            <span className="font-mono text-xs font-semibold shrink-0">+1 200 ₽</span>
          </label>
        </div>
      </div>

      {/* GOST License Plate Input */}
      <GostPlateInput
        value={plate}
        onChange={setPlate}
        garageCars={garageCars}
        onSelectGarageCar={setPlate}
        onOpenGarage={onOpenGarage}
      />

      {/* Promo Code Input Bar (Clean input + Apply button) */}
      <div className="mb-5 min-w-0">
        <label className="block text-[11px] font-mono uppercase text-sec mb-2">
          Промокод
        </label>
        <div className="flex gap-2 min-w-0">
          <input
            type="text"
            value={promoCode}
            onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
            placeholder="Введите промокод"
            className="flex-1 min-w-0 h-10 px-3 rounded-xl surface-elevated font-mono uppercase text-xs focus:outline-none focus:border-[#FF4F00]"
          />
          <button
            type="button"
            onClick={() => handleApplyPromo(promoCode)}
            className="px-4 h-10 rounded-xl btn-outline text-xs font-mono font-semibold shrink-0 cursor-pointer"
          >
            Применить
          </button>
        </div>
        {promoApplied && (
          <p className="text-[11px] font-mono mt-1.5 text-[#10B981]">
            ✓ Промокод {promoApplied.code} применен (-{promoApplied.percent}%)
          </p>
        )}
        {promoError && (
          <p className="text-[11px] font-mono mt-1.5 text-[#FF4F00]">{promoError}</p>
        )}
      </div>

      {/* Payment Method Selector */}
      <div className="mb-5">
        <label className="block text-[11px] font-mono uppercase text-sec mb-2">
          Способ оплаты
        </label>
        <div className="surface-elevated border border-[#FF4F00]/30 bg-[#FF4F00]/10 p-2.5 rounded-xl flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-[#10B981] animate-pulse" />
            <span className="text-xs font-mono font-semibold text-[#FF4F00]">Parkix Pay</span>
          </div>
          <span className="text-[11px] font-mono text-sec">Внутренний баланс</span>
        </div>
      </div>

      {/* Itemized Receipt & Submit Button */}
      <div className="pt-4 border-t space-y-2">
        <div className="flex justify-between gap-2 text-xs text-sec">
          <span className="truncate">
            {selectedBay ? `Аренда бокса ${selectedBay.code} (${duration} ${durationUnitLabel})` : `Аренда бокса (не выбран)`}
          </span>
          <span className="font-mono font-medium shrink-0">
            {rawBase.toLocaleString('ru-RU')} ₽
          </span>
        </div>

        {addonsTotal > 0 && (
          <div className="flex justify-between gap-2 text-xs text-sec">
            <span className="truncate">Дополнительные сервисы</span>
            <span className="font-mono font-medium shrink-0">
              +{addonsTotal.toLocaleString('ru-RU')} ₽
            </span>
          </div>
        )}

        {promoDiscount > 0 && (
          <div className="flex justify-between gap-2 text-xs text-[#10B981]">
            <span className="truncate">Скидка по промокоду ({promoApplied?.code})</span>
            <span className="font-mono font-semibold shrink-0">
              −{promoDiscount.toLocaleString('ru-RU')} ₽
            </span>
          </div>
        )}

        {isFirstBooking && (
          <div className="flex justify-between gap-2 text-xs text-[#10B981]">
            <span className="truncate">Скидка 8% (Первое бронирование)</span>
            <span className="font-mono font-semibold shrink-0">
              −{firstBookingDiscount.toLocaleString('ru-RU')} ₽
            </span>
          </div>
        )}

        <div className="flex items-baseline justify-between gap-2 pt-2">
          <span className="text-sm font-semibold">Итого к оплате:</span>
          <span className="font-display font-bold text-2xl sm:text-3xl shrink-0 text-[#FF4F00]">
            {finalTotal.toLocaleString('ru-RU')} ₽
          </span>
        </div>

        <button
          type="button"
          disabled={isLoading || isSlotUnavailable}
          onClick={handleSubmit}
          className="w-full py-3.5 px-4 mt-2 rounded-xl bg-accent-orange text-white font-display font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-sm transition-transform active:scale-98 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {isLoading ? (
            <span>Оформление бронирования...</span>
          ) : !selectedBay ? (
            <span>Выберите место на схеме</span>
          ) : isSlotUnavailable ? (
            <span>Схема мест недоступна для бронирования</span>
          ) : isAuthenticated === false ? (
            <span>Войдите для бронирования</span>
          ) : (
            <span>Забронировать слот и выпустить пропуск</span>
          )}
        </button>
      </div>
    </div>
  )
}
