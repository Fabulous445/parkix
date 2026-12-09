import React from 'react'
import { formatGostPlate, parseGostPlate } from '../../utils/plateFormatter'

interface GostPlateInputProps {
  value: string
  onChange: (val: string) => void
  garageCars: Array<{ id: string; plate: string; model: string }>
  onSelectGarageCar: (plate: string) => void
  onOpenGarage: () => void
}

export const GostPlateInput: React.FC<GostPlateInputProps> = ({
  value,
  onChange,
  garageCars,
  onSelectGarageCar,
  onOpenGarage,
}) => {
  const { main, region } = parseGostPlate(value)

  return (
    <div className="mb-5 min-w-0">
      <div className="flex items-center justify-between gap-2 mb-2">
        <label htmlFor="plateNumberInput" className="text-[11px] font-mono uppercase text-sec truncate">
          Автомобиль из гаража / Госномер
        </label>
        <button
          type="button"
          onClick={onOpenGarage}
          className="text-[11px] font-mono accent-orange hover:underline shrink-0"
        >
          Мой гараж →
        </button>
      </div>

      {/* Quick Saved Car Pills from User Garage */}
      {garageCars.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-2.5">
          {garageCars.map((car) => {
            const isSelected = formatGostPlate(value) === formatGostPlate(car.plate)
            return (
              <button
                key={car.id}
                type="button"
                onClick={() => onSelectGarageCar(formatGostPlate(car.plate))}
                className={`px-2.5 py-1 rounded-lg text-xs font-mono transition-all border ${
                  isSelected
                    ? 'border-[#FF4F00] bg-[#FF4F00]/15 text-[#FF4F00] font-bold'
                    : 'surface-elevated text-sec hover:text-current border-transparent'
                }`}
              >
                <span>{car.model}</span>
                <span className="ml-1 opacity-75">({formatGostPlate(car.plate)})</span>
              </button>
            )
          })}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center min-w-0">
        <div className="sm:col-span-5 min-w-0">
          <input
            type="text"
            id="plateNumberInput"
            value={value}
            maxLength={14}
            onChange={(e) => onChange(formatGostPlate(e.target.value))}
            placeholder="А 777 АА 97"
            className="w-full h-11 px-3 rounded-xl surface-elevated font-mono uppercase text-xs sm:text-sm font-semibold focus:outline-none focus:border-[#FF4F00]"
          />
        </div>
        <div className="sm:col-span-7 min-w-0">
          <div
            id="gostPlateBox"
            className="h-11 rounded-xl bg-white text-[#0A0A0B] border-2 border-zinc-800 flex items-center justify-between px-2.5 select-none shadow-inner overflow-hidden whitespace-nowrap"
          >
            <span
              id="gostPlateMain"
              className="font-mono font-extrabold text-xs sm:text-sm tracking-wider truncate pr-1.5"
            >
              {main}
            </span>
            <div className="border-l-2 border-zinc-800 pl-2 h-full flex flex-col justify-center items-center leading-none shrink-0">
              <span id="gostPlateRegion" className="font-mono font-extrabold text-[11px]">
                {region}
              </span>
              <div className="flex items-center gap-1 mt-0.5">
                <span className="text-[8px] font-bold">RUS</span>
                <span className="inline-flex flex-col w-3 h-2 border border-zinc-400 shrink-0">
                  <span className="h-1/3 bg-white"></span>
                  <span className="h-1/3 bg-blue-600"></span>
                  <span className="h-1/3 bg-red-600"></span>
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
