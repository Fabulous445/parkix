export interface HubDefinition {
  id: string
  city: 'moscow' | 'spb'
  indexStr: string
  name: string
  district: string
  address: string
  ceiling: string
  hourlyRate: number
  dailyRate: number
  monthlyRate: number
  occupiedSeeds: number[]
}

export const DEFAULT_HUBS: HubDefinition[] = [
  // МОСКВА (moscow)
  {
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
  {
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
  {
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
  {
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
  {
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
  {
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
  {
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
  {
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
  {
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
  {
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
  {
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
  {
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
  {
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
  {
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
]

export interface HubSpotSeed {
  id: string
  code: string
  slotCode: string
  name: string
  capacity: number
  equipment: string[]
  status: string
  note: string | null
  zone: string
  hourlyRate: number
  locationHint: string
  features: string[]
  hubId: string
  city: 'moscow' | 'spb'
  level: string
  sector: string
  isEv: boolean
  isXxl: boolean
  isNearLift: boolean
  walkMeters: number
}

export function generateAllHubSpots(): HubSpotSeed[] {
  const colCenters = [240, 385, 530, 675, 820]
  const rowConfigs = [
    { rowIdx: 0, sector: 'A', numOffset: 1, openEdge: 'bottom' },
    { rowIdx: 1, sector: 'A', numOffset: 6, openEdge: 'top' },
    { rowIdx: 2, sector: 'B', numOffset: 1, openEdge: 'bottom' },
    { rowIdx: 3, sector: 'B', numOffset: 6, openEdge: 'top' },
  ]
  const levels = ['-1', '-2', '-3']
  const spots: HubSpotSeed[] = []

  for (const hub of DEFAULT_HUBS) {
    for (let lvlIdx = 0; lvlIdx < levels.length; lvlIdx++) {
      const lvl = levels[lvlIdx]
      for (let i = 0; i < 20; i++) {
        const rIndex = Math.floor(i / 5)
        const cIndex = i % 5
        const cfg = rowConfigs[rIndex]
        const slotNum = cfg.numOffset + cIndex
        const numStr = String(slotNum).padStart(2, '0')
        const slotCode = `${cfg.sector}-${numStr}`
        const xCenter = colCenters[cIndex]

        const hasEv = cIndex === 1 || cIndex === 2 || (lvl === '-3' && cIndex % 2 === 0)
        const isXxl = cIndex === 0 || cIndex === 4 || lvl === '-2'
        const isNearLift = cIndex >= 3
        const isOccupiedSeed = hub.occupiedSeeds.includes((i + lvlIdx * 3) % 20)
        const walkMeters = Math.round((904 - xCenter) / 14 + (rIndex === 0 || rIndex === 3 ? 12 : 4))

        const features: string[] = ['covered']
        if (hasEv) features.push('ev_charging')
        if (isXxl) features.push('oversized_suv')
        if (isNearLift) features.push('near_elevator')

        const uniqueCode = `${hub.id}-${lvl}-${slotCode}`
        spots.push({
          id: `sp-${uniqueCode}`,
          code: uniqueCode,
          slotCode,
          name: `${hub.name} (Ур.${lvl}, Бокс ${slotCode})`,
          capacity: 1,
          equipment: hasEv ? ['ev_charging', 'covered'] : ['covered'],
          status: isOccupiedSeed && slotCode !== 'A-03' ? 'reserved' : 'available',
          note: `${hub.district}. Потолок ${hub.ceiling}. Дистанция до лифта: ${walkMeters}м.`,
          zone: 'business',
          hourlyRate: hub.hourlyRate,
          locationHint: `${hub.address}, Уровень ${lvl}, Сектор ${cfg.sector}`,
          features,
          hubId: hub.id,
          city: hub.city,
          level: lvl,
          sector: cfg.sector,
          isEv: hasEv,
          isXxl: isXxl,
          isNearLift: isNearLift,
          walkMeters,
        })
      }
    }
  }

  return spots
}
