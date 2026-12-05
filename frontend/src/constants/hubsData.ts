import type { HubData, ParkingBay, CityCode } from '../types/parking'

export const HUBS_DATA: Record<string, HubData> = {
  // МОСКВА (moscow)
  oruzheiny: {
    id: 'oruzheiny',
    city: 'moscow',
    indexStr: '01',
    name: 'БЦ «Оружейный»',
    district: 'м. Маяковская • Садовое кольцо',
    address: 'Москва, Оружейный пер., 41',
    ceiling: '2.40 м',
    hourlyRate: 290,
    dailyRate: 1850,
    monthlyRate: 21900,
    occupiedSeeds: [1, 4, 7, 11, 14, 18],
  },
  city: {
    id: 'city',
    city: 'moscow',
    indexStr: '02',
    name: 'ММДЦ «Москва-Сити» Башня Федерация',
    district: 'м. Выставочная • Пресненская наб.',
    address: 'Москва, Пресненская наб., 12',
    ceiling: '2.50 м',
    hourlyRate: 350,
    dailyRate: 2400,
    monthlyRate: 28500,
    occupiedSeeds: [0, 2, 5, 8, 12, 17, 19],
  },
  belaya: {
    id: 'belaya',
    city: 'moscow',
    indexStr: '03',
    name: 'БЦ «Белая Площадь»',
    district: 'м. Белорусская • Лесная ул.',
    address: 'Москва, Лесная ул., 5',
    ceiling: '2.30 м',
    hourlyRate: 260,
    dailyRate: 1700,
    monthlyRate: 19900,
    occupiedSeeds: [3, 6, 9, 13, 16],
  },
  aviapark: {
    id: 'aviapark',
    city: 'moscow',
    indexStr: '04',
    name: 'Авиапарк Юг',
    district: 'м. ЦСКА • Ходынское поле',
    address: 'Москва, Ходынский бул., 4',
    ceiling: '2.60 м',
    hourlyRate: 180,
    dailyRate: 1450,
    monthlyRate: 16900,
    occupiedSeeds: [2, 7, 10, 15],
  },
  paveletskaya: {
    id: 'paveletskaya',
    city: 'moscow',
    indexStr: '05',
    name: 'Павелецкая Плаза',
    district: 'м. Павелецкая • Садовое кольцо',
    address: 'Москва, Павелецкая пл., 3',
    ceiling: '2.40 м',
    hourlyRate: 300,
    dailyRate: 2100,
    monthlyRate: 24500,
    occupiedSeeds: [1, 5, 6, 12, 14],
  },
  skolkovo: {
    id: 'skolkovo',
    city: 'moscow',
    indexStr: '06',
    name: 'Сколково Парк',
    district: 'МЦД Сколково • Инновационный центр',
    address: 'Москва, Большой бул., 42',
    ceiling: '2.55 м',
    hourlyRate: 210,
    dailyRate: 1500,
    monthlyRate: 17500,
    occupiedSeeds: [0, 4, 9, 14],
  },
  zaryadye: {
    id: 'zaryadye',
    city: 'moscow',
    indexStr: '07',
    name: 'Зарядье Паркинг',
    district: 'м. Китай-Город • ул. Варварка',
    address: 'Москва, ул. Варварка, 6 стр. 1',
    ceiling: '2.30 м',
    hourlyRate: 380,
    dailyRate: 2650,
    monthlyRate: 32000,
    occupiedSeeds: [0, 1, 3, 6, 10, 15],
  },
  vtbarena: {
    id: 'vtbarena',
    city: 'moscow',
    indexStr: '08',
    name: 'ВТБ Арена Парк',
    district: 'м. Динамо • Ленинградский пр-т',
    address: 'Москва, Ленинградский пр-т, 36',
    ceiling: '2.45 м',
    hourlyRate: 250,
    dailyRate: 1750,
    monthlyRate: 20500,
    occupiedSeeds: [4, 8, 13, 17],
  },

  // САНКТ-ПЕТЕРБУРГ (spb)
  lakhta: {
    id: 'lakhta',
    city: 'spb',
    indexStr: '01',
    name: 'Лахта Центр',
    district: 'м. Беговая • Приморский пр-т',
    address: 'Санкт-Петербург, Высотная ул., 1',
    ceiling: '2.60 м',
    hourlyRate: 240,
    dailyRate: 1650,
    monthlyRate: 19500,
    occupiedSeeds: [1, 3, 7, 12, 16],
  },
  senator: {
    id: 'senator',
    city: 'spb',
    indexStr: '02',
    name: 'БЦ «Сенатор» Большой пр. П.С.',
    district: 'м. Петроградская • Петроградская сторона',
    address: 'Санкт-Петербург, Большой пр. П.С., 18А',
    ceiling: '2.35 м',
    hourlyRate: 210,
    dailyRate: 1500,
    monthlyRate: 17800,
    occupiedSeeds: [0, 4, 9, 14, 18],
  },
  galeria: {
    id: 'galeria',
    city: 'spb',
    indexStr: '03',
    name: 'ТРЦ «Галерея» Лиговский',
    district: 'м. Площадь Восстания • Лиговский пр-т',
    address: 'Санкт-Петербург, Лиговский пр-т, 30А',
    ceiling: '2.40 м',
    hourlyRate: 250,
    dailyRate: 1750,
    monthlyRate: 21000,
    occupiedSeeds: [2, 5, 8, 11, 15, 19],
  },
  newholland: {
    id: 'newholland',
    city: 'spb',
    indexStr: '04',
    name: 'Новая Голландия • Адмиралтейский',
    district: 'Адмиралтейский р-н • пл. Труда',
    address: 'Санкт-Петербург, наб. Адмиралтейского канала, 2',
    ceiling: '2.30 м',
    hourlyRate: 290,
    dailyRate: 1950,
    monthlyRate: 23500,
    occupiedSeeds: [1, 6, 10, 13, 17],
  },
  pulkovo: {
    id: 'pulkovo',
    city: 'spb',
    indexStr: '05',
    name: 'Пулково Sky • Аэропорт',
    district: 'Московский р-н • Пулковское ш.',
    address: 'Санкт-Петербург, Пулковское ш., 40к4',
    ceiling: '2.65 м',
    hourlyRate: 160,
    dailyRate: 1350,
    monthlyRate: 15500,
    occupiedSeeds: [3, 8, 14],
  },
  nevsky: {
    id: 'nevsky',
    city: 'spb',
    indexStr: '06',
    name: 'Невский Центр • Восстания',
    district: 'м. Площадь Восстания • Невский пр-т',
    address: 'Санкт-Петербург, Невский пр-т, 114–116',
    ceiling: '2.35 м',
    hourlyRate: 270,
    dailyRate: 1850,
    monthlyRate: 22500,
    occupiedSeeds: [0, 2, 6, 9, 12, 16],
  },
}

export function getCityHubs(cityCode: CityCode): HubData[] {
  return Object.values(HUBS_DATA).filter((h) => h.city === cityCode)
}

export function generateBaysForHub(hubId: string, level: string): ParkingBay[] {
  const hub = HUBS_DATA[hubId] || HUBS_DATA['oruzheiny']
  const lvlIdx = level === '-1' ? 0 : level === '-2' ? 1 : 2
  const colCenters = [240, 385, 530, 675, 820]
  const rowConfigs = [
    { rowIdx: 0, sector: 'A', numOffset: 1, yTop: 33, yBottom: 165, yCenter: 99, aisleY: 235, aisleName: 'ПРОЕЗД А (СЕВЕР)', entryDirY: -1, parkedAngle: 0, openEdge: 'bottom' as const },
    { rowIdx: 1, sector: 'A', numOffset: 6, yTop: 305, yBottom: 437, yCenter: 371, aisleY: 235, aisleName: 'ПРОЕЗД А (СЕВЕР)', entryDirY: 1, parkedAngle: 180, openEdge: 'top' as const },
    { rowIdx: 2, sector: 'B', numOffset: 1, yTop: 542, yBottom: 674, yCenter: 608, aisleY: 744, aisleName: 'ПРОЕЗД Б (ЮГ)', entryDirY: -1, parkedAngle: 0, openEdge: 'bottom' as const },
    { rowIdx: 3, sector: 'B', numOffset: 6, yTop: 814, yBottom: 946, yCenter: 880, aisleY: 744, aisleName: 'ПРОЕЗД Б (ЮГ)', entryDirY: 1, parkedAngle: 180, openEdge: 'top' as const },
  ]

  const bays: ParkingBay[] = []
  for (let i = 0; i < 20; i++) {
    const rIndex = Math.floor(i / 5)
    const cIndex = i % 5
    const cfg = rowConfigs[rIndex]
    const slotNum = cfg.numOffset + cIndex
    const numStr = String(slotNum).padStart(2, '0')
    const code = `${cfg.sector}-${numStr}`
    const xCenter = colCenters[cIndex]

    const hasEv = cIndex === 1 || cIndex === 2 || (level === '-3' && cIndex % 2 === 0)
    const isXxl = cIndex === 0 || cIndex === 4 || level === '-2'
    const isNearLift = cIndex >= 3
    const isOccupiedSeed = hub.occupiedSeeds.includes((i + lvlIdx * 3) % 20)

    const walkMeters = Math.round((904 - xCenter) / 14 + (rIndex === 0 || rIndex === 3 ? 12 : 4))

    bays.push({
      code,
      row: cfg.sector,
      rowIdx: rIndex,
      colIndex: cIndex,
      xCenter,
      yTop: cfg.yTop,
      yBottom: cfg.yBottom,
      yCenter: cfg.yCenter,
      aisleY: cfg.aisleY,
      aisleName: cfg.aisleName,
      entryDirY: cfg.entryDirY,
      parkedAngle: cfg.parkedAngle,
      openEdge: cfg.openEdge,
      status: isOccupiedSeed && code !== 'A-03' ? 'occupied' : 'free',
      hasEv,
      isXxl,
      isNearLift,
      walkMeters,
      dims: isXxl ? '2.90 × 5.70 м' : '2.55 × 5.20 м',
      distToLift: `${walkMeters} м`,
      evPower: hasEv ? 'Type 2 • 22 кВт' : 'Стандарт (без ЭЗС)',
    })
  }

  // Right-wing terminal parking bays replacing former utility modules (A-11 and B-11)
  const isA11Occupied = hub.occupiedSeeds.includes((20 + lvlIdx) % 20)
  const isB11Occupied = hub.occupiedSeeds.includes((21 + lvlIdx) % 20)

  bays.push({
    code: 'A-11',
    row: 'A',
    rowIdx: 1,
    colIndex: 5,
    xCenter: 956,
    yTop: 171,
    yBottom: 303,
    yCenter: 237,
    aisleY: 235,
    aisleName: 'ПРОЕЗД А (СЕВЕР)',
    entryDirY: 0,
    parkedAngle: 90,
    openEdge: 'left' as const,
    status: isA11Occupied ? 'occupied' : 'free',
    hasEv: true,
    isXxl: true,
    isNearLift: true,
    walkMeters: 6,
    dims: '3.00 × 5.80 м',
    distToLift: '6 м',
    evPower: 'Type 2 • 22 кВт',
  })

  bays.push({
    code: 'B-11',
    row: 'B',
    rowIdx: 2,
    colIndex: 5,
    xCenter: 956,
    yTop: 678,
    yBottom: 810,
    yCenter: 744,
    aisleY: 744,
    aisleName: 'ПРОЕЗД Б (ЮГ)',
    entryDirY: 0,
    parkedAngle: 90,
    openEdge: 'left' as const,
    status: isB11Occupied ? 'occupied' : 'free',
    hasEv: true,
    isXxl: true,
    isNearLift: true,
    walkMeters: 8,
    dims: '3.00 × 5.80 м',
    distToLift: '8 м',
    evPower: 'Type 2 • 22 кВт',
  })

  return bays
}
