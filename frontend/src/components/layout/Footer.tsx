import React from 'react'

interface FooterProps {
  onOpenProfile?: () => void
  onToggleTheme?: () => void
}

export const Footer: React.FC<FooterProps> = () => {
  return (
    <footer
      className="border-t py-10 text-xs font-mono text-sec"
      style={{ backgroundColor: 'var(--bg-surface)' }}
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
        <div>
          <div className="font-display font-bold text-base" style={{ color: 'var(--text-primary)' }}>
            PARKIX ENGINEERING • МОСКВА & САНКТ-ПЕТЕРБУРГ
          </div>
          <p className="text-mut mt-1">
            © 2026 ООО «Паркикс Системы». Автоматизированная диспетчеризация паркингов.
          </p>
        </div>
      </div>
    </footer>
  )
}
