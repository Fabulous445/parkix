import React from 'react'
import type { ActivePass } from '../../types/parking'

interface ActivePassesListProps {
  passes: ActivePass[]
  cancellingPassIds?: Set<string>
  openingBarrierPassIds?: Set<string>
  extendingPassIds?: Set<string>
  onOpenBarrier: (passId: string, slotCode: string) => void
  onCancelPass: (passId: string) => void
  onExtendPass?: (passId: string) => void
  onSelectSlot: () => void
}

export const ActivePassesList: React.FC<ActivePassesListProps> = ({
  passes,
  cancellingPassIds,
  openingBarrierPassIds,
  extendingPassIds,
  onOpenBarrier,
  onCancelPass,
  onExtendPass,
  onSelectSlot,
}) => {
  const formatRemainingTime = (sec: number) => {
    const s = Math.max(0, Math.floor(sec))
    const days = Math.floor(s / 86400)
    const hours = Math.floor((s % 86400) / 3600)
    const mins = Math.floor((s % 3600) / 60)
    const secs = s % 60
    if (days > 0) return `${days} д ${hours} ч ${mins} мин`
    if (hours > 0) return `${hours} ч ${mins} мин ${secs} с`
    return `${mins} мин ${secs} с`
  }

  const calculatePassRefund = (pass: ActivePass) => {
    if (!pass || !pass.totalSeconds || !pass.totalPaid) return 0
    const ratio = Math.max(0, Math.min(1, pass.remainingSeconds / pass.totalSeconds))
    return Math.round(pass.totalPaid * ratio)
  }

  if (passes.length === 0) {
    return (
      <div className="surface-card rounded-2xl p-8 text-center md:col-span-2">
        <p className="font-display font-bold text-lg mb-1">Нет активных пропусков</p>
        <p className="text-xs text-sec mb-4">
          Выберите свободный бокс на чертеже выше и оформите парковочный пропуск.
        </p>
        <button
          type="button"
          onClick={onSelectSlot}
          className="px-4 py-2.5 rounded-xl bg-accent-orange text-white text-xs font-semibold"
        >
          Выбрать парковочный слот →
        </button>
      </div>
    )
  }

  return (
    <div id="activePassesGrid" className="grid grid-cols-1 md:grid-cols-2 gap-5">
      {passes.map((p) => {
        const pctLeft = Math.round((p.remainingSeconds / p.totalSeconds) * 100)
        const refundSum = calculatePassRefund(p)

        return (
          <div
            key={p.id}
            className="surface-card rounded-2xl p-5 flex flex-col justify-between gap-4 overflow-hidden"
          >
            <div>
              <div className="flex items-center justify-between gap-2 pb-3 border-b font-mono text-xs min-w-0">
                <span className="text-[#10B981] font-bold truncate">
                  ● {p.id} ({p.city === 'spb' ? 'СПБ' : 'МСК'})
                </span>
                <span className="text-sec shrink-0" id={`passTimerText-${p.id}`}>
                  Осталось: {formatRemainingTime(p.remainingSeconds)} ({pctLeft}%)
                </span>
              </div>

              {/* Pass Details */}
              <div className="my-3.5 min-w-0 space-y-1.5">
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-1 rounded-lg bg-accent-orange text-white font-mono font-bold text-xs shrink-0">
                    {p.slotCode}
                  </span>
                  <h4 className="font-display font-bold text-base truncate">
                    {p.hubName} (Ур. {p.level})
                  </h4>
                </div>
                <p className="font-mono text-xs text-sec truncate">
                  Госномер: <strong style={{ color: 'var(--text-primary)' }}>{p.plate}</strong> • PIN:{' '}
                  <strong className="text-[#FF4F00]">{p.pin}</strong>
                </p>
                <p className="font-mono text-xs text-sec truncate">Сессия: {p.summary}</p>
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg surface-elevated text-[11px] font-mono text-[#10B981]">
                  <span>Возврат при отмене:</span>
                  <strong id={`passRefundText-${p.id}`}>+{refundSum.toLocaleString('ru-RU')} ₽</strong>
                </div>
              </div>
            </div>

            {/* 3 Action Buttons */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-3 border-t font-mono text-xs">
              <button
                type="button"
                disabled={openingBarrierPassIds?.has(p.id)}
                onClick={() => onOpenBarrier(p.id, p.slotCode)}
                className="py-2.5 px-2 rounded-xl bg-accent-orange text-white font-semibold truncate hover:opacity-95 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed text-center"
              >
                {openingBarrierPassIds?.has(p.id) ? 'Открытие...' : 'Открыть шлагбаум (20с)'}
              </button>
              <button
                type="button"
                disabled={extendingPassIds?.has(p.id)}
                onClick={() => onExtendPass?.(p.id)}
                className="py-2.5 px-2 rounded-xl surface-elevated hover:border-[#FF4F00] text-[#FF4F00] font-medium truncate text-center cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {extendingPassIds?.has(p.id) ? 'Продление...' : 'Продлить (+1ч)'}
              </button>
              <button
                type="button"
                disabled={cancellingPassIds?.has(p.id)}
                onClick={() => onCancelPass(p.id)}
                className="py-2.5 px-2 rounded-xl surface-elevated hover:border-[#EF4444] text-[#EF4444] font-medium truncate text-center cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {cancellingPassIds?.has(p.id) ? 'Отмена...' : `Отменить (+${refundSum} ₽)`}
              </button>
            </div>
          </div>
        )
      })}

      {/* Companion Dispatcher Terminal Card when there is 1 pass (fills the row beautifully) */}
      {passes.length === 1 && (
        <div className="surface-card rounded-2xl p-5 flex flex-col justify-between border border-dashed border-[#383842] overflow-hidden min-w-0">
          <div>
            <div className="flex items-center justify-between gap-2 pb-3 border-b font-mono text-xs text-sec">
              <span className="flex items-center gap-1.5 text-[#FF4F00] font-semibold">
                <span className="w-2 h-2 rounded-full bg-[#FF4F00] animate-pulse" />
                ТЕРМИНАЛ КПП
              </span>
              <span className="text-[10px] text-mut uppercase">Шлагбаум #1</span>
            </div>

            <div className="my-3.5 space-y-2.5 text-xs">
              <h4 className="font-display font-bold text-base">
                Быстрый резерв второго машино-места
              </h4>
              <p className="text-sec text-xs leading-relaxed">
                Оформите дополнительный пропуск для коллеги или второго автомобиля из гаража. Профиль автомобиля сохраняется для интеграции с ANPR-системами допуска.
              </p>
              <div className="p-3 rounded-xl surface-elevated font-mono text-[11px] space-y-1.5 text-sec">
                <div className="flex justify-between">
                  <span>Отклик камеры ANPR:</span>
                  <strong style={{ color: 'var(--text-primary)' }}>0.35 сек</strong>
                </div>
                <div className="flex justify-between">
                  <span>Дистанционное открытие:</span>
                  <strong className="text-[#10B981]">Активен</strong>
                </div>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onSelectSlot}
            className="w-full py-3 px-4 rounded-xl btn-outline text-xs font-mono font-semibold hover:border-[#FF4F00] flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <span>+ Забронировать ещё один слот</span>
            <span>→</span>
          </button>
        </div>
      )}
    </div>
  )
}
