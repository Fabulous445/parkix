import React, { useState } from 'react'
import type { HubData, VehicleClass, TariffType, CityCode } from '../../types/parking'

interface QuickConfiguratorBarProps {
  city: CityCode
  hubs: HubData[]
  currentHub: HubData
  vehicleClass: VehicleClass
  tariff: TariffType
  onSelectHub: (hubId: string) => void
  onVehicleClassChange: (vc: VehicleClass) => void
  onTariffChange: (t: TariffType) => void
  onAutoPickSlot: () => void
}

export const QuickConfiguratorBar: React.FC<QuickConfiguratorBarProps> = ({
  city,
  hubs,
  currentHub,
  vehicleClass,
  tariff,
  onSelectHub,
  onVehicleClassChange,
  onTariffChange,
  onAutoPickSlot,
}) => {
  const [isOpen, setIsOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')

  const filteredHubs = hubs.filter(
    (h) =>
      h.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      h.district.toLowerCase().includes(searchQuery.toLowerCase()) ||
      h.address.toLowerCase().includes(searchQuery.toLowerCase())
  )

  const isMsk = city === 'moscow'
  const cityName = isMsk ? 'Москва' : 'Санкт-Петербург'

  return (
    <div className="surface-card rounded-2xl p-4 sm:p-6 mb-8">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-4 mb-5 border-b min-w-0">
        <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider min-w-0">
          <span className="w-2 h-2 rounded-sm bg-[#FF4F00] shrink-0" />
          <span className="font-semibold truncate">Конфигуратор подбора парковочного слота</span>
        </div>
        <span className="text-xs font-mono text-sec truncate max-w-full">
          {cityName} • {currentHub.address} • Высота до {currentHub.ceiling}
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-4 items-end">
        {/* 1. Hub Dropdown (5 Cols) */}
        <div className="lg:col-span-5 min-w-0 relative">
          <div className="flex items-center justify-between gap-2 mb-2">
            <label className="block text-[11px] font-mono uppercase text-sec truncate">
              01 / Бизнес-центр (по городу профиля)
            </label>
          </div>
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setIsOpen((o) => !o)}
              className="flex-1 min-w-0 h-11 px-3 rounded-xl surface-elevated text-left flex items-center justify-between gap-2 hover:border-current overflow-hidden"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#FF4F00]/15 text-[#FF4F00] font-bold shrink-0">
                    {currentHub.indexStr}
                  </span>
                  <span className="text-xs sm:text-sm font-semibold truncate">{currentHub.name}</span>
                </div>
                <div className="text-[10px] font-mono text-sec truncate">
                  {currentHub.district} • {currentHub.hourlyRate} ₽/ч
                </div>
              </div>
              <svg className="w-4 h-4 text-sec shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => setIsOpen((o) => !o)}
              title="Быстрый поиск по локациям"
              className="w-11 h-11 rounded-xl surface-elevated hover:border-[#FF4F00] flex flex-col items-center justify-center shrink-0"
            >
              <svg className="w-4 h-4 text-[#FF4F00]" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2.2">
                <circle cx="11" cy="11" r="7" />
                <path strokeLinecap="round" d="M20 20l-3.5-3.5" />
              </svg>
            </button>
          </div>

          {/* Hub Dropdown Menu */}
          {isOpen && (
            <div
              className="absolute left-0 right-0 top-full mt-2 z-50 surface-card rounded-2xl shadow-2xl border overflow-hidden"
              style={{ borderColor: 'var(--border-strong)' }}
            >
              <div className="p-3 border-b" style={{ backgroundColor: 'var(--bg-elevated)' }}>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Поиск БЦ, метро или района..."
                  className="w-full h-9 px-3 rounded-lg surface-card text-xs font-mono focus:outline-none focus:border-[#FF4F00]"
                />
              </div>
              <div className="hub-dropdown-list max-h-56 overflow-y-auto">
                {filteredHubs.map((h) => (
                  <div
                    key={h.id}
                    onClick={() => {
                      onSelectHub(h.id)
                      setIsOpen(false)
                    }}
                    className={`hub-dropdown-item ${h.id === currentHub.id ? 'active-hub font-bold' : ''}`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] font-mono text-[#FF4F00]">{h.indexStr}</span>
                        <strong className="text-xs truncate font-sans">{h.name}</strong>
                      </div>
                      <span className="text-[10px] font-mono text-sec truncate block">
                        {h.district}
                      </span>
                    </div>
                    <span className="text-xs font-mono text-[#FF4F00] shrink-0 font-bold">
                      {h.hourlyRate} ₽/ч
                    </span>
                  </div>
                ))}
              </div>
              <div className="px-3.5 py-2 border-t flex items-center justify-between text-[10px] font-mono text-sec" style={{ backgroundColor: 'var(--bg-surface)' }}>
                <span>Показано: {filteredHubs.length} БЦ</span>
                <span className="text-[#10B981]">● РЕЕСТР АВТО</span>
              </div>
            </div>
          )}
        </div>

        {/* 2. Vehicle Class Selector (3 Cols) */}
        <div className="lg:col-span-3 min-w-0">
          <label className="block text-[11px] font-mono uppercase text-sec mb-2 truncate">02 / Габарит ТС</label>
          <div className="grid grid-cols-3 gap-1 p-1 h-11 rounded-xl surface-elevated">
            <button
              type="button"
              onClick={() => onVehicleClassChange('sedan')}
              className={`veh-pill-btn h-full rounded-lg text-xs font-semibold transition-all truncate px-1 ${
                vehicleClass === 'sedan' ? 'btn-primary' : 'text-sec hover:text-current'
              }`}
            >
              Седан
            </button>
            <button
              type="button"
              onClick={() => onVehicleClassChange('suv')}
              className={`veh-pill-btn h-full rounded-lg text-xs font-semibold transition-all truncate px-1 ${
                vehicleClass === 'suv' ? 'btn-primary' : 'text-sec hover:text-current'
              }`}
            >
              SUV XXL
            </button>
            <button
              type="button"
              onClick={() => onVehicleClassChange('ev')}
              className={`veh-pill-btn h-full rounded-lg text-xs font-semibold transition-all truncate px-1 ${
                vehicleClass === 'ev' ? 'btn-primary' : 'text-sec hover:text-current'
              }`}
            >
              EV
            </button>
          </div>
        </div>

        {/* 3. Quick Tariff Mode Selector (2 Cols) */}
        <div className="lg:col-span-2 min-w-0">
          <label className="block text-[11px] font-mono uppercase text-sec mb-2 truncate">03 / Тариф</label>
          <select
            value={tariff}
            onChange={(e) => onTariffChange(e.target.value as TariffType)}
            className="w-full h-11 px-3 rounded-xl surface-elevated text-xs font-mono font-semibold focus:outline-none focus:border-[#FF4F00]"
          >
            <option value="hourly">Почасовой</option>
            <option value="daily">Сутки (-20%)</option>
            <option value="monthly">Месяц (-35%)</option>
          </select>
        </div>

        {/* 4. Auto-pick optimal slot button (2 Cols) */}
        <div className="lg:col-span-2 min-w-0">
          <button
            type="button"
            onClick={onAutoPickSlot}
            className="w-full h-11 px-3 rounded-xl bg-accent-orange text-white font-display font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-sm transition-transform active:scale-95 whitespace-nowrap overflow-hidden"
          >
            <span>Подобрать слот</span>
            <span>→</span>
          </button>
        </div>
      </div>
    </div>
  )
}
