import { createContext, useContext, useState, useEffect, useMemo, type ReactNode } from 'react'
import { ThemeProvider, createTheme } from '@mui/material/styles'
import CssBaseline from '@mui/material/CssBaseline'

export type ThemeMode = 'light' | 'dark'

interface ColorModeContextType {
  mode: ThemeMode
  toggleColorMode: () => void
}

const ColorModeContext = createContext<ColorModeContextType>({
  mode: 'light',
  toggleColorMode: () => {},
})

export const useColorMode = () => useContext(ColorModeContext)

export function ColorModeProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem('parkix:theme')
      if (saved === 'dark' || saved === 'light') return saved
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
    } catch {
      return 'dark'
    }
  })

  useEffect(() => {
    try {
      localStorage.setItem('parkix:theme', mode)
    } catch {}
    if (mode === 'dark') {
      document.body.classList.add('dark')
      document.documentElement.style.colorScheme = 'dark'
    } else {
      document.body.classList.remove('dark')
      document.documentElement.style.colorScheme = 'light'
    }
  }, [mode])

  const toggleColorMode = () => {
    setMode((prev) => (prev === 'light' ? 'dark' : 'light'))
  }

  const theme = useMemo(
    () =>
      createTheme({
        palette: {
          mode,
          primary: {
            main: mode === 'dark' ? '#3b82f6' : '#2563eb',
            light: '#60a5fa',
            dark: '#1d4ed8',
            contrastText: '#ffffff',
          },
          secondary: {
            main: mode === 'dark' ? '#a855f7' : '#7c3aed',
          },
          background: {
            default: mode === 'dark' ? '#0a0e17' : '#f8fafc',
            paper: mode === 'dark' ? '#111827' : '#ffffff',
          },
          text: {
            primary: mode === 'dark' ? '#f1f5f9' : '#0f172a',
            secondary: mode === 'dark' ? '#94a3b8' : '#64748b',
          },
          divider: mode === 'dark' ? 'rgba(255, 255, 255, 0.08)' : '#e2e8f0',
          success: {
            main: mode === 'dark' ? '#10b981' : '#059669',
            light: '#34d399',
            dark: '#047857',
          },
          warning: {
            main: mode === 'dark' ? '#f59e0b' : '#d97706',
            light: '#fbbf24',
            dark: '#b45309',
          },
          error: {
            main: mode === 'dark' ? '#ef4444' : '#dc2626',
          },
        },
        shape: {
          borderRadius: 10,
        },
        typography: {
          fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
          button: {
            textTransform: 'none',
            fontWeight: 600,
            letterSpacing: '-0.01em',
          },
        },
        components: {
          MuiPaper: {
            styleOverrides: {
              root: {
                backgroundImage: 'none',
                borderColor: mode === 'dark' ? 'rgba(255, 255, 255, 0.08)' : '#e2e8f0',
                transition: 'background-color 0.2s ease, border-color 0.2s ease',
              },
            },
          },
          MuiTableHead: {
            styleOverrides: {
              root: {
                backgroundColor: mode === 'dark' ? '#161f30' : '#f8fafc',
              },
            },
          },
          MuiTableCell: {
            styleOverrides: {
              head: {
                backgroundColor: mode === 'dark' ? '#161f30' : '#f8fafc',
                color: mode === 'dark' ? '#94a3b8' : '#475569',
                fontWeight: 600,
                fontSize: '0.78rem',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                borderColor: mode === 'dark' ? 'rgba(255, 255, 255, 0.08)' : '#e2e8f0',
                paddingTop: 12,
                paddingBottom: 12,
              },
              body: {
                color: mode === 'dark' ? '#f3f4f6' : '#1e293b',
                borderColor: mode === 'dark' ? 'rgba(255, 255, 255, 0.06)' : '#f1f5f9',
                paddingTop: 12,
                paddingBottom: 12,
              },
            },
          },
          MuiTableRow: {
            styleOverrides: {
              root: {
                '&.MuiTableRow-hover:hover': {
                  backgroundColor:
                    mode === 'dark'
                      ? 'rgba(255, 255, 255, 0.03) !important'
                      : 'rgba(0, 0, 0, 0.015) !important',
                },
              },
            },
          },
          MuiOutlinedInput: {
            styleOverrides: {
              root: {
                borderRadius: 8,
                '& .MuiOutlinedInput-notchedOutline': {
                  borderColor: mode === 'dark' ? 'rgba(255, 255, 255, 0.12)' : '#cbd5e1',
                },
                '&:hover .MuiOutlinedInput-notchedOutline': {
                  borderColor: mode === 'dark' ? '#60a5fa' : '#3b82f6',
                },
              },
            },
          },
          MuiChip: {
            styleOverrides: {
              root: {
                fontWeight: 500,
              },
            },
          },
          MuiButton: {
            styleOverrides: {
              root: {
                borderRadius: 8,
                boxShadow: 'none',
                '&:hover': {
                  boxShadow: 'none',
                },
              },
            },
          },
        },
      }),
    [mode]
  )

  return (
    <ColorModeContext.Provider value={{ mode, toggleColorMode }}>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        {children}
      </ThemeProvider>
    </ColorModeContext.Provider>
  )
}
