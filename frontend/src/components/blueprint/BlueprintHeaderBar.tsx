import React, { useState } from 'react'
import type { HubData, CityCode } from '../../types/parking'

interface BlueprintHeaderBarProps {
  city: CityCode
  currentHub: HubData
  hubs: HubData[]
  currentLevel: string
  activeFilter: 'all' | 'free' | 'ev' | 'xxl' | 'lift'
  totalCount: number
  onSelectHub: (hubId: string) => void
  onLevelChange: (lvl: string) => void
  onFilterChange: (filter: 'all' | 'free' | 'ev' | 'xxl' | 'lift') => void
}

export const BlueprintHeaderBar: React.FC<BlueprintHeaderBarProps> = ({
  city,
  currentHub,
  hubs,
  currentLevel,
  activeFilter,
  totalCount,
  onSelectHub,
  onLevelChange,
  onFilterChange,
}) => {
  const [isDropdownOpen, setIsDropdownOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')

  const filteredHubs = hubs.filter(
    (h) =>
      h.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      h.district.toLowerCase().includes(searchQuery.toLowerCase()) ||
      h.address.toLowerCase().includes(searchQuery.toLowerCase())
  )

  const isMsk = city === 'moscow'
  const cityTag = isMsk ? 'МОСКВА' : 'САНКТ-ПЕТЕРБУРГ'

  return (
    <div className="mb-6 min-w-0">
      {/* 1. Full-Width Section Header + Synchronized Hub Selector + Level Tabs */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-6 min-w-0">
        <div className="space-y-3 min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-[#FF4F00]/15 text-[#FF4F00] uppercase">
              {cityTag}
            </span>
            <span className="text-xs font-mono uppercase accent-orange tracking-wider">
              ИНТЕРАКТИВНЫЙ ВЕКТОРНЫЙ ЧЕРТЁЖ ПАРКИНГА
            </span>
          </div>

          <h2 className="font-display font-bold text-2xl sm:text-4xl truncate">
            {currentHub.name} — Схема этажа
          </h2>

          {/* Synchronized Blueprint Hub Switcher */}
          <div className="relative max-w-md min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setIsDropdownOpen((o) => !o)}
                className="flex-1 min-w-0 h-10 px-3 rounded-xl surface-card text-left flex items-center justify-between gap-2 hover:border-current text-xs font-mono overflow-hidden cursor-pointer"
              >
                <span className="truncate">
                  <strong className="text-[#FF4F00]">{currentHub.indexStr}</strong>
                  <span className="mx-1 text-mut">/</span>
                  <span className="font-sans font-semibold">{currentHub.name}</span>
                  <span className="text-sec ml-1.5 font-sans">
                    ({currentHub.hourlyRate} ₽/ч)
                  </span>
                </span>
                <span className="text-[10px] text-sec shrink-0">▼</span>
              </button>
              <button
                type="button"
                onClick={() => setIsDropdownOpen((o) => !o)}
                title="Поиск локации"
                className="h-10 px-3 rounded-xl surface-card hover:border-[#FF4F00] flex items-center gap-1.5 text-xs font-mono shrink-0 cursor-pointer"
              >
                <svg className="w-3.5 h-3.5 text-[#FF4F00]" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2.2">
                  <circle cx="11" cy="11" r="7" />
                  <path strokeLinecap="round" d="M20 20l-3.5-3.5" />
                </svg>
                <span className="hidden sm:inline">Поиск</span>
              </button>
            </div>

            {/* Hub Dropdown Menu */}
            {isDropdownOpen && (
              <div
                className="absolute left-0 right-0 top-full mt-2 z-50 surface-card rounded-2xl shadow-2xl border overflow-hidden"
                style={{ borderColor: 'var(--border-strong)' }}
              >
                <div className="p-2.5 border-b" style={{ backgroundColor: 'var(--bg-elevated)' }}>
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Поиск БЦ или района..."
                    className="w-full h-8 px-2.5 rounded-lg surface-card text-xs font-mono focus:outline-none focus:border-[#FF4F00]"
                  />
                </div>
                <div className="hub-dropdown-list max-h-56 overflow-y-auto">
                  {filteredHubs.map((h) => (
                    <div
                      key={h.id}
                      onClick={() => {
                        onSelectHub(h.id)
                        setIsDropdownOpen(false)
                      }}
                      className={`p-3 border-b hover:bg-[#FF4F00]/10 cursor-pointer flex items-center justify-between gap-2 text-xs font-mono ${
                        h.id === currentHub.id ? 'bg-[#FF4F00]/15 font-bold' : ''
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] text-[#FF4F00] font-bold">{h.indexStr}</span>
                          <span className="font-sans font-semibold truncate">{h.name}</span>
                        </div>
                        <span className="text-[10px] text-sec truncate block">
                          {h.district} • {h.address}
                        </span>
                      </div>
                      <span className="text-[11px] text-[#FF4F00] font-bold shrink-0">
                        {h.hourlyRate} ₽/ч
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Level Switcher Tabs (-1, -2, -3) */}
        <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-xl surface-card shrink-0">
          <button
            type="button"
            onClick={() => onLevelChange('-1')}
            className={`lvl-tab-btn px-3.5 py-2 rounded-lg text-xs font-mono font-semibold transition-all cursor-pointer ${
              currentLevel === '-1' ? 'btn-primary' : 'text-sec hover:text-current'
            }`}
          >
            УРОВЕНЬ -1 (ЭКСПРЕСС)
          </button>
          <button
            type="button"
            onClick={() => onLevelChange('-2')}
            className={`lvl-tab-btn px-3.5 py-2 rounded-lg text-xs font-mono font-semibold transition-all cursor-pointer ${
              currentLevel === '-2' ? 'btn-primary' : 'text-sec hover:text-current'
            }`}
          >
            УРОВЕНЬ -2 (СТАНДАРТ & SUV)
          </button>
          <button
            type="button"
            onClick={() => onLevelChange('-3')}
            className={`lvl-tab-btn px-3.5 py-2 rounded-lg text-xs font-mono font-semibold transition-all cursor-pointer ${
              currentLevel === '-3' ? 'btn-primary' : 'text-sec hover:text-current'
            }`}
          >
            УРОВЕНЬ -3 (РЕЗИДЕНТ & ЭЗС)
          </button>
        </div>
      </div>

      {/* 2. Full-Width Filter Chips & Blueprint Legend Bar */}
      <div className="surface-card rounded-2xl p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4 min-w-0">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="text-xs font-mono text-mut mr-1">Фильтр схемы:</span>
          <button
            type="button"
            onClick={() => onFilterChange('all')}
            className={`bp-filter-chip px-3 py-1.5 rounded-lg text-xs font-mono font-semibold transition-all cursor-pointer ${
              activeFilter === 'all' ? 'btn-primary' : 'surface-elevated text-sec hover:text-current'
            }`}
          >
            Все ({totalCount})
          </button>
          <button
            type="button"
            onClick={() => onFilterChange('free')}
            className={`bp-filter-chip px-3 py-1.5 rounded-lg text-xs font-mono font-medium transition-all cursor-pointer ${
              activeFilter === 'free' ? 'btn-primary' : 'surface-elevated text-sec hover:text-current'
            }`}
          >
            Свободные
          </button>
          <button
            type="button"
            onClick={() => onFilterChange('ev')}
            className={`bp-filter-chip px-3 py-1.5 rounded-lg text-xs font-mono font-medium transition-all cursor-pointer ${
              activeFilter === 'ev' ? 'btn-primary' : 'surface-elevated text-sec hover:text-current'
            }`}
          >
            С зарядкой EV 22 кВт
          </button>
          <button
            type="button"
            onClick={() => onFilterChange('xxl')}
            className={`bp-filter-chip px-3 py-1.5 rounded-lg text-xs font-mono font-medium transition-all cursor-pointer ${
              activeFilter === 'xxl' ? 'btn-primary' : 'surface-elevated text-sec hover:text-current'
            }`}
          >
            Широкие XXL (SUV)
          </button>
          <button
            type="button"
            onClick={() => onFilterChange('lift')}
            className={`bp-filter-chip px-3 py-1.5 rounded-lg text-xs font-mono font-medium transition-all cursor-pointer ${
              activeFilter === 'lift' ? 'btn-primary' : 'surface-elevated text-sec hover:text-current'
            }`}
          >
            Рядом с лифтом
          </button>
        </div>

        {/* Legend with glowing status indicator lamps matching the map */}
        <div className="flex flex-wrap items-center gap-4 text-xs font-mono text-sec border-t xl:border-t-0 pt-3 xl:pt-0 shrink-0">
          <span className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-[#10B981] shadow-[0_0_8px_rgba(16,185,129,0.7)]" />
            <span>Свободно</span>
          </span>
          <span className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-[#F59E0B] shadow-[0_0_8px_rgba(245,158,11,0.7)]" />
            <span>Порт EV 22 кВт</span>
          </span>
          <span className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-[#FF4F00] shadow-[0_0_8px_rgba(255,79,0,0.7)]" />
            <span>Выбран / Ваша бронь</span>
          </span>
          <span className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-[#52525B]" />
            <span>Занято</span>
          </span>
        </div>
      </div>
    </div>
  )
}
