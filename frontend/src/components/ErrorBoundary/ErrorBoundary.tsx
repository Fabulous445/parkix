import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Box, Paper, Typography, Button, Stack } from '@mui/material'
import { RefreshRounded, RestartAltRounded } from '@mui/icons-material'

interface Props {
  children: ReactNode
}

interface State {
  hasError: boolean
  error: Error | null
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props)
    this.state = { hasError: false, error: null }
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error }
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('ErrorBoundary caught an unhandled error:', error, errorInfo)
  }

  handleReload = () => {
    window.location.reload()
  }

  handleResetAndReload = () => {
    try {
      localStorage.removeItem('parkix:user')
      localStorage.removeItem('parkix:accounts')
      localStorage.removeItem('rb:user')
      localStorage.removeItem('rb:accounts')
    } catch {}
    window.location.href = '/'
  }

  render() {
    if (this.state.hasError) {
      return (
        <Box
          sx={{
            minHeight: '100vh',
            display: 'grid',
            placeItems: 'center',
            p: 2,
            bgcolor: (t) => (t.palette.mode === 'dark' ? '#0b0f19' : '#f8fafc'),
            color: 'text.primary',
          }}
        >
          <Paper
            elevation={4}
            sx={{
              maxWidth: 480,
              width: '100%',
              p: 4,
              borderRadius: 3.5,
              textAlign: 'center',
              border: '1px solid',
              borderColor: 'divider',
            }}
          >
            <Box
              component="img"
              src={`${import.meta.env.BASE_URL}logo.png?v=7`}
              alt="Parkix"
              sx={{ width: 64, height: 64, mx: 'auto', mb: 2, objectFit: 'contain' }}
            />
            <Typography variant="h6" fontWeight={800} gutterBottom>
              Что-то пошло не так
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
              Произошла непредвиденная ошибка в интерфейсе. Попробуйте обновить страницу.
            </Typography>

            {this.state.error && (
              <Box
                sx={{
                  p: 1.5,
                  mb: 3,
                  borderRadius: 2,
                  bgcolor: (t) => (t.palette.mode === 'dark' ? 'rgba(255,255,255,0.05)' : '#f1f5f9'),
                  fontFamily: 'monospace',
                  fontSize: 12,
                  textAlign: 'left',
                  overflowX: 'auto',
                }}
              >
                {this.state.error.message || String(this.state.error)}
              </Box>
            )}

            <Stack direction="row" spacing={1.5} justifyContent="center">
              <Button
                variant="contained"
                color="primary"
                startIcon={<RefreshRounded />}
                onClick={this.handleReload}
                sx={{ textTransform: 'none', fontWeight: 700 }}
              >
                Обновить страницу
              </Button>
              <Button
                variant="outlined"
                color="inherit"
                startIcon={<RestartAltRounded />}
                onClick={this.handleResetAndReload}
                sx={{ textTransform: 'none', fontWeight: 600 }}
              >
                Сбросить кэш
              </Button>
            </Stack>
          </Paper>
        </Box>
      )
    }

    return this.props.children
  }
}
