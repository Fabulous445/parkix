import React, { useEffect, useRef, useState } from 'react'
import type { ParkingBay, VehicleClass, HubData } from '../../types/parking'

interface BlueprintCanvasProps {
  currentHub: HubData
  bays: ParkingBay[]
  selectedBayCode: string
  vehicleType: VehicleClass
  currentLevel: string
  activeFilter: 'all' | 'free' | 'ev' | 'xxl' | 'lift'
  isBarrierOpen: boolean
  onSelectBay: (code: string) => void
  onAutoPickSlot: () => void
}

export const BlueprintCanvas: React.FC<BlueprintCanvasProps> = ({
  currentHub,
  bays,
  selectedBayCode,
  vehicleType: _vehicleType,
  currentLevel,
  activeFilter,
  isBarrierOpen,
  onSelectBay,
  onAutoPickSlot,
}) => {
  const [showPedPath, setShowPedPath] = useState<boolean>(false)

  // Selected bay (null until user clicks a bay or clicks auto-pick)
  const targetBay = selectedBayCode ? bays.find((b) => b.code === selectedBayCode) : undefined

  // Vehicle animation state
  const [carPos, setCarPos] = useState<{ x: number; y: number; angle: number }>({
    x: 96,
    y: 850,
    angle: 0,
  })
  const animFrameRef = useRef<number | null>(null)
  const solidPathRef = useRef<SVGPathElement | null>(null)

  // 90-degree orthogonal CAD vehicle trajectory into parking slot
  const buildVehicleTrajectoryPath = (bay: ParkingBay | undefined) => {
    if (!bay) return ''
    const startX = 96
    const startY = 850 // Starts precisely at the barrier arm
    const aisleY = bay.aisleY
    const targetX = bay.xCenter
    const targetY = bay.yCenter

    const r1 = 36 // ramp into aisle radius
    const r2 = 28 // aisle into bay radius

    let d = `M ${startX} ${startY}`
    d += ` L ${startX} ${aisleY + r1}`
    d += ` Q ${startX} ${aisleY} ${startX + r1} ${aisleY}`

    if (bay.openEdge === 'left') {
      // Drives straight forward into right-wing end bay
      d += ` L ${targetX} ${aisleY}`
    } else {
      d += ` L ${targetX - r2} ${aisleY}`
      d += ` Q ${targetX} ${aisleY} ${targetX} ${aisleY + bay.entryDirY * r2}`
      d += ` L ${targetX} ${targetY}`
    }
    return d
  }

  const vehiclePathD = buildVehicleTrajectoryPath(targetBay)

  // Safe pedestrian path through gallery into elevator hall
  const buildPedestrianPath = (bay: ParkingBay | undefined) => {
    if (!bay) return ''

    const galleryY = 490
    const liftX = 956
    const r = 8

    // Side bays A-11 and B-11 directly adjacent to elevator hall
    if (bay.code === 'A-11') {
      return `M ${bay.xCenter} ${bay.yCenter} L ${liftX} ${galleryY}`
    }
    if (bay.code === 'B-11') {
      return `M ${bay.xCenter} ${bay.yCenter} L ${liftX} ${galleryY}`
    }

    const startX = bay.xCenter
    const startY = bay.yCenter

    // Nearest crosswalk corridor east towards elevator:
    // Corridors located between bay columns at 312.5, 457.5, 602.5, 747.5, 878
    const crosswalkX =
      startX <= 280 ? 312.5 :
      startX <= 425 ? 457.5 :
      startX <= 570 ? 602.5 :
      startX <= 715 ? 747.5 : 878

    let d = `M ${startX} ${startY}`

    if (bay.rowIdx === 0) {
      // Row 0 (A-01..A-05): exit south into buffer, turn east to crosswalk, go south into gallery, walk east to lift
      const stepY = 190
      d += ` L ${startX} ${stepY - r}`
      d += ` Q ${startX} ${stepY} ${startX + r} ${stepY}`
      d += ` L ${crosswalkX - r} ${stepY}`
      d += ` Q ${crosswalkX} ${stepY} ${crosswalkX} ${stepY + r}`
      d += ` L ${crosswalkX} ${galleryY - r}`
      d += ` Q ${crosswalkX} ${galleryY} ${crosswalkX + r} ${galleryY}`
      d += ` L ${liftX} ${galleryY}`
    } else if (bay.rowIdx === 1) {
      // Row 1 (A-06..A-10): exit north into buffer, turn east to crosswalk, go south into gallery, walk east to lift
      const stepY = 280
      d += ` L ${startX} ${stepY + r}`
      d += ` Q ${startX} ${stepY} ${startX + r} ${stepY}`
      d += ` L ${crosswalkX - r} ${stepY}`
      d += ` Q ${crosswalkX} ${stepY} ${crosswalkX} ${stepY + r}`
      d += ` L ${crosswalkX} ${galleryY - r}`
      d += ` Q ${crosswalkX} ${galleryY} ${crosswalkX + r} ${galleryY}`
      d += ` L ${liftX} ${galleryY}`
    } else if (bay.rowIdx === 2) {
      // Row 2 (B-01..B-05): exit south into buffer, turn east to crosswalk, go north into gallery, walk east to lift
      const stepY = 700
      d += ` L ${startX} ${stepY - r}`
      d += ` Q ${startX} ${stepY} ${startX + r} ${stepY}`
      d += ` L ${crosswalkX - r} ${stepY}`
      d += ` Q ${crosswalkX} ${stepY} ${crosswalkX} ${stepY - r}`
      d += ` L ${crosswalkX} ${galleryY + r}`
      d += ` Q ${crosswalkX} ${galleryY} ${crosswalkX + r} ${galleryY}`
      d += ` L ${liftX} ${galleryY}`
    } else {
      // Row 3 (B-06..B-10): exit north into buffer, turn east to crosswalk, go north into gallery, walk east to lift
      const stepY = 790
      d += ` L ${startX} ${stepY + r}`
      d += ` Q ${startX} ${stepY} ${startX + r} ${stepY}`
      d += ` L ${crosswalkX - r} ${stepY}`
      d += ` Q ${crosswalkX} ${stepY} ${crosswalkX} ${stepY - r}`
      d += ` L ${crosswalkX} ${galleryY + r}`
      d += ` Q ${crosswalkX} ${galleryY} ${crosswalkX + r} ${galleryY}`
      d += ` L ${liftX} ${galleryY}`
    }

    return d
  }

  const pedestrianPathD = buildPedestrianPath(targetBay)

  // Vehicle animation along trajectory with fixed 0.8x speed
  useEffect(() => {
    if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current)

    if (!targetBay || !vehiclePathD) {
      setCarPos({ x: 96, y: 850, angle: 0 })
      return
    }

    const pathEl = solidPathRef.current
    if (!pathEl) return

    let totalLen = 0
    try {
      totalLen = pathEl.getTotalLength()
    } catch {
      return
    }
    if (totalLen === 0) return

    let start: number | null = null
    const duration = 2700 / 0.8

    const step = (ts: number) => {
      if (!start) start = ts
      const elapsed = ts - start
      const progress = Math.min(1, elapsed / duration)

      const dist = progress * totalLen
      const p = pathEl.getPointAtLength(dist)

      const delta = 3
      const lookDist = Math.min(totalLen, dist + delta)
      const lookP = pathEl.getPointAtLength(lookDist)

      let angle = (Math.atan2(lookP.y - p.y, lookP.x - p.x) * 180) / Math.PI + 90
      if (progress >= 0.97 && targetBay) {
        angle = targetBay.parkedAngle
      }

      setCarPos({ x: p.x, y: p.y, angle })

      if (progress < 1) {
        animFrameRef.current = requestAnimationFrame(step)
      }
    }

    animFrameRef.current = requestAnimationFrame(step)

    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current)
    }
  }, [selectedBayCode, vehiclePathD])

  const replayVehicleRouteAnimation = () => {
    if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current)
    if (!targetBay || !vehiclePathD) return

    const pathEl = solidPathRef.current
    if (!pathEl) return

    let totalLen = 0
    try {
      totalLen = pathEl.getTotalLength()
    } catch {
      return
    }
    if (totalLen === 0) return

    let start: number | null = null
    const duration = 2700 / 0.8

    const step = (ts: number) => {
      if (!start) start = ts
      const elapsed = ts - start
      const progress = Math.min(1, elapsed / duration)

      const dist = progress * totalLen
      const p = pathEl.getPointAtLength(dist)

      const delta = 3
      const lookDist = Math.min(totalLen, dist + delta)
      const lookP = pathEl.getPointAtLength(lookDist)

      let angle = (Math.atan2(lookP.y - p.y, lookP.x - p.x) * 180) / Math.PI + 90
      if (progress >= 0.97 && targetBay) {
        angle = targetBay.parkedAngle
      }

      setCarPos({ x: p.x, y: p.y, angle })

      if (progress < 1) {
        animFrameRef.current = requestAnimationFrame(step)
      }
    }

    animFrameRef.current = requestAnimationFrame(step)
  }

  // Filter checker
  const isBayMatchingFilter = (b: ParkingBay) => {
    if (activeFilter === 'free') return b.status === 'free'
    if (activeFilter === 'ev') return b.hasEv
    if (activeFilter === 'xxl') return b.isXxl
    if (activeFilter === 'lift') return b.isNearLift
    return true
  }

  // Telemetry numbers
  const routeMeters = targetBay
    ? Math.round((715 - targetBay.aisleY + Math.abs(targetBay.xCenter - 96) + 95) / 8)
    : 0
  const routeDurationSec = targetBay ? Math.round(routeMeters / 4.8) : 0

  return (
    <div className="space-y-6 min-w-0">
      {/* Solid Matte CAD Blueprint Card */}
      <div className="surface-card rounded-2xl p-4 sm:p-5 overflow-hidden">
        {/* Top Controls Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b text-xs font-mono min-w-0">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="px-2 py-1 rounded surface-elevated font-semibold text-[#FF4F00] shrink-0">
              CAD NAV
            </span>
            <span className="text-sec shrink-0">ПОТОЛОК: {currentHub.ceiling}</span>
            <span className="hidden sm:inline text-mut">|</span>
            <span className="text-sec font-semibold truncate">
              ТРАЕКТОРИЯ: {targetBay ? `${routeMeters} М (~${routeDurationSec} СЕК)` : '—'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={!targetBay}
              onClick={replayVehicleRouteAnimation}
              className={`px-2.5 py-1.5 rounded-lg bg-accent-orange text-white font-semibold flex items-center gap-1.5 text-[11px] transition-transform active:scale-95 ${
                targetBay ? 'cursor-pointer' : 'opacity-40 cursor-not-allowed'
              }`}
            >
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3">
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 3l14 9-14 9V3z" />
              </svg>
              <span>Повторить заезд</span>
            </button>
            <button
              type="button"
              disabled={!targetBay}
              onClick={() => setShowPedPath((p) => !p)}
              className={`px-2.5 py-1.5 rounded-lg surface-elevated text-[11px] font-medium border ${
                !targetBay
                  ? 'border-transparent text-mut opacity-40 cursor-not-allowed'
                  : showPedPath
                  ? 'border-[#10B981] text-[#10B981] cursor-pointer'
                  : 'border-transparent text-sec cursor-pointer'
              }`}
            >
              <span>Пешком к лифту</span>
            </button>
          </div>
        </div>

        {/* Live Vehicle Telemetry Sub-bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3 px-3 py-2 rounded-xl surface-elevated text-[11px] font-mono min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                targetBay ? 'bg-[#FF4F00] animate-pulse' : 'bg-zinc-600'
              }`}
            />
            <span className="font-semibold truncate">
              {targetBay
                ? `МАРШРУТ: Въездной терминал #1 → ${targetBay.aisleName} → БОКС ${targetBay.code}`
                : 'МАРШРУТ: Выберите парковочное место на схеме'}
            </span>
          </div>
          <div className="flex items-center gap-3 text-sec shrink-0">
            <span className={targetBay ? 'text-[#10B981] font-semibold' : 'text-mut'}>
              До лифта:{' '}
              {targetBay
                ? `${targetBay.distToLift} (~${Math.round((targetBay.walkMeters || 34) * 0.7)} сек)`
                : '—'}
            </span>
          </div>
        </div>

        {/* 1060x980 Architectural Blueprint SVG - Stretched for balanced height & high visibility */}
        <div
          className="relative rounded-xl overflow-hidden border"
          style={{ backgroundColor: 'var(--bg-blueprint)' }}
        >
          <svg
            id="parkingBlueprintSvg"
            viewBox="0 0 1060 980"
            className="w-full h-auto select-none block"
          >
            <defs>
              <pattern
                id="occupiedHatch"
                width="8"
                height="8"
                patternTransform="rotate(45 0 0)"
                patternUnits="userSpaceOnUse"
              >
                <line
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="8"
                  stroke="var(--border-strong)"
                  strokeWidth="1.6"
                  opacity="0.45"
                />
              </pattern>
            </defs>

            {/* 1. Outer Structural Floor Slab */}
            <rect
              x="14"
              y="14"
              width="1032"
              height="952"
              rx="12"
              fill="var(--bg-blueprint)"
              stroke="var(--blueprint-stroke)"
              strokeWidth="2"
            />

            {/* 2. Seamless Roadway Surface (Exact flush alignment with bays) */}
            <g id="roadwaysLayer">
              <path
                d="M 46 946
                   L 46 177 Q 46 165 58 165
                   L 886 165
                   L 886 305
                   L 156 305 Q 144 305 144 317
                   L 144 662 Q 144 674 156 674
                   L 886 674
                   L 886 814
                   L 156 814 Q 144 814 144 826
                   L 144 946
                   Z"
                fill="var(--blueprint-lane)"
                stroke="none"
              />

              {/* Road Centerlines */}
              <path
                d="M 96 850 L 96 255 Q 96 235 120 235 L 886 235"
                fill="none"
                stroke="var(--border-strong)"
                strokeWidth="1.5"
                strokeDasharray="10 10"
                opacity="0.45"
              />
              <path
                d="M 96 744 L 886 744"
                fill="none"
                stroke="var(--border-strong)"
                strokeWidth="1.5"
                strokeDasharray="10 10"
                opacity="0.45"
              />

              {/* Aisle Text Markers - ENLARGED & HIGH CONTRAST */}
              <text
                x="530"
                y="210"
                fill="var(--text-secondary)"
                fontSize="15"
                fontFamily="JetBrains Mono, monospace"
                fontWeight="700"
                letterSpacing="1.2"
                textAnchor="middle"
                opacity="0.9"
              >
                ПРОЕЗД А — СЕВЕРНЫЙ КОНТУР (БОКСЫ А-01..А-10)
              </text>
              <text
                x="530"
                y="720"
                fill="var(--text-secondary)"
                fontSize="15"
                fontFamily="JetBrains Mono, monospace"
                fontWeight="700"
                letterSpacing="1.2"
                textAnchor="middle"
                opacity="0.9"
              >
                ПРОЕЗД Б — ЮЖНЫЙ КОНТУР (БОКСЫ В-01..В-10)
              </text>
            </g>

            {/* 3. Central Pedestrian Safety Gallery */}
            <g id="pedestrianZone">
              <rect
                x="192"
                y="437"
                width="676"
                height="105"
                rx="8"
                fill="var(--bg-surface)"
                stroke="var(--border-strong)"
                strokeWidth="1.5"
              />
              <text
                x="530"
                y="495"
                fill="var(--text-secondary)"
                fontSize="13.5"
                fontFamily="JetBrains Mono, monospace"
                fontWeight="700"
                letterSpacing="1"
                textAnchor="middle"
                opacity="0.9"
              >
                ПЕШЕХОДНАЯ ГАЛЕРЕЯ БЕЗОПАСНОСТИ • ПРОХОД В ЛИФТОВОЙ ХОЛЛ
              </text>
            </g>

            {/* Ingress Ramp Column */}
            <g id="ingressRamp">
              <text
                transform="rotate(-90 108 490)"
                x="108"
                y="490"
                fill="var(--text-secondary)"
                fontSize="13"
                fontFamily="JetBrains Mono, monospace"
                fontWeight="700"
                letterSpacing="1.5"
                textAnchor="middle"
                opacity="0.85"
              >
                ВЪЕЗДНАЯ РАМПА • КОЛЛЕКТОР
              </text>
            </g>

            {/* 4. Grounded Parking Bays (Strictly flush with roads, zero overhang) */}
            <g id="baysLayer">
              {bays.map((bay) => {
                const isSelected = bay.code === selectedBayCode
                const isDimmed = !isBayMatchingFilter(bay)
                const isOccupied = bay.status === 'occupied'

                let strokeColor = 'var(--blueprint-stroke)'
                let fillColor = 'var(--status-free-bg)'
                let statusColor = '#10B981'
                let statusText = 'СВОБОДЕН'

                if (isSelected) {
                  strokeColor = '#FF4F00'
                  fillColor = 'rgba(255, 79, 0, 0.25)'
                  statusColor = '#FF4F00'
                  statusText = 'ВАША БРОНЬ'
                } else if (isOccupied) {
                  strokeColor = 'var(--border-strong)'
                  fillColor = 'url(#occupiedHatch)'
                  statusColor = 'var(--text-muted)'
                  statusText = 'ЗАНЯТО'
                } else if (bay.hasEv) {
                  strokeColor = '#F59E0B'
                  fillColor = 'var(--status-ev-bg)'
                  statusColor = '#F59E0B'
                  statusText = '22 кВт'
                } else {
                  strokeColor = '#10B981'
                  fillColor = 'var(--status-free-bg)'
                  statusColor = '#10B981'
                  statusText = 'СВОБОДЕН'
                }

                const isSideBay = bay.openEdge === 'left'
                const halfW = isSideBay ? 70 : 48
                const xLeft = bay.xCenter - halfW
                const xRight = bay.xCenter + halfW
                const h = bay.yBottom - bay.yTop

                // 3-sided architectural pocket walls (open toward the driving aisle)
                let pocketWallPath = ''
                let wheelStopEl = null
                let evBoxEl = null
                let codeY = bay.yTop + Math.round(h * 0.42)
                let statusY = bay.yTop + Math.round(h * 0.65)
                let typeY = bay.yTop + Math.round(h * 0.86)

                if (isSideBay) {
                  pocketWallPath = `M ${xLeft} ${bay.yTop} L ${xRight} ${bay.yTop} L ${xRight} ${bay.yBottom} L ${xLeft} ${bay.yBottom}`
                  wheelStopEl = (
                    <line
                      x1={xRight - 14}
                      y1={bay.yCenter - 26}
                      x2={xRight - 14}
                      y2={bay.yCenter + 26}
                      stroke={strokeColor}
                      strokeWidth={3}
                      strokeLinecap="round"
                      opacity={0.8}
                    />
                  )
                  if (bay.hasEv) {
                    evBoxEl = (
                      <rect
                        x={xRight - 7}
                        y={bay.yCenter - 10}
                        width="5"
                        height="20"
                        rx="1.5"
                        fill="#F59E0B"
                      />
                    )
                  }
                  codeY = bay.yCenter - 14
                  statusY = bay.yCenter + 12
                  typeY = bay.yCenter + 34
                } else {
                  pocketWallPath =
                    bay.openEdge === 'bottom'
                      ? `M ${xLeft} ${bay.yBottom} L ${xLeft} ${bay.yTop} L ${xRight} ${bay.yTop} L ${xRight} ${bay.yBottom}`
                      : `M ${xLeft} ${bay.yTop} L ${xLeft} ${bay.yBottom} L ${xRight} ${bay.yBottom} L ${xRight} ${bay.yTop}`

                  const wheelStopY = bay.openEdge === 'bottom' ? bay.yTop + 14 : bay.yBottom - 14
                  const evBoxY = bay.openEdge === 'bottom' ? bay.yTop + 4 : bay.yBottom - 10

                  wheelStopEl = (
                    <line
                      x1={bay.xCenter - 24}
                      y1={wheelStopY}
                      x2={bay.xCenter + 24}
                      y2={wheelStopY}
                      stroke={strokeColor}
                      strokeWidth={3}
                      strokeLinecap="round"
                      opacity={0.8}
                    />
                  )
                  if (bay.hasEv) {
                    evBoxEl = (
                      <rect
                        x={bay.xCenter - 10}
                        y={evBoxY}
                        width="20"
                        height="7"
                        rx="2"
                        fill="#F59E0B"
                      />
                    )
                  }
                }

                return (
                  <g
                    key={bay.code}
                    onClick={() => {
                      if (!isOccupied) onSelectBay(bay.code)
                    }}
                    className={`svg-bay ${isOccupied ? 'bay-occupied' : 'cursor-pointer'}`}
                    opacity={isDimmed ? 0.25 : 1}
                  >
                    {/* Fill Surface Flush with Road */}
                    <rect
                      x={xLeft}
                      y={bay.yTop}
                      width={halfW * 2}
                      height={h}
                      fill={fillColor}
                      stroke="none"
                    />

                    {/* 3-Sided Grounded Pocket Walls */}
                    <path
                      d={pocketWallPath}
                      fill="none"
                      stroke={strokeColor}
                      strokeWidth={isSelected ? 3 : 1.8}
                      strokeLinejoin="round"
                    />

                    {/* Rear Wheel-Stop Bar */}
                    {wheelStopEl}

                    {/* Wall-Mounted EV Terminal */}
                    {evBoxEl}

                    {/* Slot Code - ENLARGED TO 19px BOLD */}
                    <text
                      x={bay.xCenter}
                      y={codeY}
                      fill={isSelected ? '#FF4F00' : 'var(--text-primary)'}
                      fontSize="19"
                      fontFamily="JetBrains Mono, monospace"
                      fontWeight="700"
                      textAnchor="middle"
                    >
                      {bay.code}
                    </text>

                    {/* Status Text - ENLARGED TO 14px BOLD */}
                    <text
                      x={bay.xCenter}
                      y={statusY}
                      fill={statusColor}
                      fontSize="14"
                      fontFamily="JetBrains Mono, monospace"
                      fontWeight="700"
                      letterSpacing="0.4"
                      textAnchor="middle"
                    >
                      {statusText}
                    </text>

                    {/* Size / Tag Text - ENLARGED TO 12px */}
                    <text
                      x={bay.xCenter}
                      y={typeY}
                      fill="var(--text-secondary)"
                      fontSize="12"
                      fontFamily="JetBrains Mono, monospace"
                      fontWeight="600"
                      textAnchor="middle"
                    >
                      {bay.isXxl ? 'XXL • SUV' : 'СТАНДАРТ'}
                    </text>
                  </g>
                )
              })}
            </g>

            {/* 5. Terminal Entry Checkpoint & Barrier Gate */}
            <g id="entryCheckpoint">
              {/* Booth Box - Positioned cleanly below the barrier */}
              <rect
                x="36"
                y="864"
                width="120"
                height="56"
                rx="6"
                fill="var(--bg-surface)"
                stroke="var(--border-strong)"
                strokeWidth="1.5"
              />
              <text
                x="96"
                y="886"
                fill="var(--text-primary)"
                fontSize="10"
                fontFamily="JetBrains Mono, monospace"
                fontWeight="700"
                textAnchor="middle"
              >
                КПП ВЪЕЗД #1
              </text>
              <text
                x="96"
                y="904"
                fill="#FF4F00"
                fontSize="8.5"
                fontFamily="JetBrains Mono, monospace"
                fontWeight="600"
                textAnchor="middle"
              >
                КАМЕРА ГОСНОМЕРА
              </text>

              {/* Barrier Terminal Base */}
              <rect x="40" y="842" width="16" height="16" rx="3" fill="#FF4F00" />

              {/* Barrier Arm at y=850 (flush start of vehicle route) */}
              <line
                id="entryBarrierArm"
                x1="48"
                y1="850"
                x2="144"
                y2="850"
                stroke="#FF4F00"
                strokeWidth="4.5"
                strokeLinecap="round"
                className={isBarrierOpen ? 'barrier-open' : ''}
              />
              <line
                x1="62"
                y1="850"
                x2="134"
                y2="850"
                stroke="#FFFFFF"
                strokeWidth="2"
                strokeDasharray="8 8"
                pointerEvents="none"
              />
            </g>

            {/* North Exit 1 (Upper right) */}
            <g id="exitNorth">
              <rect
                x="886"
                y="33"
                width="140"
                height="132"
                rx="8"
                fill="var(--bg-surface)"
                stroke="#10B981"
                strokeWidth="1.8"
              />
              <text
                x="956"
                y="90"
                fill="var(--text-primary)"
                fontSize="15"
                fontFamily="JetBrains Mono, monospace"
                fontWeight="700"
                textAnchor="middle"
              >
                ВЫХОД №1
              </text>
              <text
                x="956"
                y="114"
                fill="#10B981"
                fontSize="11.5"
                fontFamily="JetBrains Mono, monospace"
                fontWeight="600"
                textAnchor="middle"
              >
                ЭВАКУАЦИОННЫЙ ВЫХОД
              </text>
            </g>

            {/* Central Elevator Core */}
            <g id="elevatorCore">
              <rect
                x="886"
                y="437"
                width="140"
                height="105"
                rx="8"
                fill="var(--bg-surface)"
                stroke="#10B981"
                strokeWidth="1.8"
              />
              <text
                x="956"
                y="485"
                fill="var(--text-primary)"
                fontSize="14"
                fontFamily="JetBrains Mono, monospace"
                fontWeight="700"
                textAnchor="middle"
              >
                ЛИФТОВОЙ ХОЛЛ
              </text>
              <text
                x="956"
                y="510"
                fill="#10B981"
                fontSize="11.5"
                fontFamily="JetBrains Mono, monospace"
                fontWeight="600"
                textAnchor="middle"
              >
                ВЫХОД В БЦ • 24/7
              </text>
            </g>

            {/* South Exit 2 (Lower right) */}
            <g id="exitSouth">
              <rect
                x="886"
                y="814"
                width="140"
                height="132"
                rx="8"
                fill="var(--bg-surface)"
                stroke="#10B981"
                strokeWidth="1.8"
              />
              <text
                x="956"
                y="872"
                fill="var(--text-primary)"
                fontSize="15"
                fontFamily="JetBrains Mono, monospace"
                fontWeight="700"
                textAnchor="middle"
              >
                ВЫХОД №2
              </text>
              <text
                x="956"
                y="896"
                fill="#10B981"
                fontSize="11.5"
                fontFamily="JetBrains Mono, monospace"
                fontWeight="600"
                textAnchor="middle"
              >
                НА ТЕРРИТОРИЮ
              </text>
            </g>

            {/* 7. Pedestrian Safety Corridor Route */}
            {Boolean(targetBay && showPedPath && pedestrianPathD) && (
              <g id="pedestrianRouteGroup">
                <path
                  d={pedestrianPathD}
                  fill="none"
                  stroke="#10B981"
                  strokeOpacity="0.16"
                  strokeWidth="9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d={pedestrianPathD}
                  fill="none"
                  stroke="#10B981"
                  strokeWidth="2.4"
                  strokeDasharray="6 6"
                  className="cad-ped-flow"
                />
              </g>
            )}

            {/* 8. Vehicle Route (Corridor Glow + Solid Line + Animated Flow) */}
            {Boolean(targetBay && vehiclePathD) && (
              <g id="vehicleRouteGroup">
                <path
                  id="routeCorridorPath"
                  d={vehiclePathD}
                  fill="none"
                  stroke="#FF4F00"
                  strokeOpacity="0.15"
                  strokeWidth="22"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  ref={solidPathRef}
                  id="routeSolidPath"
                  d={vehiclePathD}
                  fill="none"
                  stroke="#FF4F00"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  id="routeFlowPath"
                  d={vehiclePathD}
                  fill="none"
                  stroke="#FFFFFF"
                  strokeWidth="2.2"
                  strokeDasharray="8 16"
                  className="cad-route-flow"
                />
              </g>
            )}

            {/* 9. Top-Down High-Precision CAD Vehicle */}
            {Boolean(targetBay && vehiclePathD) && (
              <g
                id="blueprintUserCar"
                transform={`translate(${carPos.x}, ${carPos.y}) rotate(${carPos.angle})`}
              >
                {/* Wheels */}
                <rect x="-17" y="-23" width="5" height="11" rx="2" fill="#18181B" />
                <rect x="12" y="-23" width="5" height="11" rx="2" fill="#18181B" />
                <rect x="-17" y="12" width="5" height="11" rx="2" fill="#18181B" />
                <rect x="12" y="12" width="5" height="11" rx="2" fill="#18181B" />

                {/* Chassis Body */}
                <rect
                  x="-14"
                  y="-27"
                  width="28"
                  height="54"
                  rx="8"
                  fill="var(--car-body)"
                  stroke="#FF4F00"
                  strokeWidth="2"
                />

                {/* Roof Cabin */}
                <rect
                  x="-10"
                  y="-13"
                  width="20"
                  height="28"
                  rx="5"
                  fill="var(--car-cabin)"
                  stroke="var(--border-strong)"
                  strokeWidth="1.2"
                />

                {/* Windshield */}
                <path
                  d="M -9 -11 L 9 -11 L 8 -5 L -8 -5 Z"
                  fill="#38BDF8"
                  opacity="0.8"
                />

                {/* Side Mirrors */}
                <rect x="-17" y="-12" width="3" height="5" rx="1.5" fill="var(--car-body)" />
                <rect x="14" y="-12" width="3" height="5" rx="1.5" fill="var(--car-body)" />

                {/* Front Headlights */}
                <circle cx="-8" cy="-26" r="2" fill="#FDE047" />
                <circle cx="8" cy="-26" r="2" fill="#FDE047" />

                {/* Rear Brakelights */}
                <rect x="-9" y="25" width="4" height="2" fill="#EF4444" />
                <rect x="5" y="25" width="4" height="2" fill="#EF4444" />
              </g>
            )}
          </svg>
        </div>
      </div>

      {/* Selected Bay Technical Inspector Card */}
      <div className="surface-card rounded-2xl p-5 overflow-hidden">
        {targetBay ? (
          <>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b min-w-0">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-14 h-14 rounded-xl bg-accent-orange flex flex-col items-center justify-center text-white font-mono shrink-0">
                  <span className="text-[10px] opacity-80">БОКС</span>
                  <span className="text-lg font-bold leading-none">{targetBay.code}</span>
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-display font-bold text-lg truncate">
                      Сектор {targetBay.row} • {targetBay.isXxl ? 'SUV XXL' : 'Стандарт'}
                    </h3>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold shrink-0 ${
                        targetBay.status === 'free'
                          ? 'bg-[#10B981]/15 text-[#10B981]'
                          : 'bg-zinc-500/20 text-zinc-400'
                      }`}
                    >
                      {targetBay.status === 'free' ? 'СВОБОДЕН' : 'ЗАНЯТ'}
                    </span>
                  </div>
                  <p className="text-xs text-sec mt-0.5 truncate">
                    {currentHub.name} • Уровень {currentLevel}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onAutoPickSlot}
                className="px-4 py-2.5 rounded-xl bg-accent-orange text-white font-mono font-bold text-xs flex items-center gap-1.5 shrink-0 active:scale-95 transition-transform cursor-pointer"
              >
                <span>Подобрать оптимальный</span>
                <span>→</span>
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 font-mono">
              <div className="surface-elevated p-3 rounded-xl min-w-0 overflow-hidden">
                <span className="text-[10px] text-mut uppercase block truncate">Габариты бокса</span>
                <strong className="text-xs sm:text-sm font-semibold mt-0.5 block truncate">
                  {targetBay.dims || '2.55 × 5.20 м'}
                </strong>
              </div>
              <div className="surface-elevated p-3 rounded-xl min-w-0 overflow-hidden">
                <span className="text-[10px] text-mut uppercase block truncate">До лифтового холла</span>
                <strong className="text-xs sm:text-sm font-semibold mt-0.5 block truncate">
                  {targetBay.distToLift || '34 м'}
                </strong>
              </div>
              <div className="surface-elevated p-3 rounded-xl min-w-0 overflow-hidden">
                <span className="text-[10px] text-mut uppercase block truncate">Энерго-терминал</span>
                <strong className="text-xs sm:text-sm font-semibold mt-0.5 block truncate">
                  {targetBay.evPower || 'Стандарт'}
                </strong>
              </div>
              <div className="surface-elevated p-3 rounded-xl min-w-0 overflow-hidden">
                <span className="text-[10px] text-mut uppercase block truncate">Базовая ставка</span>
                <strong className="text-xs sm:text-sm font-semibold accent-orange mt-0.5 block truncate">
                  {currentHub.hourlyRate} ₽ / час
                </strong>
              </div>
            </div>

            {/* Live Route & Occupancy Status Footer */}
            <div className="mt-4 pt-4 border-t flex flex-wrap items-center justify-between gap-3 text-xs font-mono">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2 h-2 rounded-full bg-[#10B981] animate-pulse shrink-0" />
                <span className="text-sec shrink-0">Траектория заезда:</span>
                <span className="font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                  КПП #1 → {targetBay.aisleName} → Бокс {targetBay.code}
                </span>
              </div>
              <div className="flex items-center gap-3 text-sec shrink-0">
                <span>
                  Пешком к лифту: <strong style={{ color: 'var(--text-primary)' }}>{targetBay.distToLift}</strong>
                </span>
                <span className="text-mut">•</span>
                <span>
                  Свободно на этаже:{' '}
                  <strong className="text-[#10B981]">
                    {bays.filter((b) => b.status === 'free').length} из {bays.length}
                  </strong>
                </span>
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b min-w-0">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-14 h-14 rounded-xl surface-elevated border border-dashed border-zinc-700 flex flex-col items-center justify-center text-sec font-mono shrink-0">
                  <span className="text-[10px] opacity-70">БОКС</span>
                  <span className="text-lg font-bold leading-none">—</span>
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-display font-bold text-lg truncate">
                      Машиноместо не выбрано
                    </h3>
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono font-semibold surface-elevated text-sec shrink-0">
                      ОЖИДАНИЕ ВЫБОРА
                    </span>
                  </div>
                  <p className="text-xs text-sec mt-0.5 truncate">
                    Нажмите на любое свободное место на интерактивной схеме выше или воспользуйтесь автоподбором
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onAutoPickSlot}
                className="px-4 py-2.5 rounded-xl bg-accent-orange text-white font-mono font-bold text-xs flex items-center gap-1.5 shrink-0 active:scale-95 transition-transform cursor-pointer"
              >
                <span>Подобрать оптимальный</span>
                <span>→</span>
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 font-mono">
              <div className="surface-elevated p-3 rounded-xl min-w-0 overflow-hidden">
                <span className="text-[10px] text-mut uppercase block truncate">Габариты бокса</span>
                <strong className="text-xs sm:text-sm font-semibold mt-0.5 block truncate text-mut">
                  —
                </strong>
              </div>
              <div className="surface-elevated p-3 rounded-xl min-w-0 overflow-hidden">
                <span className="text-[10px] text-mut uppercase block truncate">До лифтового холла</span>
                <strong className="text-xs sm:text-sm font-semibold mt-0.5 block truncate text-mut">
                  —
                </strong>
              </div>
              <div className="surface-elevated p-3 rounded-xl min-w-0 overflow-hidden">
                <span className="text-[10px] text-mut uppercase block truncate">Энерго-терминал</span>
                <strong className="text-xs sm:text-sm font-semibold mt-0.5 block truncate text-mut">
                  —
                </strong>
              </div>
              <div className="surface-elevated p-3 rounded-xl min-w-0 overflow-hidden">
                <span className="text-[10px] text-mut uppercase block truncate">Базовая ставка</span>
                <strong className="text-xs sm:text-sm font-semibold accent-orange mt-0.5 block truncate">
                  {currentHub.hourlyRate} ₽ / час
                </strong>
              </div>
            </div>

            <div className="mt-4 pt-4 border-t flex flex-wrap items-center justify-between gap-3 text-xs font-mono">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2 h-2 rounded-full bg-zinc-600 shrink-0" />
                <span className="text-sec shrink-0">Траектория заезда:</span>
                <span className="text-mut truncate">
                  Выберите место на схеме для построения навигации
                </span>
              </div>
              <div className="flex items-center gap-3 text-sec shrink-0">
                <span>
                  Свободно на этаже:{' '}
                  <strong className="text-[#10B981]">
                    {bays.filter((b) => b.status === 'free').length} из {bays.length}
                  </strong>
                </span>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
