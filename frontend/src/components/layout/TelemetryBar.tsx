import React, { useState, useEffect } from 'react'
import type { CityCode, HubData } from '../../types/parking'

interface TelemetryBarProps {
  city: CityCode
  activeHub: HubData
  garageCount: number
  freeSlotsCount: number
  isAuthenticated: boolean
  onOpenProfile: () => void
  onOpenAuth: () => void
  onScrollToPasses: () => void
}

export const TelemetryBar: React.FC<TelemetryBarProps> = ({
  city,
  activeHub,
  garageCount,
  freeSlotsCount,
  isAuthenticated,
  onOpenProfile,
  onOpenAuth,
  onScrollToPasses,
}) => {
  const [clock, setClock] = useState('')

  useEffect(() => {
    const update = () => {
      const timeStr = new Date().toTimeString().split(' ')[0]
      setClock(`MSK ${timeStr}`)
    }
    update()
    const timer = setInterval(update, 1000)
    return () => clearInterval(timer)
  }, [])

  const isMsk = city === 'moscow'

  return (
    <div
      className="text-xs font-mono py-2 px-4 sm:px-6 lg:px-8"
      style={{ backgroundColor: 'var(--bg-surface)' }}
    >
      <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-2 min-w-0">
        <div className="flex items-center gap-3 min-w-0 overflow-hidden">
          <span className="font-bold tracking-wider shrink-0">
            PARKIX
          </span>
          <span className="text-mut hidden sm:inline">|</span>
          <span className="text-[#FF4F00] font-semibold hidden sm:inline shrink-0">
            {isMsk ? 'ДИВИЗИОН: МОСКВА (8 БЦ)' : 'ДИВИЗИОН: САНКТ-ПЕТЕРБУРГ (6 БЦ)'}
          </span>
          <span className="text-mut hidden md:inline">|</span>
          <span className="text-sec hidden md:inline truncate">
            {activeHub.name}: {freeSlotsCount} свободных мест
          </span>
        </div>
        <div className="flex items-center gap-3 sm:gap-4 ml-auto shrink-0">
          <span className="text-sec">{clock}</span>
          <span className="text-mut">•</span>
          {isAuthenticated ? (
            <button
              type="button"
              onClick={onOpenProfile}
              className="hover:underline font-medium flex items-center gap-1 text-sec hover:text-current cursor-pointer"
            >
              <span>
                Гараж:{' '}
                <strong style={{ color: 'var(--text-primary)' }}>
                  {garageCount} ТС
                </strong>
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="hover:underline font-medium flex items-center gap-1 text-[#FF4F00] cursor-pointer"
            >
              <span>Гостевой режим</span>
            </button>
          )}
          <span className="text-mut hidden sm:inline">•</span>
          <button
            type="button"
            onClick={onScrollToPasses}
            className="hover:underline font-medium flex items-center gap-1"
            style={{ color: 'var(--accent-primary)' }}
          >
            <span>Шлагбаум-пульт</span>
            <span>→</span>
          </button>
        </div>
      </div>
    </div>
  )
}
