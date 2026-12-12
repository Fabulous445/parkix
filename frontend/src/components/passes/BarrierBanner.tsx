import React from 'react'

interface BarrierBannerProps {
  isOpen: boolean
  remainingSeconds: number
  onCloseNow: () => void
}

export const BarrierBanner: React.FC<BarrierBannerProps> = ({
  isOpen,
  remainingSeconds,
  onCloseNow,
}) => {
  if (!isOpen) return null

  const progressPercent = Math.max(0, Math.min(100, (remainingSeconds / 20) * 100))

  return (
    <div
      id="barrierLiveBanner"
      className="mb-6 surface-card rounded-2xl p-4 sm:p-5 border-l-4 border-l-[#10B981] transition-all"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span id="barrierBannerTitle" className="font-mono font-bold text-xs sm:text-sm truncate text-[#10B981]">
            ПРОЕЗЖАЙТЕ
          </span>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <span id="barrierCountdownText" className="font-mono text-xs font-bold text-[#10B981]">
            Автозакрытие через {remainingSeconds.toFixed(1)} сек
          </span>
          <button
            type="button"
            onClick={onCloseNow}
            className="px-2.5 py-1 rounded-lg surface-elevated hover:border-[#FF4F00] text-[11px] font-mono text-sec hover:text-current cursor-pointer"
          >
            Закрыть сейчас
          </button>
        </div>
      </div>
      {/* Track where green bar shrinks smoothly from right to left */}
      <div className="w-full h-3 rounded-lg surface-elevated overflow-hidden p-0.5 border">
        <div
          id="barrierProgressBar"
          className="h-full rounded bg-[#10B981]"
          style={{
            width: `${progressPercent}%`,
            marginRight: 'auto',
            transition: 'width 50ms linear',
            willChange: 'width',
          }}
        />
      </div>
      <div className="flex justify-between text-[10px] font-mono text-mut mt-1.5">
        <span>0 сек (Закрыто)</span>
        <span>5 сек</span>
        <span>10 сек</span>
        <span>15 сек</span>
        <span>20 сек (Старт)</span>
      </div>
    </div>
  )
}
