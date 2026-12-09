import React from 'react'

interface TariffsSectionProps {
  onSelectTariff: (tariff: 'hourly' | 'daily' | 'monthly', level: string) => void
}

export const TariffsSection: React.FC<TariffsSectionProps> = ({ onSelectTariff }) => {
  return (
    <section id="tariffs-section" className="py-12">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8">
        <div className="mb-10">
          <div className="text-xs font-mono uppercase accent-orange tracking-wider mb-1">
            ПРОЗРАЧНАЯ ТАРИФИКАЦИЯ МСК / СПБ
          </div>
          <h2 className="font-display font-bold text-2xl sm:text-4xl">Тарифные планы Parkix</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Card 1: Hourly */}
          <div className="surface-card rounded-2xl p-6 flex flex-col justify-between overflow-hidden">
            <div>
              <div className="flex items-center justify-between font-mono text-xs text-sec pb-4 mb-4 border-b">
                <span>01 / EXPRESS GUEST</span>
                <span className="px-2 py-0.5 rounded surface-elevated">ПОЧАСОВОЙ</span>
              </div>
              <h3 className="font-display font-bold text-2xl mb-2">Деловой визит</h3>
              <p className="text-xs sm:text-sm text-sec mb-6">
                Для встреч в БЦ Москвы и Санкт-Петербурга. Проезд по госномеру без бумажного талона.
              </p>
              <div className="mb-6">
                <span className="font-display font-bold text-4xl">от 160 ₽</span>
                <span className="text-xs font-mono text-sec"> / час</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onSelectTariff('hourly', '-1')}
              className="w-full py-3.5 rounded-xl btn-outline font-semibold text-xs sm:text-sm"
            >
              Выбрать почасовой тариф →
            </button>
          </div>

          {/* Card 2: Daily (-20%) */}
          <div
            className="surface-card rounded-2xl p-6 flex flex-col justify-between border-2 overflow-hidden"
            style={{ borderColor: 'var(--accent-primary)' }}
          >
            <div>
              <div className="flex items-center justify-between font-mono text-xs pb-4 mb-4 border-b">
                <span className="accent-orange font-bold">02 / SUTKI OPTIMUM</span>
                <span className="px-2 py-0.5 rounded bg-accent-orange text-white">ВЫГОДА -20%</span>
              </div>
              <h3 className="font-display font-bold text-2xl mb-2">Суточный абонемент</h3>
              <p className="text-xs sm:text-sm text-sec mb-6">
                Закрепление бокса на 24 часа со свободным перезаездом по госномеру.
              </p>
              <div className="mb-6">
                <span className="font-display font-bold text-4xl">от 1 350 ₽</span>
                <span className="text-xs font-mono text-sec"> / сутки</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onSelectTariff('daily', '-2')}
              className="w-full py-3.5 rounded-xl bg-accent-orange text-white font-semibold text-xs sm:text-sm"
            >
              Оформить суточный доступ →
            </button>
          </div>

          {/* Card 3: Monthly (-35%) */}
          <div className="surface-card rounded-2xl p-6 flex flex-col justify-between overflow-hidden">
            <div>
              <div className="flex items-center justify-between font-mono text-xs text-sec pb-4 mb-4 border-b">
                <span>03 / CORPORATE & RESIDENT</span>
                <span className="px-2 py-0.5 rounded surface-elevated">ВЫГОДА -35%</span>
              </div>
              <h3 className="font-display font-bold text-2xl mb-2">Резидент 24/7</h3>
              <p className="text-xs sm:text-sm text-sec mb-6">
                Именное машиноместо на месяц, до 2 автомобилей в гараже и закрывающие УПД по ЭДО.
              </p>
              <div className="mb-6">
                <span className="font-display font-bold text-4xl">от 15 500 ₽</span>
                <span className="text-xs font-mono text-sec"> / месяц</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onSelectTariff('monthly', '-3')}
              className="w-full py-3.5 rounded-xl btn-primary font-semibold text-xs sm:text-sm"
            >
              Выбрать месячный резидент →
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}
