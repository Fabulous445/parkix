import React, { useState, useEffect, useCallback, useMemo } from 'react'
import type { CityCode, DriverProfile, UserCar, ActivePass, VehicleClass, TariffType, ParkingBay } from './types/parking'
import { HUBS_DATA, getCityHubs, generateBaysForHub } from './constants/hubsData'
import { TelemetryBar } from './components/layout/TelemetryBar'
import { HeaderNav } from './components/layout/HeaderNav'
import { MobileDrawer } from './components/layout/MobileDrawer'
import { BlueprintCanvas } from './components/blueprint/BlueprintCanvas'
import { BlueprintHeaderBar } from './components/blueprint/BlueprintHeaderBar'
import { QuickConfiguratorBar } from './components/configurator/QuickConfiguratorBar'
import { BookingCalculator } from './components/calculator/BookingCalculator'
import { BarrierBanner } from './components/passes/BarrierBanner'
import { ActivePassesList } from './components/passes/ActivePassesList'
import { ProfileModal } from './components/profile/ProfileModal'
import { AuthModal } from './components/auth/AuthModal'
import { TariffsSection } from './components/tariffs/TariffsSection'
import { Footer } from './components/layout/Footer'
import { http, extractErrorMessage } from './api/http'
import { deleteBooking, extendBooking } from './api/bookingsApi'
import { useAuth } from './context/auth'
import { resolveRoomId, mapCityToTag, mapServerBookingToPass } from './utils/bookingTransforms'
import { formatGostPlate } from './utils/plateFormatter'

const initialGuestProfile: DriverProfile = {
  name: 'Гость',
  phone: '',
  email: '',
  city: 'moscow',
  walletBalance: 0,
}

export function App() {
  const { user, login, registerDriver, signOut, isAuthenticated } = useAuth()

  // Theme state
  const [theme, setTheme] = useState<'dark' | 'light'>('dark')
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
  }, [theme])

  // City state (default moscow)
  const [city, setCity] = useState<CityCode>('moscow')

  // Driver Profile & Wallet state (defaults to clean guest state)
  const [userProfile, setUserProfile] = useState<DriverProfile>(initialGuestProfile)

  // Garage vehicles
  const [garage, setGarage] = useState<UserCar[]>([])

  // Active passes
  const [activePasses, setActivePasses] = useState<ActivePass[]>([])

  // Loading states for actions
  const [isBookingLoading, setIsBookingLoading] = useState(false)
  const [isWalletLoading, setIsWalletLoading] = useState(false)
  const [isGarageLoading, setIsGarageLoading] = useState(false)
  const [cancellingPassIds, setCancellingPassIds] = useState<Set<string>>(new Set())
  const [openingBarrierPassIds, setOpeningBarrierPassIds] = useState<Set<string>>(new Set())
  const [extendingPassIds, setExtendingPassIds] = useState<Set<string>>(new Set())

  // Hubs for current city
  const cityHubs = useMemo(() => getCityHubs(city), [city])
  const [selectedHubId, setSelectedHubId] = useState<string>(cityHubs[0]?.id || 'oruzheiny')

  // When city changes, set default hub for that city
  useEffect(() => {
    const hubsForCity = getCityHubs(city)
    if (hubsForCity.length > 0 && !hubsForCity.some((h) => h.id === selectedHubId)) {
      setSelectedHubId(hubsForCity[0].id)
    }
  }, [city, selectedHubId])

  const currentHub = useMemo(
    () => HUBS_DATA[selectedHubId] || cityHubs[0] || HUBS_DATA['oruzheiny'],
    [selectedHubId, cityHubs]
  )

  // Blueprint level & bays
  const [currentLevel, setCurrentLevel] = useState<string>('-1')
  const [bays, setBays] = useState<ParkingBay[]>([])
  const [_isBlueprintLoading, setIsBlueprintLoading] = useState(true)
  const [blueprintError, setBlueprintError] = useState<string | null>(null)
  const [selectedBayCode, setSelectedBayCode] = useState<string>('')
  const [activeFilter, setActiveFilter] = useState<'all' | 'free' | 'ev' | 'xxl' | 'lift'>('all')
  const [vehicleClass, setVehicleClass] = useState<VehicleClass>('sedan')
  const [tariff, setTariff] = useState<TariffType>('hourly')

  // Modals state
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false)
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false)
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false)

  // Toast notification
  const [toastText, setToastText] = useState<string | null>(null)
  const showToast = useCallback((msg: string) => {
    setToastText(msg)
    setTimeout(() => {
      setToastText((prev) => (prev === msg ? null : prev))
    }, 3500)
  }, [])

  // 20-second Barrier State
  const [isBarrierOpen, setIsBarrierOpen] = useState(false)
  const [barrierSecondsLeft, setBarrierSecondsLeft] = useState(0)

  // Tick active passes every second
  useEffect(() => {
    const timer = setInterval(() => {
      setActivePasses((prev) =>
        prev.map((p) => {
          if (p.remainingSeconds > 0) {
            return { ...p, remainingSeconds: Math.max(0, p.remainingSeconds - 1) }
          }
          return p
        })
      )
    }, 1000)

    return () => clearInterval(timer)
  }, [])

  // Smooth millisecond countdown for barrier (50ms tick rate)
  useEffect(() => {
    if (!isBarrierOpen) return

    const startTime = Date.now()
    const totalDurationMs = (barrierSecondsLeft > 0 ? barrierSecondsLeft : 20) * 1000
    const targetEndTime = startTime + totalDurationMs

    const timer = setInterval(() => {
      const remainingMs = targetEndTime - Date.now()
      if (remainingMs <= 50) {
        setBarrierSecondsLeft(0)
        setIsBarrierOpen(false)
        clearInterval(timer)
      } else {
        setBarrierSecondsLeft(remainingMs / 1000)
      }
    }, 50)

    return () => clearInterval(timer)
  }, [isBarrierOpen])

  // Load real user data from API upon authentication
  const loadUserData = useCallback(async () => {
    if (!isAuthenticated) {
      setUserProfile(initialGuestProfile)
      setGarage([])
      setActivePasses([])
      return
    }

    try {
      const [profileRes, garageRes, bookingsRes] = await Promise.all([
        http.get('/users/profile').catch(() => null),
        http.get('/users/garage').catch(() => null),
        http.get('/bookings').catch(() => null),
      ])

      if (profileRes?.data) {
        const p = profileRes.data
        const userCity: CityCode = (p.city === 'spb' || p.city === 'СПБ') ? 'spb' : 'moscow'
        setUserProfile({
          name: p.name || user?.name || 'Водитель',
          email: p.email || user?.email || '',
          phone: p.phone || user?.phone || '',
          city: userCity,
          walletBalance: typeof p.walletBalance === 'number' ? p.walletBalance : 0,
        })
        setCity(userCity)
      }

      if (Array.isArray(garageRes?.data)) {
        const cars: UserCar[] = garageRes.data.map((c: any) => ({
          id: c.id,
          plate: c.plate,
          model: c.model || 'Автомобиль',
          vehClass: c.vehClass || 'sedan',
          cityTag: c.cityTag === 'СПБ' ? 'spb' : 'moscow',
        }))
        setGarage(cars)
      }

      if (Array.isArray(bookingsRes?.data)) {
        const nowMs = Date.now()
        const active: ActivePass[] = bookingsRes.data
          .filter((b: any) => b.status === 'confirmed' && new Date(b.endTime).getTime() > nowMs)
          .map((b: any) => mapServerBookingToPass(b, nowMs))
        setActivePasses(active)
      }
    } catch (err: unknown) {
      showToast(extractErrorMessage(err))
    }
  }, [isAuthenticated, user, showToast])

  useEffect(() => {
    loadUserData()
  }, [loadUserData])

  // Handle session expiration
  useEffect(() => {
    const handleAuthExpired = () => {
      setUserProfile(initialGuestProfile)
      setGarage([])
      setActivePasses([])
      showToast('Сессия истекла. Пожалуйста, выполните вход повторно.')
    }
    window.addEventListener('parkix:auth-expired', handleAuthExpired)
    return () => window.removeEventListener('parkix:auth-expired', handleAuthExpired)
  }, [showToast])

  // Fetch real-time blueprint slots occupancy from GET /api/hubs/:id/blueprint
  const refreshBlueprint = useCallback(async () => {
    setIsBlueprintLoading(true)
    setBlueprintError(null)
    try {
      const res = await http.get(`/hubs/${currentHub.id}/blueprint`, {
        params: { level: currentLevel },
      })
      if (res.data?.slots && Array.isArray(res.data.slots)) {
        const slots: any[] = res.data.slots
        const defaultBays = generateBaysForHub(currentHub.id, currentLevel)
        const mergedBays = defaultBays.map((bay) => {
          const matchedSlot = slots.find(
            (s) => s.slotCode === bay.code || s.code?.endsWith(`-${bay.code}`)
          )
          if (!matchedSlot) {
            return {
              ...bay,
              status: 'occupied' as const,
            }
          }
          let bayStatus = bay.status
          if (matchedSlot.status === 'available') {
            bayStatus = 'free'
          } else if (matchedSlot.status === 'user-booked') {
            bayStatus = 'user-booked'
          } else {
            bayStatus = 'occupied'
          }
          return {
            ...bay,
            roomId: matchedSlot.id,
            status: bayStatus,
          }
        })
        setBays(mergedBays)
        setBlueprintError(null)
        if (selectedBayCode && !mergedBays.some((b) => b.code === selectedBayCode)) {
          setSelectedBayCode('')
        }
      } else {
        setBays([])
        const msg = 'Сервер вернул пустую или некорректную схему парковки'
        setBlueprintError(msg)
        showToast(msg)
      }
    } catch (err: unknown) {
      setBays([])
      const msg = `Не удалось загрузить схему мест: ${extractErrorMessage(err)}`
      setBlueprintError(msg)
      showToast(msg)
    } finally {
      setIsBlueprintLoading(false)
    }
  }, [currentHub.id, currentLevel, selectedBayCode, showToast])

  useEffect(() => {
    refreshBlueprint()
  }, [refreshBlueprint])

  // Open barrier trigger (20s) with backend confirmation
  const handleOpenBarrier = useCallback(
    async (passId: string, slotCode: string) => {
      if (openingBarrierPassIds.has(passId)) return

      setOpeningBarrierPassIds((prev) => new Set(prev).add(passId))
      try {
        const res = await http.post(`/bookings/${passId}/open-barrier`)
        setIsBarrierOpen(true)
        const durationSec = res.data?.durationSeconds ?? 20
        setBarrierSecondsLeft(durationSec)
        showToast(res.data?.message || `Шлагбаум открыт на ${durationSec} секунд для бокса ${slotCode}`)

        const el = document.getElementById('barrierLiveBanner')
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      } catch (err: unknown) {
        showToast(extractErrorMessage(err))
      } finally {
        setOpeningBarrierPassIds((prev) => {
          const next = new Set(prev)
          next.delete(passId)
          return next
        })
      }
    },
    [openingBarrierPassIds, showToast]
  )

  // Close barrier immediately
  const handleCloseBarrierImmediately = () => {
    setIsBarrierOpen(false)
    setBarrierSecondsLeft(0)
    showToast('Шлагбаум закрыт')
  }

  // Cancel pass with proportional refund via DELETE /api/bookings/:id
  const handleCancelPass = useCallback(
    async (passId: string) => {
      if (cancellingPassIds.has(passId)) return

      setCancellingPassIds((prev) => new Set(prev).add(passId))
      try {
        const res = await deleteBooking(passId)
        setActivePasses((prev) => prev.filter((p) => p.id !== passId))

        // Authoritative wallet balance update from server
        try {
          const profileRes = await http.get('/users/profile')
          if (profileRes.data && typeof profileRes.data.walletBalance === 'number') {
            setUserProfile((prev) => ({ ...prev, walletBalance: profileRes.data.walletBalance }))
          }
        } catch {
          // If profile fetch fails, do not perform local math to prevent balance drift
        }

        if (typeof res.refundAmount === 'number') {
          showToast(`Бронь ${passId} отменена. Возврат ${res.refundAmount.toLocaleString('ru-RU')} ₽ зачислен на баланс.`)
        } else {
          showToast(`Бронь ${passId} отменена.`)
        }

        await refreshBlueprint()
      } catch (err: unknown) {
        showToast(extractErrorMessage(err))
      } finally {
        setCancellingPassIds((prev) => {
          const next = new Set(prev)
          next.delete(passId)
          return next
        })
      }
    },
    [cancellingPassIds, refreshBlueprint, showToast]
  )

  // Extend pass by 1 hour via POST /api/bookings/:id/extend
  const handleExtendPass = useCallback(
    async (passId: string) => {
      if (extendingPassIds.has(passId)) return

      setExtendingPassIds((prev) => new Set(prev).add(passId))
      try {
        const updated = await extendBooking(passId)
        const nowMs = Date.now()
        const newPass = mapServerBookingToPass(updated, nowMs)
        setActivePasses((prev) => prev.map((p) => (p.id === passId ? newPass : p)))

        // Authoritative wallet balance update from server
        try {
          const profileRes = await http.get('/users/profile')
          if (profileRes.data && typeof profileRes.data.walletBalance === 'number') {
            setUserProfile((prev) => ({ ...prev, walletBalance: profileRes.data.walletBalance }))
          }
        } catch {
          // Keep current profile if fetch fails
        }

        showToast(`Бронь ${passId} успешно продлена на 1 час.`)
        await refreshBlueprint()
      } catch (err: unknown) {
        showToast(extractErrorMessage(err))
      } finally {
        setExtendingPassIds((prev) => {
          const next = new Set(prev)
          next.delete(passId)
          return next
        })
      }
    },
    [extendingPassIds, refreshBlueprint, showToast]
  )

  // Booking completion with POST /api/bookings
  const handleCompleteBooking = useCallback(
    async (bookingData: {
      hubId: string
      slotCode: string
      tariff: TariffType
      duration: number
      vehiclePlate: string
      addons: { evCharge: boolean; wash: boolean; valet: boolean }
      promoCode: string
      totalPrice: number
      paymentMethod: 'wallet'
    }) => {
      if (!isAuthenticated) {
        showToast('Для оформления бронирования необходимо войти в систему')
        setIsAuthModalOpen(true)
        return
      }

      if (blueprintError || bays.length === 0) {
        showToast('Невозможно оформить бронирование: актуальная схема мест не загружена')
        return
      }

      const matchedBay = bays.find((b) => b.code === bookingData.slotCode)
      if (!matchedBay?.roomId) {
        showToast('Невозможно оформить бронирование: выбранное парковочное место не подтверждено сервером')
        return
      }

      if (userProfile.walletBalance < bookingData.totalPrice) {
        showToast(`Недостаточно средств на балансе Parkix Pay (${userProfile.walletBalance.toLocaleString('ru-RU')} ₽). Пополните баланс в профиле.`)
        setIsProfileModalOpen(true)
        return
      }

      const totalSec =
        bookingData.tariff === 'hourly'
          ? bookingData.duration * 3600
          : bookingData.tariff === 'daily'
          ? bookingData.duration * 86400
          : bookingData.duration * 86400 * 30

      const roomId = resolveRoomId(currentHub.id, currentLevel, bookingData.slotCode, bays)
      const nowTs = Date.now()
      const startTimeIso = new Date(nowTs).toISOString()
      const endTimeIso = new Date(nowTs + totalSec * 1000).toISOString()

      setIsBookingLoading(true)
      try {
        const res = await http.post('/bookings', {
          title: `Парковка ${bookingData.vehiclePlate || 'ТС'} (${currentHub.name}, бокс ${bookingData.slotCode})`,
          roomId,
          startTime: startTimeIso,
          endTime: endTimeIso,
          vehiclePlate: bookingData.vehiclePlate,
          totalAmount: bookingData.totalPrice,
          paymentMethod: 'wallet',
          tariff: bookingData.tariff,
          duration: bookingData.duration,
          promoCode: bookingData.promoCode,
          addons: bookingData.addons,
        })

        const created = res.data
        const actualPaid = created.paidAmount ?? bookingData.totalPrice

        // Fetch fresh authoritative profile balance from server (no local subtraction)
        try {
          const profileRes = await http.get('/users/profile')
          if (profileRes.data && typeof profileRes.data.walletBalance === 'number') {
            setUserProfile((prev) => ({
              ...prev,
              walletBalance: profileRes.data.walletBalance,
            }))
          }
        } catch {
          // If profile fetch fails, do not perform local math to prevent balance drift
        }

        // Await fresh blueprint so slot immediately reflects 'user-booked' on the blueprint
        await refreshBlueprint()

        const newPass = mapServerBookingToPass({
          ...created,
          city,
          hubId: created.hubId || bookingData.hubId,
          hubName: created.hubName || currentHub.name,
          level: created.level || currentLevel,
          slotCode: created.slotCode || bookingData.slotCode,
          vehiclePlate: created.vehiclePlate || bookingData.vehiclePlate,
          totalAmount: created.totalAmount ?? bookingData.totalPrice,
          paidAmount: actualPaid,
          durationSeconds: created.durationSeconds ?? totalSec,
          remainingSeconds: created.remainingSeconds ?? totalSec,
          title: created.title || `${bookingData.duration} ${
            bookingData.tariff === 'hourly'
              ? 'ч'
              : bookingData.tariff === 'daily'
              ? 'сут'
              : 'мес'
          } • Оплачено ${actualPaid.toLocaleString('ru-RU')} ₽`,
        })

        setActivePasses((prev) => [newPass, ...prev])
        showToast(`Пропуск ${created.id} успешно выпущен для ${bookingData.slotCode}!`)
        const passesEl = document.getElementById('my-passes')
        if (passesEl) passesEl.scrollIntoView({ behavior: 'smooth' })
      } catch (err: unknown) {
        showToast(extractErrorMessage(err))
      } finally {
        setIsBookingLoading(false)
      }
    },
    [
      isAuthenticated,
      blueprintError,
      bays,
      userProfile.walletBalance,
      currentHub,
      currentLevel,
      city,
      refreshBlueprint,
      showToast,
    ]
  )

  // Wallet topup with POST /api/users/wallet/topup
  const handleTopUpWallet = useCallback(
    async (amount: number) => {
      if (!isAuthenticated) {
        showToast('Для пополнения баланса необходимо войти в систему')
        setIsAuthModalOpen(true)
        return
      }

      setIsWalletLoading(true)
      try {
        const res = await http.post('/users/wallet/topup', { amount })
        const newBalance = res.data?.walletBalance
        if (typeof newBalance === 'number') {
          setUserProfile((prev) => ({
            ...prev,
            walletBalance: newBalance,
          }))
        } else {
          const profileRes = await http.get('/users/profile').catch(() => null)
          if (typeof profileRes?.data?.walletBalance === 'number') {
            setUserProfile((prev) => ({ ...prev, walletBalance: profileRes.data.walletBalance }))
          }
        }
        showToast(res.data?.message || `Баланс успешно пополнен на ${amount.toLocaleString('ru-RU')} ₽`)
      } catch (err: unknown) {
        showToast(extractErrorMessage(err))
      } finally {
        setIsWalletLoading(false)
      }
    },
    [isAuthenticated, showToast]
  )

  // Garage add vehicle with POST /api/users/garage
  const handleAddCar = useCallback(
    async (plate: string, model: string, vehClass: 'sedan' | 'suv' | 'ev') => {
      if (!isAuthenticated) {
        showToast('Для добавления автомобиля необходимо авторизоваться')
        setIsAuthModalOpen(true)
        return
      }

      const cityTag = mapCityToTag(city)
      setIsGarageLoading(true)
      try {
        const res = await http.post('/users/garage', {
          plate: formatGostPlate(plate.trim()),
          model: model.trim() || 'Автомобиль',
          vehClass,
          cityTag,
        })
        const createdCar = res.data
        const newCar: UserCar = {
          id: createdCar.id,
          plate: createdCar.plate,
          model: createdCar.model,
          vehClass: createdCar.vehClass,
          cityTag: createdCar.cityTag === 'СПБ' ? 'spb' : 'moscow',
        }
        setGarage((prev) => [newCar, ...prev])
        showToast(`Автомобиль ${createdCar.plate} добавлен в гараж`)
      } catch (err: unknown) {
        showToast(extractErrorMessage(err))
      } finally {
        setIsGarageLoading(false)
      }
    },
    [city, isAuthenticated, showToast]
  )

  // Garage delete vehicle with DELETE /api/users/garage/:id
  const handleDeleteCar = useCallback(
    async (carId: string) => {
      setIsGarageLoading(true)
      try {
        await http.delete(`/users/garage/${carId}`)
        setGarage((prev) => prev.filter((c) => c.id !== carId))
        showToast('Автомобиль удален из гаража')
      } catch (err: unknown) {
        showToast(extractErrorMessage(err))
      } finally {
        setIsGarageLoading(false)
      }
    },
    [showToast]
  )

  // City change handler
  const handleCityChange = useCallback(
    async (newCity: CityCode) => {
      if (newCity === city) return

      if (isAuthenticated) {
        try {
          await http.patch('/users/profile', { city: newCity })
          setCity(newCity)
          setUserProfile((prev) => ({ ...prev, city: newCity }))
          const hubsForCity = getCityHubs(newCity)
          if (hubsForCity.length > 0) {
            setSelectedHubId(hubsForCity[0].id)
          }
          showToast(`Город переключен: ${newCity === 'moscow' ? 'Москва (8 БЦ)' : 'Санкт-Петербург (6 БЦ)'}`)
        } catch (err: unknown) {
          showToast(`Ошибка сохранения города: ${extractErrorMessage(err)}`)
        }
      } else {
        setCity(newCity)
        setUserProfile((prev) => ({ ...prev, city: newCity }))
        const hubsForCity = getCityHubs(newCity)
        if (hubsForCity.length > 0) {
          setSelectedHubId(hubsForCity[0].id)
        }
        showToast(`Город переключен: ${newCity === 'moscow' ? 'Москва (8 БЦ)' : 'Санкт-Петербург (6 БЦ)'}`)
      }
    },
    [city, isAuthenticated, showToast]
  )

  // Auto-pick optimal slot
  const handleAutoPickSlot = useCallback(() => {
    if (blueprintError || bays.length === 0) {
      showToast('Схема мест недоступна. Повторите попытку загрузки.')
      return
    }
    const freeBays = bays.filter((b) => b.status === 'free')
    if (freeBays.length === 0) {
      showToast('На данном уровне все слоты заняты. Переключите этаж.')
      return
    }
    const best = [...freeBays].sort((a, b) => a.walkMeters - b.walkMeters)[0]
    setSelectedBayCode(best.code)
    showToast(`Подобран оптимальный слот ${best.code} (${best.walkMeters} м до лифта)`)
    const el = document.getElementById('blueprint-section')
    if (el) el.scrollIntoView({ behavior: 'smooth' })
  }, [bays, blueprintError, showToast])

  // Scroll to section helper
  const scrollToSection = (sectionId: string) => {
    const el = document.getElementById(sectionId)
    if (el) el.scrollIntoView({ behavior: 'smooth' })
  }

  // Free slots count
  const freeSlotsCount = bays.filter((b) => b.status === 'free').length

  const selectedBay = selectedBayCode ? bays.find((b) => b.code === selectedBayCode) : undefined

  return (
    <div className="min-h-screen flex flex-col" style={{ backgroundColor: 'var(--bg-main)', color: 'var(--text-primary)' }}>
      {/* 1. Top Telemetry Bar */}
      <TelemetryBar
        city={city}
        activeHub={currentHub}
        freeSlotsCount={freeSlotsCount}
        garageCount={garage.length}
        isAuthenticated={isAuthenticated}
        onOpenProfile={() => setIsProfileModalOpen(true)}
        onOpenAuth={() => setIsAuthModalOpen(true)}
        onScrollToPasses={() => scrollToSection('my-passes')}
      />

      {/* 2. Sticky Header Nav */}
      <HeaderNav
        city={city}
        userProfile={userProfile}
        passesCount={activePasses.length}
        theme={theme}
        isAuthenticated={isAuthenticated}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        onOpenProfile={() => setIsProfileModalOpen(true)}
        onOpenAuth={() => setIsAuthModalOpen(true)}
        onToggleMobileDrawer={() => setIsMobileDrawerOpen((o) => !o)}
        onScrollTo={scrollToSection}
      />

      {/* 3. Mobile Drawer */}
      <MobileDrawer
        isOpen={isMobileDrawerOpen}
        walletBalance={userProfile.walletBalance}
        passesCount={activePasses.length}
        isAuthenticated={isAuthenticated}
        onClose={() => setIsMobileDrawerOpen(false)}
        onOpenProfile={() => setIsProfileModalOpen(true)}
        onOpenAuth={() => setIsAuthModalOpen(true)}
        onScrollTo={scrollToSection}
      />

      {/* Main Content */}
      <main className="flex-1 pb-24 lg:pb-16">
        {/* Hero Section */}
        <section className="pt-8 pb-10">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-end mb-8">
              <div className="lg:col-span-8 min-w-0 space-y-4">
                <div className="inline-flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-lg surface-elevated text-xs font-mono max-w-full">
                  <span className="w-2 h-2 rounded-full bg-[#FF4F00] shrink-0" />
                  <span className="font-semibold uppercase">
                    {city === 'moscow' ? 'МОСКВА • 8 ПАРКОВОЧНЫХ ХАБОВ' : 'САНКТ-ПЕТЕРБУРГ • 6 ПАРКОВОЧНЫХ ХАБОВ'}
                  </span>
                  <span className="text-mut hidden sm:inline">|</span>
                  <button
                    type="button"
                    onClick={() => {
                      if (isAuthenticated) {
                        setIsProfileModalOpen(true)
                      } else {
                        setIsAuthModalOpen(true)
                      }
                    }}
                    className="text-[#FF4F00] hover:underline font-medium cursor-pointer"
                  >
                    {isAuthenticated ? 'Сменить город в профиле →' : 'Войти в личный кабинет →'}
                  </button>
                </div>
                <h1 className="font-display font-bold text-3xl sm:text-5xl leading-[1.08] tracking-tight break-words">
                  Инженерная система бронирования парковочных мест.
                </h1>
              </div>
              <div className="lg:col-span-4 min-w-0 space-y-4">
                <p className="text-sec text-sm leading-relaxed">
                  Локации загружаются согласно выбранному городу в вашем профиле. Камера терминала распознает госномер за 0.35 секунды.
                </p>
                <div className="grid grid-cols-3 gap-2 font-mono">
                  <div className="surface-card p-3 rounded-xl min-w-0 overflow-hidden">
                    <div className="text-base sm:text-lg font-bold truncate text-[#10B981]">{freeSlotsCount * 3}</div>
                    <div className="text-[10px] text-mut uppercase truncate">Свободно</div>
                  </div>
                  <div className="surface-card p-3 rounded-xl min-w-0 overflow-hidden">
                    <div className="text-base sm:text-lg font-bold truncate">0.35с</div>
                    <div className="text-[10px] text-mut uppercase truncate">Отклик КПП</div>
                  </div>
                  <div className="surface-card p-3 rounded-xl min-w-0 overflow-hidden">
                    <div className="text-base sm:text-lg font-bold truncate">22 кВт</div>
                    <div className="text-[10px] text-mut uppercase truncate">Type 2 ЭЗС</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Quick Configurator Bar */}
        <section className="pt-6 pb-2">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8">
            <QuickConfiguratorBar
              city={city}
              hubs={cityHubs}
              currentHub={currentHub}
              vehicleClass={vehicleClass}
              tariff={tariff}
              onSelectHub={setSelectedHubId}
              onVehicleClassChange={setVehicleClass}
              onTariffChange={setTariff}
              onAutoPickSlot={handleAutoPickSlot}
            />
          </div>
        </section>

        {/* Blueprint & Calculator Section */}
        <section id="blueprint-section" className="pt-6 pb-12">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8">
            {/* Full-Width Section Header + Level Switcher + Filter Chips & Legend */}
            <BlueprintHeaderBar
              city={city}
              currentHub={currentHub}
              hubs={cityHubs}
              currentLevel={currentLevel}
              activeFilter={activeFilter}
              totalCount={bays.length}
              onSelectHub={setSelectedHubId}
              onLevelChange={setCurrentLevel}
              onFilterChange={setActiveFilter}
            />

            {/* Blueprint Error Alert if network or server failed */}
            {blueprintError && (
              <div
                id="blueprintErrorAlert"
                className="surface-card rounded-xl p-4 border border-red-500/40 bg-red-500/10 text-red-400 flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-2.5 h-2.5 rounded-full bg-red-500 shrink-0" />
                  <div className="text-xs">
                    <strong className="block text-white font-semibold">Схема парковки недоступна</strong>
                    <span className="text-red-300">{blueprintError}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => refreshBlueprint()}
                  className="px-3 py-1.5 rounded-lg bg-red-500 hover:bg-red-600 text-white font-semibold text-xs shrink-0 cursor-pointer transition-colors"
                >
                  Повторить загрузку
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left Column (7 cols): Solid CAD Floor Plan */}
              <div className="lg:col-span-7 min-w-0 space-y-6">
                <BlueprintCanvas
                  currentHub={currentHub}
                  bays={bays}
                  selectedBayCode={selectedBayCode}
                  vehicleType={vehicleClass}
                  currentLevel={currentLevel}
                  activeFilter={activeFilter}
                  isBarrierOpen={isBarrierOpen}
                  onSelectBay={setSelectedBayCode}
                  onAutoPickSlot={handleAutoPickSlot}
                />
              </div>

              {/* Right Column (5 cols): Live Booking Calculator */}
              <div className="lg:col-span-5 min-w-0">
                <BookingCalculator
                  hubs={cityHubs}
                  currentHub={currentHub}
                  selectedBay={selectedBay}
                  garageCars={garage}
                  walletBalance={userProfile.walletBalance}
                  tariff={tariff}
                  isLoading={isBookingLoading}
                  isAuthenticated={isAuthenticated}
                  isBlueprintError={Boolean(blueprintError)}
                  onOpenAuth={() => setIsAuthModalOpen(true)}
                  onTariffChange={setTariff}
                  onSelectHub={setSelectedHubId}
                  onVehicleClassChange={setVehicleClass}
                  onOpenGarage={() => {
                    if (isAuthenticated) {
                      setIsProfileModalOpen(true)
                    } else {
                      setIsAuthModalOpen(true)
                    }
                  }}
                  onCompleteBooking={handleCompleteBooking}
                />
              </div>
            </div>
          </div>
        </section>

        {/* Dispatcher Terminal: Passes and Barrier */}
        <section id="my-passes" className="py-12">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
              <div>
                <div className="text-xs font-mono uppercase accent-orange tracking-wider mb-1">
                  ДИСПЕТЧЕРСКИЙ ТЕРМИНАЛ
                </div>
                <h2 className="font-display font-bold text-2xl sm:text-3xl">
                  Мои активные пропуска и управление шлагбаумом
                </h2>
              </div>
              <p className="text-xs sm:text-sm text-sec max-w-md">
                Откройте шлагбаум (таймер 20 сек), продлите сессию или отмените бронь с возвратом остатка средств на Parkix Pay.
              </p>
            </div>

            {/* 20-Second Barrier Banner */}
            <BarrierBanner
              isOpen={isBarrierOpen}
              remainingSeconds={barrierSecondsLeft}
              onCloseNow={handleCloseBarrierImmediately}
            />

            {/* Active Passes List */}
            <ActivePassesList
              passes={activePasses}
              cancellingPassIds={cancellingPassIds}
              openingBarrierPassIds={openingBarrierPassIds}
              extendingPassIds={extendingPassIds}
              onOpenBarrier={handleOpenBarrier}
              onCancelPass={handleCancelPass}
              onExtendPass={handleExtendPass}
              onSelectSlot={() => scrollToSection('blueprint-section')}
            />
          </div>
        </section>

        {/* Tariffs Section */}
        <TariffsSection
          onSelectTariff={(selectedTariff, level) => {
            setTariff(selectedTariff)
            setCurrentLevel(level)
            scrollToSection('blueprint-section')
            const tariffNames: Record<TariffType, string> = {
              hourly: 'Почасовой',
              daily: 'Суточный',
              monthly: 'Месячный',
            }
            showToast(`Тариф «${tariffNames[selectedTariff]}» выбран для Уровня ${level}`)
          }}
        />
      </main>

      {/* Footer */}
      <Footer
        onOpenProfile={() => {
          if (isAuthenticated) {
            setIsProfileModalOpen(true)
          } else {
            setIsAuthModalOpen(true)
          }
        }}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
      />

      {/* Profile Modal */}
      <ProfileModal
        isOpen={isProfileModalOpen}
        profile={userProfile}
        city={city}
        garage={garage}
        isWalletLoading={isWalletLoading}
        isGarageLoading={isGarageLoading}
        onClose={() => setIsProfileModalOpen(false)}
        onCityChange={handleCityChange}
        onTopUpWallet={handleTopUpWallet}
        onAddCar={handleAddCar}
        onDeleteCar={handleDeleteCar}
        onSelectCar={(carId) => {
          const car = garage.find((c) => c.id === carId)
          if (car) {
            setVehicleClass(car.vehClass)
            showToast(`Выбран автомобиль ${car.plate} (${car.model})`)
          }
        }}
        onLogout={() => {
          signOut()
          setUserProfile(initialGuestProfile)
          setGarage([])
          setActivePasses([])
          setIsProfileModalOpen(false)
          setIsAuthModalOpen(true)
          showToast('Вы вышли из учётной записи')
        }}
      />

      {/* Auth Modal */}
      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        onLogin={async (loginVal, passwordVal) => {
          const res = await login(loginVal, passwordVal)
          if (res.success) {
            setIsAuthModalOpen(false)
            showToast('Вход успешно выполнен!')
            await loadUserData()
          }
          return res
        }}
        onRegister={async (data) => {
          const res = await registerDriver(data)
          if (res.success) {
            setIsAuthModalOpen(false)
            showToast('Регистрация прошла успешно!')
            await loadUserData()
          }
          return res
        }}
      />

      {/* Floating System Toast */}
      {toastText && (
        <div
          id="systemToast"
          className="fixed bottom-6 right-4 z-50 max-w-sm surface-card rounded-xl p-4 shadow-xl border-l-4 border-l-[#FF4F00] flex items-center gap-3 transition-transform animate-bounce"
        >
          <span className="w-6 h-6 rounded bg-accent-orange text-white font-mono text-xs font-bold flex items-center justify-center shrink-0">
            !
          </span>
          <p id="systemToastText" className="text-xs sm:text-sm font-medium">
            {toastText}
          </p>
        </div>
      )}
    </div>
  )
}

export default App
