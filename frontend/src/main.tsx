import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { AuthProvider } from '@/context/auth'
import { ColorModeProvider } from '@/context/theme'
import { TimezoneProvider } from '@/context/timezone'
import { ErrorBoundary } from '@/components/ErrorBoundary/ErrorBoundary'

async function enableMocking() {
  if (import.meta.env.DEV && import.meta.env.VITE_USE_MOCKS === 'true') {
    const { worker } = await import('./mocks/browser')
    await worker.start({
      onUnhandledRequest: 'bypass',
      serviceWorker: { url: `${import.meta.env.BASE_URL}mockServiceWorker.js` },
    })
  }
}

enableMocking().finally(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ColorModeProvider>
        <AuthProvider>
          <TimezoneProvider>
            <ErrorBoundary>
              <App />
            </ErrorBoundary>
          </TimezoneProvider>
        </AuthProvider>
      </ColorModeProvider>
    </StrictMode>
  )
})
