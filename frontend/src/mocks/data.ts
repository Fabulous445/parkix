import type { RoomsResponseDto, RoomDto } from '@/api/spotsApi'
import type { BookingDto } from '@/api/bookingsApi'

export const mockRooms: RoomDto[] = [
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
    note: 'Идеально для SUV и семейных кроссоверов',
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
    name: 'Спальный Комфорт #SK-05 (Крытый бокс)',
    capacity: 1,
    equipment: ['covered', 'oversized_suv'],
    status: 'available',
    note: 'Индивидуальный гаражный бокс со шлагбаумом',
    zone: 'residential',
    hourlyRate: 60,
    locationHint: 'ЖК Новый Квартал, бокс 105',
    features: ['covered', 'oversized_suv'],
  },
]

export const roomsPayload: RoomsResponseDto = {
  items: mockRooms,
  page: 1,
  total: mockRooms.length,
}

// ----------------------------------------------------------------------
// Генератор реалистичных парковочных бронирований Parkix
// ----------------------------------------------------------------------

const PARKING_TIME_SLOTS = [
  { startH: 9, startM: 0, endH: 12, endM: 0 },
  { startH: 12, startM: 0, endH: 15, endM: 0 },
  { startH: 15, startM: 0, endH: 18, endM: 0 },
  { startH: 18, startM: 0, endH: 21, endM: 0 },
]

const DRIVER_SESSIONS = [
  {
    title: 'Стоянка автомобиля',
    type: 'standard',
    org: 'Алексей Морозов',
    email: 'alexey@parkix.ru',
    plate: 'А 777 АА 11',
  },
  {
    title: 'Парковка в Бизнес-Сити',
    type: 'standard',
    org: 'Иван Смирнов',
    email: 'ivan@parkix.ru',
    plate: 'О 123 ОО 777',
  },
  {
    title: 'Зарядка электромобиля',
    type: 'ev',
    org: 'Елена Васильева',
    email: 'elena@parkix.ru',
    plate: 'В 999 ВВ 77',
  },
  {
    title: 'Краткосрочная парковка',
    type: 'short',
    org: 'Дмитрий Соколов',
    email: 'driver4@parkix.ru',
    plate: 'М 555 ММ 777',
  },
  {
    title: 'Дневная стоянка',
    type: 'daily',
    org: 'Сергей Николаев',
    email: 'driver5@parkix.ru',
    plate: 'К 111 КК 11',
  },
]

function generateParkingBookings(rooms: RoomDto[]): BookingDto[] {
  const result: BookingDto[] = []

  for (let rIdx = 0; rIdx < rooms.length; rIdx++) {
    const room = rooms[rIdx]
    if (room.status === 'maintenance') continue

    for (let day = 1; day <= 31; day++) {
      const hash = (rIdx * 31 + day * 17) % 100
      // Несколько занятых слотов в течение дня
      const slotCount = (hash % 3)

      for (let s = 0; s < slotCount; s++) {
        const slotIdx = (hash + s * 2) % PARKING_TIME_SLOTS.length
        const slot = PARKING_TIME_SLOTS[slotIdx]
        const driver = DRIVER_SESSIONS[(rIdx + day + s) % DRIVER_SESSIONS.length]

        result.push({
          id: `b-${room.code}-${day}-s${slotIdx}`,
          roomId: room.id,
          roomCode: room.code,
          roomName: room.name,
          title: driver.title,
          type: driver.type,
          organizerName: driver.org,
          organizerEmail: driver.email,
          startTime: new Date(2026, 9, day, slot.startH, slot.startM).toISOString(),
          endTime: new Date(2026, 9, day, slot.endH, slot.endM).toISOString(),
          status: 'confirmed',
          prepMinutesBefore: 0,
          prepMinutesAfter: 0,
        })
      }
    }
  }

  return result
}

export const mockBookings: BookingDto[] = generateParkingBookings(mockRooms)
