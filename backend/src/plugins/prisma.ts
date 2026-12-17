import fp from 'fastify-plugin'
import type { FastifyInstance } from 'fastify'
import { DEFAULT_HUBS, generateAllHubSpots } from '../constants/hubs.js'

// In-memory fallback database store
interface InMemUser {
  id: string
  email: string
  name: string | null
  login: string
  phone: string | null
  role: string
  vehiclePlate: string | null
  passwordHash: string
  salt: string | null
  city?: string
  walletBalance?: number
  createdAt: Date
  updatedAt: Date
}

interface InMemCar {
  id: string
  userId: string
  plate: string
  model: string
  vehClass: string
  cityTag: string
  createdAt: Date
  updatedAt: Date
}

interface InMemHub {
  id: string
  city: string
  name: string
  district: string
  address: string
  ceiling: string
  hourlyRate: number
  dailyRate: number
  monthlyRate: number
  occupiedSeeds: number[]
  createdAt: Date
  updatedAt: Date
}

interface InMemSession {
  id: string
  tokenHash: string
  userId: string
  expiresAt: Date
  createdAt: Date
  lastUsedAt: Date
  userAgent: string | null
  ipAddress: string | null
}
interface InMemRoom {
  id: string
  code: string
  name: string
  capacity: number
  equipment: string[]
  status: string
  note: string | null
  zone?: string
  hourlyRate?: number
  locationHint?: string
  features?: string[]
  hubId?: string | null
  city?: string
  level?: string
  sector?: string
  slotCode?: string | null
  isEv?: boolean
  isXxl?: boolean
  isNearLift?: boolean
  walkMeters?: number
  createdAt: Date
  updatedAt: Date
}
interface InMemBooking {
  id: string
  title: string
  type: string
  roomId: string
  userId: string | null
  organizerName: string | null
  organizerEmail: string | null
  startTime: Date
  endTime: Date
  status: string
  prepMinutesBefore: number
  prepMinutesAfter: number
  vehiclePlate?: string
  totalAmount?: number
  paidAmount?: number
  pinCode?: string | null
  qrToken?: string | null
  isOvertime?: boolean
  extendedCount?: number
  createdAt: Date
  updatedAt: Date
}

class InMemoryPrismaClient {
  public readonly _isInMemory = true
  public sessions: InMemSession[] = []

  public hubs: InMemHub[] = DEFAULT_HUBS.map((h) => ({
    ...h,
    createdAt: new Date(),
    updatedAt: new Date(),
  }))

  public cars: InMemCar[] = [
    {
      id: 'car-1',
      userId: '10000001',
      plate: 'А 777 МР 97',
      model: 'Zeekr 001',
      vehClass: 'ev',
      cityTag: 'МСК',
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      id: 'car-2',
      userId: '10000001',
      plate: 'В 911 ОО 178',
      model: 'BMW X5 M50d',
      vehClass: 'suv',
      cityTag: 'СПБ',
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ]

  public users: InMemUser[] = [
    {
      id: 'u-1',
      login: '10000001',
      email: 'driver1@parkix.ru',
      name: 'Александр Волков',
      phone: '+7 (999) 842-10-77',
      role: 'user',
      vehiclePlate: 'А 777 МР 97',
      city: 'moscow',
      walletBalance: 4850,
      passwordHash: 'pbkdf2$100000$1112131415161718191a1b1c1d1e1f20$d7a0b3478f020f2d2433f0880d57a5f36dfceb4dad92c0e8f619da37de035b51',
      salt: '1112131415161718191a1b1c1d1e1f20',
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      id: 'u-3',
      login: '10000002',
      email: 'driver2@parkix.ru',
      name: 'Елена Васильева (Водитель)',
      phone: '+7 (999) 222-33-44',
      role: 'user',
      vehiclePlate: 'О 123 ОО 777',
      city: 'moscow',
      walletBalance: 3200,
      passwordHash: 'pbkdf2$100000$1112131415161718191a1b1c1d1e1f20$d7a0b3478f020f2d2433f0880d57a5f36dfceb4dad92c0e8f619da37de035b51',
      salt: '1112131415161718191a1b1c1d1e1f20',
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ]

  public rooms: InMemRoom[] = this.initInitialRooms()

  private initInitialRooms(): InMemRoom[] {
    return [
      ...DEFAULT_SEED_SPOTS.map((s) => ({
        ...s,
        createdAt: new Date(),
        updatedAt: new Date(),
      })),
      ...generateAllHubSpots().map((s) => ({
        ...s,
        createdAt: new Date(),
        updatedAt: new Date(),
      })),
    ]
  }

  private _legacyRooms = [
    // 1. Зона: «Бизнес-Сити» (BC-01 .. BC-05, 200 ₽/ч)
    {
      id: 'sp-bc-01',
      code: 'BC-01',
      name: 'Бизнес-Сити #BC-01 (VIP Ближнее)',
      capacity: 1,
      equipment: ['ev_charging', 'covered'],
      status: 'available',
      note: 'Широкое место 2.8м, подземный паркинг БЦ',
      zone: 'business',
      hourlyRate: 200,
      locationHint: 'Подземный паркинг, сектор A, у скоростного лифта БЦ',
      features: ['ev_charging', 'oversized_suv', 'covered'],
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      id: 'sp-bc-02',
      code: 'BC-02',
      name: 'Бизнес-Сити #BC-02 (Стандарт)',
      capacity: 1,
      equipment: ['covered'],
      status: 'reserved',
      note: 'Удобный заезд с бульвара',
      zone: 'business',
      hourlyRate: 200,
      locationHint: 'Подземный паркинг, сектор A, ряд 2',
      features: ['covered', 'oversized_suv'],
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      id: 'sp-bc-03',
      code: 'BC-03',
      name: 'Бизнес-Сити #BC-03 (Электро-зарядка 22kW)',
      capacity: 1,
      equipment: ['ev_charging', 'covered'],
      status: 'available',
      note: 'Зарядная станция Type 2 / CCS2',
      zone: 'business',
      hourlyRate: 220,
      locationHint: 'Подземный паркинг, сектор A, зарядная колонна #3',
      features: ['ev_charging', 'covered'],
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      id: 'sp-bc-04',
      code: 'BC-04',
      name: 'Бизнес-Сити #BC-04 (Кроссовер/SUV)',
      capacity: 1,
      equipment: ['oversized_suv', 'covered'],
      status: 'available',
      note: 'Идеально для кроссоверов, SUV и крупногабаритных авто',
      zone: 'business',
      hourlyRate: 200,
      locationHint: 'Подземный паркинг, сектор B, увеличенная ширина 2.9м',
      features: ['oversized_suv', 'covered'],
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      id: 'sp-bc-05',
      code: 'BC-05',
      name: 'Бизнес-Сити #BC-05 (Доступная среда)',
      capacity: 1,
      equipment: ['disabled', 'covered'],
      status: 'available',
      note: 'Спецместо с широким интервалом посадки',
      zone: 'business',
      hourlyRate: 200,
      locationHint: 'Подземный паркинг, 10 метров до пандуса и лифта',
      features: ['disabled', 'covered'],
      createdAt: new Date(),
      updatedAt: new Date(),
    },

    // 2. Зона: «Шопинг и Досуг» (SD-01 .. SD-05, 100 ₽/ч)
    {
      id: 'sp-sd-01',
      code: 'SD-01',
      name: 'Шопинг & Досуг #SD-01 (Семейный кроссовер)',
      capacity: 1,
      equipment: ['oversized_suv', 'covered'],
      status: 'available',
      note: 'Широкое парковочное место для семейных авто с детьми',
      zone: 'shopping',
      hourlyRate: 100,
      locationHint: 'ТЦ Атриум, Уровень 2, Сектор B, прямо у лифта №1',
      features: ['oversized_suv', 'covered'],
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      id: 'sp-sd-02',
      code: 'SD-02',
      name: 'Шопинг & Досуг #SD-02 (Быстрая зарядка)',
      capacity: 1,
      equipment: ['ev_charging', 'covered'],
      status: 'available',
      note: 'Быстрая зарядка на время покупок и кино (до 50 kW)',
      zone: 'shopping',
      hourlyRate: 120,
      locationHint: 'ТЦ Атриум, Уровень 1, у центрального входа в гипермаркет',
      features: ['ev_charging', 'covered'],
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      id: 'sp-sd-03',
      code: 'SD-03',
      name: 'Шопинг & Досуг #SD-03 (Детская зона)',
      capacity: 1,
      equipment: ['oversized_suv', 'covered'],
      status: 'reserved',
      note: 'Ближайший выход к кинотеатру и детскому парку',
      zone: 'shopping',
      hourlyRate: 100,
      locationHint: 'ТЦ Атриум, Уровень 3, сектор C',
      features: ['oversized_suv', 'covered'],
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      id: 'sp-sd-04',
      code: 'SD-04',
      name: 'Шопинг & Досуг #SD-04 (Доступная среда)',
      capacity: 1,
      equipment: ['disabled', 'covered'],
      status: 'available',
      note: 'Спецразметка, прямой доступ без порогов к лифту',
      zone: 'shopping',
      hourlyRate: 100,
      locationHint: 'ТЦ Атриум, Уровень 1, 15 метров до входа',
      features: ['disabled', 'covered'],
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      id: 'sp-sd-05',
      code: 'SD-05',
      name: 'Шопинг & Досуг #SD-05 (Стандарт)',
      capacity: 1,
      equipment: ['covered'],
      status: 'available',
      note: 'Крытая парковка ТЦ',
      zone: 'shopping',
      hourlyRate: 100,
      locationHint: 'ТЦ Атриум, Уровень -1, крытый паркинг, ряд 4',
      features: ['covered'],
      createdAt: new Date(),
      updatedAt: new Date(),
    },

    // 3. Зона: «Хаб / Вокзал» (HB-01 .. HB-05, 150 ₽/ч)
    {
      id: 'sp-hb-01',
      code: 'HB-01',
      name: 'Хаб / Вокзал #HB-01 (Экспресс-встреча)',
      capacity: 1,
      equipment: ['oversized_suv'],
      status: 'available',
      note: 'Удобно для быстрой высадки и встречи пассажиров',
      zone: 'hub',
      hourlyRate: 150,
      locationHint: 'Привокзальная площадь, экспресс-линия высадки',
      features: ['oversized_suv'],
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      id: 'sp-hb-02',
      code: 'HB-02',
      name: 'Хаб / Вокзал #HB-02 (Короткая стоянка)',
      capacity: 1,
      equipment: ['covered'],
      status: 'reserved',
      note: 'Крытая галерея терминала прибытия',
      zone: 'hub',
      hourlyRate: 150,
      locationHint: 'Терминал А, 1-я линия у главного входа',
      features: ['covered', 'oversized_suv'],
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      id: 'sp-hb-03',
      code: 'HB-03',
      name: 'Хаб / Вокзал #HB-03 (Электрозарядка Hub)',
      capacity: 1,
      equipment: ['ev_charging'],
      status: 'available',
      note: 'Быстрая экспресс-зарядка электромобилей и такси',
      zone: 'hub',
      hourlyRate: 170,
      locationHint: 'Терминал B, зарядная станция 50kW',
      features: ['ev_charging'],
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      id: 'sp-hb-04',
      code: 'HB-04',
      name: 'Хаб / Вокзал #HB-04 (Кроссовер/Минивэн)',
      capacity: 1,
      equipment: ['oversized_suv'],
      status: 'available',
      note: 'Увеличенная длина для авто с багажниками на крыше',
      zone: 'hub',
      hourlyRate: 150,
      locationHint: 'Открытая площадь, сектор встреч',
      features: ['oversized_suv'],
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      id: 'sp-hb-05',
      code: 'HB-05',
      name: 'Хаб / Вокзал #HB-05 (Доступная среда)',
      capacity: 1,
      equipment: ['disabled'],
      status: 'available',
      note: 'Ближайшее место к пандусу зала ожидания',
      zone: 'hub',
      hourlyRate: 150,
      locationHint: 'Терминал А, специальный сектор',
      features: ['disabled'],
      createdAt: new Date(),
      updatedAt: new Date(),
    },

    // 4. Зона: «Спальный Комфорт» (SK-01 .. SK-05, 50 ₽/ч)
    {
      id: 'sp-sk-01',
      code: 'SK-01',
      name: 'Спальный Комфорт #SK-01 (Семейный паркинг)',
      capacity: 1,
      equipment: ['oversized_suv', 'covered'],
      status: 'available',
      note: 'Крытый отапливаемый бокс в ЖК, защита от эвакуаторов и непогоды',
      zone: 'residential',
      hourlyRate: 50,
      locationHint: 'ЖК Новый Квартал, многоуровневый паркинг, этаж 2, бокс 12',
      features: ['oversized_suv', 'covered'],
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      id: 'sp-sk-02',
      code: 'SK-02',
      name: 'Спальный Комфорт #SK-02 (Ночной тариф)',
      capacity: 1,
      equipment: ['oversized_suv'],
      status: 'available',
      note: 'Ночная стоянка с 20:00 до 08:00 (300 ₽/ночь)',
      zone: 'residential',
      hourlyRate: 50,
      locationHint: 'ЖК Новый Квартал, шлагбаум №1, охраняемая площадка',
      features: ['oversized_suv'],
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      id: 'sp-sk-03',
      code: 'SK-03',
      name: 'Спальный Комфорт #SK-03 (Электромобиль)',
      capacity: 1,
      equipment: ['ev_charging', 'covered'],
      status: 'available',
      note: 'Ночная зарядка от розетки 7.4 kW / 220V',
      zone: 'residential',
      hourlyRate: 70,
      locationHint: 'ЖК Новый Квартал, тёплый бокс с розеткой Type 2',
      features: ['ev_charging', 'covered'],
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      id: 'sp-sk-04',
      code: 'SK-04',
      name: 'Спальный Комфорт #SK-04 (Уборка снега/Ремонт)',
      capacity: 1,
      equipment: ['covered'],
      status: 'maintenance',
      note: 'Плановая механизированная уборка снега и ремонт покрытия',
      zone: 'residential',
      hourlyRate: 50,
      locationHint: 'ЖК Новый Квартал, ряд 4',
      features: ['covered'],
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      id: 'sp-sk-05',
      code: 'SK-05',
      name: 'Спальный Комфорт #SK-05 (Крытый бокс)',
      capacity: 1,
      equipment: ['covered', 'oversized_suv'],
      status: 'available',
      note: 'Индивидуальный гаражный бокс со шлагбаумом',
      zone: 'residential',
      hourlyRate: 50,
      locationHint: 'ЖК Новый Квартал, отапливаемый бокс №5',
      features: ['covered', 'oversized_suv'],
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ]

  public bookings: InMemBooking[] = this.initInitialBookings()

  private initInitialBookings(): InMemBooking[] {
    const now = new Date()
    const currentYear = now.getFullYear()
    const currentMonth = now.getMonth()
    const currentDate = now.getDate()

    return [
      {
        id: 'bk-active-1',
        title: 'Стоянка автомобиля',
        type: 'standard',
        roomId: 'sp-sd-01',
        userId: '10000001',
        organizerName: 'Алексей Морозов',
        organizerEmail: 'alexey@parkix.ru',
        vehiclePlate: 'А 777 АА 11',
        startTime: new Date(currentYear, currentMonth, currentDate, now.getHours() - 1, 0),
        endTime: new Date(currentYear, currentMonth, currentDate, now.getHours() + 1, 0),
        status: 'confirmed',
        prepMinutesBefore: 0,
        prepMinutesAfter: 0,
        totalAmount: 200,
        isOvertime: false,
        extendedCount: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: 'bk-sample-2',
        title: 'Стоянка в Бизнес-Сити',
        type: 'standard',
        roomId: 'sp-bc-02',
        userId: '10000002',
        organizerName: 'Сергей Николаев',
        organizerEmail: 'sergey@parkix.ru',
        vehiclePlate: 'В 999 ВВ 77',
        startTime: new Date(currentYear, currentMonth, currentDate, 10, 0),
        endTime: new Date(currentYear, currentMonth, currentDate, 14, 0),
        status: 'confirmed',
        prepMinutesBefore: 0,
        prepMinutesAfter: 0,
        totalAmount: 800,
        isOvertime: false,
        extendedCount: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: 'bk-sample-3',
        title: 'Краткосрочная стоянка у вокзала',
        type: 'standard',
        roomId: 'sp-hb-02',
        userId: '10000003',
        organizerName: 'Дмитрий Волков',
        organizerEmail: 'dmitry@parkix.ru',
        vehiclePlate: 'О 123 ОО 777',
        startTime: new Date(currentYear, currentMonth, currentDate, 12, 0),
        endTime: new Date(currentYear, currentMonth, currentDate, 13, 30),
        status: 'confirmed',
        prepMinutesBefore: 0,
        prepMinutesAfter: 0,
        totalAmount: 225,
        isOvertime: false,
        extendedCount: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]
  }

  session = {
    findMany: async (args?: any) => {
      let res = [...this.sessions]
      if (args?.where) {
        if (args.where.userId) res = res.filter((s) => s.userId === args.where.userId)
      }
      return res
    },
    findUnique: async (args: { where: { tokenHash?: string; id?: string }; include?: any }) => {
      const s = this.sessions.find(
        (item) =>
          (args.where.tokenHash && item.tokenHash === args.where.tokenHash) ||
          (args.where.id && item.id === args.where.id)
      )
      if (!s) return null
      if (args.include?.user) {
        const u = this.users.find((user) => user.id === s.userId)
        return { ...s, user: u || null }
      }
      return s
    },
    findFirst: async (args?: any) => {
      let res = [...this.sessions]
      if (args?.where) {
        if (args.where.tokenHash) res = res.filter((s) => s.tokenHash === args.where.tokenHash)
        if (args.where.userId) res = res.filter((s) => s.userId === args.where.userId)
        if (args.where.expiresAt?.gt) {
          const now = new Date(args.where.expiresAt.gt).getTime()
          res = res.filter((s) => new Date(s.expiresAt).getTime() > now)
        }
      }
      const s = res[0] || null
      if (!s) return null
      if (args?.include?.user) {
        const u = this.users.find((user) => user.id === s.userId)
        return { ...s, user: u || null }
      }
      return s
    },
    create: async (args: { data: any }) => {
      const s: InMemSession = {
        id: `sess-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        userAgent: null,
        ipAddress: null,
        ...args.data,
        createdAt: new Date(),
        lastUsedAt: new Date(),
      }
      this.sessions.push(s)
      return s
    },
    update: async (args: { where: { id?: string; tokenHash?: string }; data: any }) => {
      const idx = this.sessions.findIndex(
        (s) =>
          (args.where.id && s.id === args.where.id) ||
          (args.where.tokenHash && s.tokenHash === args.where.tokenHash)
      )
      if (idx === -1) throw new Error('Session not found')
      this.sessions[idx] = { ...this.sessions[idx], ...args.data }
      return this.sessions[idx]
    },
    delete: async (args: { where: { id?: string; tokenHash?: string } }) => {
      const idx = this.sessions.findIndex(
        (s) =>
          (args.where.id && s.id === args.where.id) ||
          (args.where.tokenHash && s.tokenHash === args.where.tokenHash)
      )
      if (idx === -1) return null
      const [deleted] = this.sessions.splice(idx, 1)
      return deleted
    },
    deleteMany: async (args?: { where?: { userId?: string; expiresAt?: any } }) => {
      const initialLen = this.sessions.length
      if (args?.where) {
        this.sessions = this.sessions.filter((s) => {
          if (args.where?.userId && s.userId === args.where.userId) return false
          if (args.where?.expiresAt?.lt && new Date(s.expiresAt).getTime() < new Date(args.where.expiresAt.lt).getTime()) return false
          return true
        })
      } else {
        this.sessions = []
      }
      return { count: initialLen - this.sessions.length }
    },
  }

  user = {
    findMany: async (args?: any) => {
      let res = [...this.users]
      if (args?.where) {
        if (args.where.role) res = res.filter((u) => u.role === args.where.role)
        if (args.where.email) res = res.filter((u) => u.email === args.where.email)
        if (args.where.login) res = res.filter((u) => u.login === args.where.login)
      }
      if (args?.select) {
        return res.map((u) => {
          const item: any = {}
          for (const k in args.select) item[k] = (u as any)[k]
          return item
        })
      }
      return res
    },
    findUnique: async (args: { where: { email?: string; id?: string; login?: string } }) => {
      return (
        this.users.find(
          (u) =>
            (args.where.id && u.id === args.where.id) ||
            (args.where.email && u.email === args.where.email) ||
            (args.where.login && u.login === args.where.login)
        ) || null
      )
    },
    findFirst: async (args?: any) => {
      let res = [...this.users]
      if (args?.where) {
        if (args.where.id) res = res.filter((u) => u.id === args.where.id)
        if (args.where.email) res = res.filter((u) => u.email === args.where.email)
        if (args.where.login) res = res.filter((u) => u.login === args.where.login)
        if (args.where.role) res = res.filter((u) => u.role === args.where.role)
        if (args.where.OR) {
          res = res.filter((u) => {
            return args.where.OR.some((cond: any) => {
              if (cond.id && u.id === cond.id) return true
              if (cond.email && u.email.toLowerCase() === cond.email.toLowerCase()) return true
              if (cond.login && u.login.toLowerCase() === cond.login.toLowerCase()) return true
              if (cond.phone && u.phone && u.phone.includes(cond.phone)) return true
              if (
                cond.vehiclePlate &&
                u.vehiclePlate &&
                u.vehiclePlate.replace(/\s/g, '').toLowerCase() ===
                  cond.vehiclePlate.replace(/\s/g, '').toLowerCase()
              )
                return true
              return false
            })
          })
        }
      }
      return res[0] || null
    },
    create: async (args: { data: any }) => {
      if (args.data.email && this.users.some((u) => u.email.toLowerCase() === args.data.email.toLowerCase())) {
        const err = new Error('Unique constraint failed on the constraint: User_email_key') as any
        err.code = 'P2002'
        throw err
      }
      if (args.data.login && this.users.some((u) => u.login.toLowerCase() === args.data.login.toLowerCase())) {
        const err = new Error('Unique constraint failed on the constraint: User_login_key') as any
        err.code = 'P2002'
        throw err
      }
      const u: InMemUser = {
        id: `u-${Date.now()}`,
        name: null,
        phone: null,
        role: 'user',
        walletBalance: 4850,
        vehiclePlate: null,
        passwordHash: '',
        salt: null,
        login: args.data.login || `u-${Date.now()}`,
        ...args.data,
        createdAt: new Date(),
        updatedAt: new Date(),
      }
      this.users.push(u)
      return u
    },
    update: async (args: { where: { id?: string; login?: string; email?: string }; data: any }) => {
      const idx = this.users.findIndex(
        (u) =>
          (args.where.id && u.id === args.where.id) ||
          (args.where.login && u.login === args.where.login) ||
          (args.where.email && u.email === args.where.email)
      )
      if (idx === -1) {
        const err = new Error('An operation failed because it depends on one or more records that were required but not found.') as any
        err.code = 'P2025'
        throw err
      }
      const patch = { ...args.data }
      if (patch.email && this.users.some((u) => u.id !== this.users[idx].id && u.email.toLowerCase() === patch.email.toLowerCase())) {
        const err = new Error('Unique constraint failed on the constraint: User_email_key') as any
        err.code = 'P2002'
        throw err
      }
      if (patch.login && this.users.some((u) => u.id !== this.users[idx].id && u.login.toLowerCase() === patch.login.toLowerCase())) {
        const err = new Error('Unique constraint failed on the constraint: User_login_key') as any
        err.code = 'P2002'
        throw err
      }
      if (patch.walletBalance && typeof patch.walletBalance === 'object') {
        const cur = this.users[idx].walletBalance ?? 0
        if (typeof patch.walletBalance.increment === 'number') {
          patch.walletBalance = cur + patch.walletBalance.increment
        } else if (typeof patch.walletBalance.decrement === 'number') {
          patch.walletBalance = cur - patch.walletBalance.decrement
        }
      }
      this.users[idx] = { ...this.users[idx], ...patch, updatedAt: new Date() }
      return this.users[idx]
    },
    updateMany: async (args: { where: any; data: any }) => {
      let count = 0
      for (let i = 0; i < this.users.length; i++) {
        const u = this.users[i]
        let match = true
        if (args.where.id && u.id !== args.where.id) match = false
        if (args.where.email && u.email !== args.where.email) match = false
        if (args.where.login && u.login !== args.where.login) match = false
        if (args.where.walletBalance) {
          const cur = u.walletBalance ?? 0
          if (typeof args.where.walletBalance.gte === 'number' && cur < args.where.walletBalance.gte) match = false
          if (typeof args.where.walletBalance.gt === 'number' && cur <= args.where.walletBalance.gt) match = false
          if (typeof args.where.walletBalance.lte === 'number' && cur > args.where.walletBalance.lte) match = false
          if (typeof args.where.walletBalance.lt === 'number' && cur >= args.where.walletBalance.lt) match = false
        }
        if (match) {
          count++
          const patch = { ...args.data }
          if (patch.walletBalance && typeof patch.walletBalance === 'object') {
            const cur = u.walletBalance ?? 0
            if (typeof patch.walletBalance.increment === 'number') {
              patch.walletBalance = cur + patch.walletBalance.increment
            } else if (typeof patch.walletBalance.decrement === 'number') {
              patch.walletBalance = cur - patch.walletBalance.decrement
            }
          }
          this.users[i] = { ...u, ...patch, updatedAt: new Date() }
        }
      }
      return { count }
    },
    delete: async (args: { where: { id?: string; login?: string; email?: string } }) => {
      const idx = this.users.findIndex(
        (u) =>
          (args.where.id && u.id === args.where.id) ||
          (args.where.login && u.login === args.where.login) ||
          (args.where.email && u.email === args.where.email)
      )
      if (idx === -1) throw new Error('User not found')
      const [deleted] = this.users.splice(idx, 1)
      return deleted
    },
  }

  room = {
    findMany: async (args?: any) => {
      let res = [...this.rooms]
      if (args?.where) {
        if (args.where.hubId) res = res.filter((r) => r.hubId === args.where.hubId)
        if (args.where.level) res = res.filter((r) => r.level === args.where.level)
        if (args.where.city) res = res.filter((r) => r.city === args.where.city)
        if (args.where.status) res = res.filter((r) => r.status === args.where.status)
        if (args.where.zone) res = res.filter((r) => r.zone === args.where.zone)
        if (args.where.capacity?.gte) res = res.filter((r) => r.capacity >= args.where.capacity.gte)
        if (args.where.features) {
          const feat = args.where.features
          if (Array.isArray(feat)) {
            res = res.filter((r) => feat.every((f) => r.features?.includes(f)))
          } else if (typeof feat === 'string') {
            res = res.filter((r) => r.features?.includes(feat))
          }
        }
        if (args.where.OR) {
          const search = args.where.OR[0]?.name?.contains?.toLowerCase?.()
          if (search) res = res.filter((r) => r.name.toLowerCase().includes(search) || r.code.toLowerCase().includes(search))
        }
      }
      return res
    },
    findUnique: async (args: { where: { id?: string; code?: string } }) => {
      return this.rooms.find((r) =>
        (args.where.id && (
          r.id === args.where.id ||
          (args.where.id === 'r-101' && r.id === 'sp-bc-01') ||
          (args.where.id === 'r-102' && r.id === 'sp-bc-02')
        )) ||
        (args.where.code && r.code === args.where.code)
      ) || null
    },
    findFirst: async (args?: any) => {
      let res = [...this.rooms]
      if (args?.where) {
        if (args.where.id) res = res.filter((r) => r.id === args.where.id)
        if (args.where.code) res = res.filter((r) => r.code === args.where.code)
        if (args.where.OR) {
          res = res.filter((r) => {
            return args.where.OR.some((cond: any) => {
              if (cond.id && r.id === cond.id) return true
              if (cond.code && r.code === cond.code) return true
              return false
            })
          })
        }
      }
      return res[0] || null
    },
    deleteMany: async (args?: any) => {
      const initialCount = this.rooms.length
      if (args?.where?.code?.in) {
        this.rooms = this.rooms.filter((r) => !args.where.code.in.includes(r.code))
      }
      return { count: initialCount - this.rooms.length }
    },
    create: async (args: { data: any }) => {
      const r: InMemRoom = {
        id: `sp-${Date.now()}`,
        note: null,
        equipment: [],
        features: [],
        status: 'available',
        ...args.data,
        createdAt: new Date(),
        updatedAt: new Date(),
      }
      this.rooms.push(r)
      return r
    },
    update: async (args: { where: { id: string }; data: any }) => {
      const idx = this.rooms.findIndex((r) => r.id === args.where.id)
      if (idx === -1) throw new Error('Parking spot not found')
      this.rooms[idx] = { ...this.rooms[idx], ...args.data, updatedAt: new Date() }
      return this.rooms[idx]
    },
    delete: async (args: { where: { id: string } }) => {
      const idx = this.rooms.findIndex((r) => r.id === args.where.id)
      if (idx === -1) throw new Error('Parking spot not found')
      const [deleted] = this.rooms.splice(idx, 1)
      this.bookings = this.bookings.filter((b) => b.roomId !== args.where.id)
      return deleted
    },
  }

  booking = {
    findMany: async (args?: any) => {
      let res = [...this.bookings]
      if (args?.where) {
        if (args.where.id?.not) res = res.filter((b) => b.id !== args.where.id.not)
        if (args.where.roomId) {
          if (typeof args.where.roomId === 'string') {
            res = res.filter((b) => b.roomId === args.where.roomId)
          } else if (Array.isArray(args.where.roomId.in)) {
            res = res.filter((b) => args.where.roomId.in.includes(b.roomId))
          }
        }
        if (args.where.userId) res = res.filter((b) => b.userId === args.where.userId)
        if (typeof args.where.status === 'string') {
          res = res.filter((b) => b.status === args.where.status)
        } else if (args.where.status?.not) {
          res = res.filter((b) => b.status !== args.where.status.not)
        } else if (Array.isArray(args.where.status?.notIn)) {
          res = res.filter((b) => !args.where.status.notIn.includes(b.status))
        }
        if (args.where.startTime?.lte) {
          const lteMs = new Date(args.where.startTime.lte).getTime()
          res = res.filter((b) => new Date(b.startTime).getTime() <= lteMs)
        }
        if (args.where.endTime?.gte) {
          const gteMs = new Date(args.where.endTime.gte).getTime()
          res = res.filter((b) => new Date(b.endTime).getTime() >= gteMs)
        }
        if (args.where.endTime?.gt) {
          const gtMs = new Date(args.where.endTime.gt).getTime()
          res = res.filter((b) => new Date(b.endTime).getTime() > gtMs)
        }
        if (args.where.AND) {
          for (const cond of args.where.AND) {
            if (cond.startTime?.lt) res = res.filter((b) => new Date(b.startTime).getTime() < new Date(cond.startTime.lt).getTime())
            if (cond.endTime?.gt) res = res.filter((b) => new Date(b.endTime).getTime() > new Date(cond.endTime.gt).getTime())
            if (cond.status?.not) res = res.filter((b) => b.status !== cond.status.not)
            if (Array.isArray(cond.status?.notIn)) res = res.filter((b) => !cond.status.notIn.includes(b.status))
            if (cond.id?.not) res = res.filter((b) => b.id !== cond.id.not)
          }
        }
      }
      return res.map((b) => {
        const roomObj = this.rooms.find((r) => r.id === b.roomId)
        return {
          ...b,
          room: roomObj || null,
          roomCode: roomObj?.code,
          roomName: roomObj?.name,
          hourlyRate: roomObj?.hourlyRate,
          zone: roomObj?.zone,
          locationHint: roomObj?.locationHint,
        }
      })
    },
    findUnique: async (args: { where: { id: string } }) => {
      const b = this.bookings.find((item) => item.id === args.where.id)
      if (!b) return null
      const roomObj = this.rooms.find((r) => r.id === b.roomId)
      return {
        ...b,
        room: roomObj || null,
        roomCode: roomObj?.code,
        roomName: roomObj?.name,
        hourlyRate: roomObj?.hourlyRate,
        zone: roomObj?.zone,
        locationHint: roomObj?.locationHint,
      }
    },
    create: async (args: { data: any }) => {
      const b: InMemBooking = {
        id: `bk-${Date.now()}`,
        type: 'standard',
        userId: null,
        organizerName: null,
        organizerEmail: null,
        status: 'confirmed',
        prepMinutesBefore: 0,
        prepMinutesAfter: 0,
        extendedCount: 0,
        isOvertime: false,
        ...args.data,
        startTime: new Date(args.data.startTime),
        endTime: new Date(args.data.endTime),
        createdAt: new Date(),
        updatedAt: new Date(),
      }
      this.bookings.push(b)
      const roomObj = this.rooms.find((r) => r.id === b.roomId)
      return {
        ...b,
        room: roomObj || null,
        roomCode: roomObj?.code,
        roomName: roomObj?.name,
      }
    },
    update: async (args: { where: { id: string }; data: any }) => {
      const idx = this.bookings.findIndex((b) => b.id === args.where.id)
      if (idx === -1) throw new Error('Booking not found')
      const patch = { ...args.data }
      if (patch.extendedCount && typeof patch.extendedCount === 'object') {
        const cur = this.bookings[idx].extendedCount ?? 0
        if (typeof patch.extendedCount.increment === 'number') {
          patch.extendedCount = cur + patch.extendedCount.increment
        }
      }
      const updated = { ...this.bookings[idx], ...patch, updatedAt: new Date() }
      if (args.data.startTime) updated.startTime = new Date(args.data.startTime)
      if (args.data.endTime) updated.endTime = new Date(args.data.endTime)
      this.bookings[idx] = updated
      const roomObj = this.rooms.find((r) => r.id === updated.roomId)
      return {
        ...updated,
        room: roomObj || null,
        roomCode: roomObj?.code,
        roomName: roomObj?.name,
      }
    },
    updateMany: async (args: { where: any; data: any }) => {
      let count = 0
      for (let i = 0; i < this.bookings.length; i++) {
        const b = this.bookings[i]
        let match = true
        if (args.where.id && b.id !== args.where.id) match = false
        if (args.where.roomId && b.roomId !== args.where.roomId) match = false
        if (args.where.userId && b.userId !== args.where.userId) match = false
        if (args.where.status) {
          if (typeof args.where.status === 'string' && b.status !== args.where.status) match = false
          if (args.where.status.not && b.status === args.where.status.not) match = false
          if (Array.isArray(args.where.status.notIn) && args.where.status.notIn.includes(b.status)) match = false
          if (Array.isArray(args.where.status.in) && !args.where.status.in.includes(b.status)) match = false
        }
        if (match) {
          count++
          const patch = { ...args.data }
          const updated = { ...b, ...patch, updatedAt: new Date() }
          if (args.data.startTime) updated.startTime = new Date(args.data.startTime)
          if (args.data.endTime) updated.endTime = new Date(args.data.endTime)
          this.bookings[i] = updated
        }
      }
      return { count }
    },
    delete: async (args: { where: { id: string } }) => {
      const idx = this.bookings.findIndex((b) => b.id === args.where.id)
      if (idx === -1) throw new Error('Booking not found')
      const [deleted] = this.bookings.splice(idx, 1)
      return deleted
    },
    count: async (args?: any) => {
      const items = await this.booking.findMany(args)
      return items.length
    },
  }

  hub = {
    findMany: async (args?: any) => {
      let res = [...this.hubs]
      if (args?.where) {
        if (args.where.city) res = res.filter((h) => h.city === args.where.city)
        if (args.where.id) res = res.filter((h) => h.id === args.where.id)
      }
      return res
    },
    findUnique: async (args: { where: { id: string } }) => {
      return this.hubs.find((h) => h.id === args.where.id) || null
    },
    findFirst: async (args?: any) => {
      let res = [...this.hubs]
      if (args?.where) {
        if (args.where.city) res = res.filter((h) => h.city === args.where.city)
        if (args.where.id) res = res.filter((h) => h.id === args.where.id)
      }
      return res[0] || null
    },
    create: async (args: { data: any }) => {
      const h: InMemHub = {
        ceiling: '2.40 м',
        hourlyRate: 250,
        dailyRate: 1750,
        monthlyRate: 20000,
        occupiedSeeds: [],
        ...args.data,
        createdAt: new Date(),
        updatedAt: new Date(),
      }
      this.hubs.push(h)
      return h
    },
    update: async (args: { where: { id: string }; data: any }) => {
      const idx = this.hubs.findIndex((h) => h.id === args.where.id)
      if (idx === -1) throw new Error('Hub not found')
      this.hubs[idx] = { ...this.hubs[idx], ...args.data, updatedAt: new Date() }
      return this.hubs[idx]
    },
    delete: async (args: { where: { id: string } }) => {
      const idx = this.hubs.findIndex((h) => h.id === args.where.id)
      if (idx === -1) throw new Error('Hub not found')
      const [deleted] = this.hubs.splice(idx, 1)
      return deleted
    },
  }

  car = {
    findMany: async (args?: any) => {
      let res = [...this.cars]
      if (args?.where) {
        if (args.where.userId) res = res.filter((c) => c.userId === args.where.userId)
        if (args.where.plate) res = res.filter((c) => c.plate === args.where.plate)
      }
      return res
    },
    findUnique: async (args: { where: { id: string } }) => {
      return this.cars.find((c) => c.id === args.where.id) || null
    },
    findFirst: async (args?: any) => {
      let res = [...this.cars]
      if (args?.where) {
        if (args.where.userId) res = res.filter((c) => c.userId === args.where.userId)
        if (args.where.plate) res = res.filter((c) => c.plate === args.where.plate)
      }
      return res[0] || null
    },
    create: async (args: { data: any }) => {
      const c: InMemCar = {
        id: `car-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        model: 'Основной автомобиль ANPR',
        vehClass: 'sedan',
        cityTag: 'МСК',
        ...args.data,
        createdAt: new Date(),
        updatedAt: new Date(),
      }
      this.cars.push(c)
      return c
    },
    update: async (args: { where: { id: string }; data: any }) => {
      const idx = this.cars.findIndex((c) => c.id === args.where.id)
      if (idx === -1) {
        const err = new Error('An operation failed because it depends on one or more records that were required but not found.') as any
        err.code = 'P2025'
        throw err
      }
      this.cars[idx] = { ...this.cars[idx], ...args.data, updatedAt: new Date() }
      return this.cars[idx]
    },
    delete: async (args: { where: { id: string } }) => {
      const idx = this.cars.findIndex((c) => c.id === args.where.id)
      if (idx === -1) {
        const err = new Error('An operation failed because it depends on one or more records that were required but not found.') as any
        err.code = 'P2025'
        throw err
      }
      const [deleted] = this.cars.splice(idx, 1)
      return deleted
    },
    deleteMany: async (args?: any) => {
      const initLen = this.cars.length
      if (args?.where?.userId) {
        this.cars = this.cars.filter((c) => c.userId !== args.where.userId)
      }
      return { count: initLen - this.cars.length }
    },
  }

  $transaction = async (fnOrArray: any) => {
    if (typeof fnOrArray === 'function') {
      return await fnOrArray(this)
    }
    if (Array.isArray(fnOrArray)) {
      const results = []
      for (const p of fnOrArray) {
        results.push(await p)
      }
      return results
    }
    return null
  }

  $queryRaw = async (strings: any, ...values: any[]) => {
    const text = Array.isArray(strings) ? strings.join('?') : String(strings || '')
    if (text.includes('FOR UPDATE') && text.includes('Booking')) {
      const id = values[0]
      if (id) {
        const found = this.bookings.find((b) => b.id === id)
        return found ? [{ ...found }] : []
      }
    }
    return [{ '?column?': 1 }]
  }
  $disconnect = async () => {}
}

declare module 'fastify' {
  interface FastifyInstance {
    prisma: any
  }
}

const DEFAULT_SEED_SPOTS = [
  // 1. Бизнес-Сити (BC-01 .. BC-05, 200 ₽/ч)
  {
    id: 'sp-bc-01',
    code: 'BC-01',
    name: 'Бизнес-Сити #BC-01 (VIP Ближнее)',
    capacity: 1,
    equipment: ['ev_charging', 'covered'],
    status: 'available',
    note: 'Широкое место 2.8м, подземный паркинг БЦ',
    zone: 'business',
    hourlyRate: 200,
    locationHint: 'Подземный паркинг, сектор A, у скоростного лифта БЦ',
    features: ['ev_charging', 'oversized_suv', 'covered'],
  },
  {
    id: 'sp-bc-02',
    code: 'BC-02',
    name: 'Бизнес-Сити #BC-02 (Стандарт)',
    capacity: 1,
    equipment: ['covered'],
    status: 'reserved',
    note: 'Удобный заезд с бульвара',
    zone: 'business',
    hourlyRate: 200,
    locationHint: 'Подземный паркинг, сектор A, ряд 2',
    features: ['covered', 'oversized_suv'],
  },
  {
    id: 'sp-bc-03',
    code: 'BC-03',
    name: 'Бизнес-Сити #BC-03 (Электро-зарядка 22kW)',
    capacity: 1,
    equipment: ['ev_charging', 'covered'],
    status: 'available',
    note: 'Зарядная станция Type 2 / CCS2',
    zone: 'business',
    hourlyRate: 220,
    locationHint: 'Подземный паркинг, сектор A, зарядная колонна #3',
    features: ['ev_charging', 'covered'],
  },
  {
    id: 'sp-bc-04',
    code: 'BC-04',
    name: 'Бизнес-Сити #BC-04 (Кроссовер/SUV)',
    capacity: 1,
    equipment: ['oversized_suv', 'covered'],
    status: 'available',
    note: 'Идеально для кроссоверов, SUV и крупногабаритных авто',
    zone: 'business',
    hourlyRate: 200,
    locationHint: 'Подземный паркинг, сектор B, увеличенная ширина 2.9м',
    features: ['oversized_suv', 'covered'],
  },
  {
    id: 'sp-bc-05',
    code: 'BC-05',
    name: 'Бизнес-Сити #BC-05 (Доступная среда)',
    capacity: 1,
    equipment: ['disabled', 'covered'],
    status: 'available',
    note: 'Спецместо с широким интервалом посадки',
    zone: 'business',
    hourlyRate: 200,
    locationHint: 'Подземный паркинг, 10 метров до пандуса и лифта',
    features: ['disabled', 'covered'],
  },
  // 2. Шопинг и Досуг (SD-01 .. SD-05, 100 ₽/ч)
  {
    id: 'sp-sd-01',
    code: 'SD-01',
    name: 'Шопинг & Досуг #SD-01 (Семейный кроссовер)',
    capacity: 1,
    equipment: ['oversized_suv', 'covered'],
    status: 'available',
    note: 'Широкое парковочное место для семейных авто с детьми',
    zone: 'shopping',
    hourlyRate: 100,
    locationHint: 'ТЦ Атриум, Уровень 2, Сектор B, прямо у лифта №1',
    features: ['oversized_suv', 'covered'],
  },
  {
    id: 'sp-sd-02',
    code: 'SD-02',
    name: 'Шопинг & Досуг #SD-02 (Быстрая зарядка)',
    capacity: 1,
    equipment: ['ev_charging', 'covered'],
    status: 'available',
    note: 'Быстрая зарядка на время покупок и кино (до 50 kW)',
    zone: 'shopping',
    hourlyRate: 120,
    locationHint: 'ТЦ Атриум, Уровень 1, у центрального входа в гипермаркет',
    features: ['ev_charging', 'covered'],
  },
  {
    id: 'sp-sd-03',
    code: 'SD-03',
    name: 'Шопинг & Досуг #SD-03 (Детская зона)',
    capacity: 1,
    equipment: ['oversized_suv', 'covered'],
    status: 'reserved',
    note: 'Ближайший выход к кинотеатру и детскому парку',
    zone: 'shopping',
    hourlyRate: 100,
    locationHint: 'ТЦ Атриум, Уровень 3, сектор C',
    features: ['oversized_suv', 'covered'],
  },
  {
    id: 'sp-sd-04',
    code: 'SD-04',
    name: 'Шопинг & Досуг #SD-04 (Доступная среда)',
    capacity: 1,
    equipment: ['disabled', 'covered'],
    status: 'available',
    note: 'Спецразметка, прямой доступ без порогов к лифту',
    zone: 'shopping',
    hourlyRate: 100,
    locationHint: 'ТЦ Атриум, Уровень 1, 15 метров до входа',
    features: ['disabled', 'covered'],
  },
  {
    id: 'sp-sd-05',
    code: 'SD-05',
    name: 'Шопинг & Досуг #SD-05 (Стандарт)',
    capacity: 1,
    equipment: ['covered'],
    status: 'available',
    note: 'Крытая парковка ТЦ',
    zone: 'shopping',
    hourlyRate: 100,
    locationHint: 'ТЦ Атриум, Уровень -1, крытый паркинг, ряд 4',
    features: ['covered'],
  },
  // 3. Хаб / Вокзал (HB-01 .. HB-05, 150 ₽/ч)
  {
    id: 'sp-hb-01',
    code: 'HB-01',
    name: 'Хаб / Вокзал #HB-01 (Экспресс-встреча)',
    capacity: 1,
    equipment: ['oversized_suv'],
    status: 'available',
    note: 'Удобно для быстрой высадки и встречи пассажиров',
    zone: 'hub',
    hourlyRate: 150,
    locationHint: 'Привокзальная площадь, экспресс-линия высадки',
    features: ['oversized_suv'],
  },
  {
    id: 'sp-hb-02',
    code: 'HB-02',
    name: 'Хаб / Вокзал #HB-02 (Короткая стоянка)',
    capacity: 1,
    equipment: ['covered'],
    status: 'reserved',
    note: 'Крытая галерея терминала прибытия',
    zone: 'hub',
    hourlyRate: 150,
    locationHint: 'Терминал А, 1-я линия у главного входа',
    features: ['covered', 'oversized_suv'],
  },
  {
    id: 'sp-hb-03',
    code: 'HB-03',
    name: 'Хаб / Вокзал #HB-03 (Электрозарядка Hub)',
    capacity: 1,
    equipment: ['ev_charging'],
    status: 'available',
    note: 'Быстрая экспресс-зарядка электромобилей и такси',
    zone: 'hub',
    hourlyRate: 170,
    locationHint: 'Терминал B, зарядная станция 50kW',
    features: ['ev_charging'],
  },
  {
    id: 'sp-hb-04',
    code: 'HB-04',
    name: 'Хаб / Вокзал #HB-04 (Кроссовер/Минивэн)',
    capacity: 1,
    equipment: ['oversized_suv'],
    status: 'available',
    note: 'Увеличенная длина для авто с багажниками на крыше',
    zone: 'hub',
    hourlyRate: 150,
    locationHint: 'Открытая площадь, сектор встреч',
    features: ['oversized_suv'],
  },
  {
    id: 'sp-hb-05',
    code: 'HB-05',
    name: 'Хаб / Вокзал #HB-05 (Доступная среда)',
    capacity: 1,
    equipment: ['disabled'],
    status: 'available',
    note: 'Ближайшее место к пандусу зала ожидания',
    zone: 'hub',
    hourlyRate: 150,
    locationHint: 'Терминал А, специальный сектор',
    features: ['disabled'],
  },
  // 4. Спальный Комфорт (SK-01 .. SK-05, 50 ₽/ч)
  {
    id: 'sp-sk-01',
    code: 'SK-01',
    name: 'Спальный Комфорт #SK-01 (Семейный паркинг)',
    capacity: 1,
    equipment: ['oversized_suv', 'covered'],
    status: 'available',
    note: 'Крытый отапливаемый бокс в ЖК, защита от эвакуаторов и непогоды',
    zone: 'residential',
    hourlyRate: 50,
    locationHint: 'ЖК Новый Квартал, многоуровневый паркинг, этаж 2, бокс 12',
    features: ['oversized_suv', 'covered'],
  },
  {
    id: 'sp-sk-02',
    code: 'SK-02',
    name: 'Спальный Комфорт #SK-02 (Ночной тариф)',
    capacity: 1,
    equipment: ['oversized_suv'],
    status: 'available',
    note: 'Ночная стоянка с 20:00 до 08:00 (300 ₽/ночь)',
    zone: 'residential',
    hourlyRate: 50,
    locationHint: 'ЖК Новый Квартал, шлагбаум №1, охраняемая площадка',
    features: ['oversized_suv'],
  },
  {
    id: 'sp-sk-03',
    code: 'SK-03',
    name: 'Спальный Комфорт #SK-03 (Электромобиль)',
    capacity: 1,
    equipment: ['ev_charging', 'covered'],
    status: 'available',
    note: 'Ночная зарядка от розетки 7.4 kW / 220V',
    zone: 'residential',
    hourlyRate: 70,
    locationHint: 'ЖК Новый Квартал, тёплый бокс с розеткой Type 2',
    features: ['ev_charging', 'covered'],
  },
  {
    id: 'sp-sk-04',
    code: 'SK-04',
    name: 'Спальный Комфорт #SK-04 (Уборка снега/Ремонт)',
    capacity: 1,
    equipment: ['covered'],
    status: 'maintenance',
    note: 'Плановая механизированная уборка снега и ремонт покрытия',
    zone: 'residential',
    hourlyRate: 50,
    locationHint: 'ЖК Новый Квартал, ряд 4',
    features: ['covered'],
  },
  {
    id: 'sp-sk-05',
    code: 'SK-05',
    name: 'Спальный Комфорт #SK-05 (Стандарт)',
    capacity: 1,
    equipment: ['covered'],
    status: 'available',
    note: 'Обычное машиноместо на открытой стоянке ЖК',
    zone: 'residential',
    hourlyRate: 50,
    locationHint: 'ЖК Новый Квартал, ряд 1',
    features: ['covered'],
  },
]

export async function ensureDefaultSeedSpots(prisma: any) {
  try {
    // 1. Remove legacy classroom mock data if exists without active bookings
    await prisma.room.deleteMany({
      where: {
        code: { in: ['101', '102', '201', '202'] },
      },
    }).catch(() => {})

    // 2. Ensure all 14 hubs exist (batch insert on PostgreSQL to avoid startup timeout)
    if (prisma.hub?.createMany) {
      await prisma.hub.createMany({
        data: DEFAULT_HUBS.map((hub) => ({
          id: hub.id,
          city: hub.city,
          name: hub.name,
          district: hub.district,
          address: hub.address,
          ceiling: hub.ceiling,
          hourlyRate: hub.hourlyRate,
          dailyRate: hub.dailyRate,
          monthlyRate: hub.monthlyRate,
          occupiedSeeds: hub.occupiedSeeds,
        })),
        skipDuplicates: true,
      })
    } else if (prisma.hub?.findFirst && prisma.hub?.create) {
      for (const hub of DEFAULT_HUBS) {
        const existingHub = await prisma.hub.findFirst({
          where: { id: hub.id },
        })
        if (!existingHub) {
          await prisma.hub.create({
            data: {
              id: hub.id,
              city: hub.city,
              name: hub.name,
              district: hub.district,
              address: hub.address,
              ceiling: hub.ceiling,
              hourlyRate: hub.hourlyRate,
              dailyRate: hub.dailyRate,
              monthlyRate: hub.monthlyRate,
              occupiedSeeds: hub.occupiedSeeds,
            },
          })
        }
      }
    }

    // 3 & 4. Ensure all real parking spots and hub floor spots exist (batch insert on PostgreSQL)
    const allSpots = [...DEFAULT_SEED_SPOTS, ...generateAllHubSpots()]
    if (prisma.room?.createMany) {
      await prisma.room.createMany({
        data: allSpots,
        skipDuplicates: true,
      })
    } else {
      for (const spot of allSpots) {
        const existing = await prisma.room.findFirst({
          where: { OR: [{ code: spot.code }, { id: spot.id }] },
        })
        if (!existing) {
          await prisma.room.create({
            data: {
              ...spot,
            },
          })
        }
      }
    }
  } catch {
    // Non-fatal if table not yet migrated or concurrent startup
  }
}

export async function ensureDefaultSeedUsers(prisma: any) {
  // Never create default demo users in production environment
  if (process.env.NODE_ENV === 'production') {
    return
  }

  // Development & Testing: seed default demo accounts
  try {
    const driver = await prisma.user.findFirst({
      where: {
        OR: [{ login: '10000001' }, { email: 'driver1@parkix.ru' }],
      },
    })
    const driverId = driver ? driver.id : 'u-driver1'
    if (!driver) {
      await prisma.user.create({
        data: {
          id: 'u-driver1',
          login: '10000001',
          email: 'driver1@parkix.ru',
          name: 'Александр Волков',
          role: 'user',
          city: 'moscow',
          walletBalance: 4850,
          vehiclePlate: 'А 777 МР 97',
          passwordHash: 'pbkdf2$100000$1112131415161718191a1b1c1d1e1f20$d7a0b3478f020f2d2433f0880d57a5f36dfceb4dad92c0e8f619da37de035b51',
          salt: '1112131415161718191a1b1c1d1e1f20',
        },
      })
    } else if (!driver.passwordHash) {
      await prisma.user.update({
        where: { id: driver.id },
        data: {
          passwordHash: 'pbkdf2$100000$1112131415161718191a1b1c1d1e1f20$d7a0b3478f020f2d2433f0880d57a5f36dfceb4dad92c0e8f619da37de035b51',
        },
      })
    }

    // Ensure default garage cars exist for driver
    if (prisma.car?.findFirst && prisma.car?.create) {
      const existingCar1 = await prisma.car.findFirst({ where: { plate: 'А 777 МР 97' } })
      if (!existingCar1) {
        await prisma.car.create({
          data: {
            id: 'car-1',
            userId: driverId,
            plate: 'А 777 МР 97',
            model: 'Zeekr 001',
            vehClass: 'ev',
            cityTag: 'МСК',
          },
        })
      }
      const existingCar2 = await prisma.car.findFirst({ where: { plate: 'В 911 ОО 178' } })
      if (!existingCar2) {
        await prisma.car.create({
          data: {
            id: 'car-2',
            userId: driverId,
            plate: 'В 911 ОО 178',
            model: 'BMW X5 M50d',
            vehClass: 'suv',
            cityTag: 'СПБ',
          },
        })
      }
    }
  } catch {
    // Non-fatal if table not yet migrated or concurrent startup
  }
}

export default fp(async (app: FastifyInstance) => {
  const isProd = process.env.NODE_ENV === 'production'
  const hasDbUrl = Boolean(process.env.DATABASE_URL)
  let prismaClient: any

  try {
    const module = await import('../generated/prisma/client.js').catch(async () => {
      return await import('@prisma/client')
    })
    const ClientConstructor = module.PrismaClient
    if (ClientConstructor) {
      prismaClient = new ClientConstructor()
      await prismaClient.$queryRaw`SELECT 1`
      await ensureDefaultSeedUsers(prismaClient)
      await ensureDefaultSeedSpots(prismaClient)
      app.log.info('Prisma connected to PostgreSQL successfully.')
    }
  } catch (err: any) {
    if (isProd || hasDbUrl) {
      app.log.error(
        { err: err?.message },
        'CRITICAL: PostgreSQL connection failed while DATABASE_URL is configured or in production. Refusing fallback to InMemory store.'
      )
      throw new Error(`Production database connection failed: ${err?.message || 'unknown error'}`)
    }
    app.log.warn({ err: err?.message }, 'PostgreSQL / Prisma connection not available. Using In-Memory fallback store.')
    prismaClient = new InMemoryPrismaClient()
  }

  if (!prismaClient) {
    if (isProd || hasDbUrl) {
      throw new Error('Database client could not be initialized in production environment.')
    }
    prismaClient = new InMemoryPrismaClient()
  }

  app.decorate('prisma', prismaClient)

  app.addHook('onClose', async () => {
    if (prismaClient?.$disconnect) {
      await prismaClient.$disconnect()
    }
  })
})
