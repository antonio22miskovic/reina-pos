import { useEffect, useState } from 'react'
import { useAppStore } from './store/appStore'
import { useThemeStore } from './store/themeStore'
import SetupWizard from './components/SetupWizard'
import LoginScreen from './components/LoginScreen'
import Dashboard from './components/Dashboard'
import LicenseLockScreen from './components/auth/LicenseLockScreen'

export default function App() {
  const view    = useAppStore((s) => s.view)
  const setView = useAppStore((s) => s.setView)
  const theme = useThemeStore((s) => s.theme)

  // Sincroniza el tema actual al <html> para que las variables CSS se activen
  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  // Estado de la licencia â€” null = verificando, objeto = resultado
  const [licenseStatus, setLicenseStatus] = useState(null)

  useEffect(() => {
    // Verifica la licencia ANTES de cualquier otra acciÃ³n al arrancar
    // Si la licencia es invÃ¡lida, bloquea el acceso a toda la app
    checkLicense()
  }, [])

  async function checkLicense() {
    try {
      const res = await window.api.checkLicenseStatus()
      if (res.success) {
        setLicenseStatus(res.data)

        // Solo continÃºa con el flujo normal si la licencia es vÃ¡lida
        if (res.data.isValid) {
          loadAppState()
        }
      } else {
        // Error de IPC â€” bloquea con razÃ³n INVALID como fallback seguro
        setLicenseStatus({ isValid: false, reason: 'INVALID', lifetime: false })
      }
    } catch {
      // Error inesperado â€” bloquea por seguridad
      setLicenseStatus({ isValid: false, reason: 'INVALID', lifetime: false })
    }
  }

  // Carga el estado inicial de la app (wizard o login)
  function loadAppState() {
    window.api
      .checkSetupStatus()
      .then((res) => {
        if (res.success && res.data.isConfigured) {
          setView('login')
        } else {
          setView('wizard')
        }
      })
      .catch(() => {
        // Si el IPC falla, mostramos el wizard como fallback seguro
        setView('wizard')
      })
  }

  // Callback al activar exitosamente la licencia desde la pantalla de bloqueo
  // Refresca el estado de licencia y permite el acceso inmediato
  async function handleLicenseUnlock() {
    const res = await window.api.checkLicenseStatus()
    if (res.success && res.data.isValid) {
      setLicenseStatus(res.data)
      loadAppState()
    }
  }

  // â”€â”€ Pantalla de carga mientras se verifica la licencia â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  if (licenseStatus === null) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center">
        <div className="text-center">
          <div className="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-slate-400 text-sm">Verificando licencia...</p>
        </div>
      </div>
    )
  }

  // â”€â”€ Guardia de licencia â€” bloquea TODA la app si la licencia es invÃ¡lida â”€â”€
  // NingÃºn componente de la app se renderiza hasta que la licencia sea vÃ¡lida
  if (!licenseStatus.isValid) {
    return (
      <LicenseLockScreen
        reason={licenseStatus.reason}
        onUnlock={handleLicenseUnlock}
      />
    )
  }

  // â”€â”€ Flujo normal de la app (licencia vÃ¡lida) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  // Pantalla de carga mientras se verifica el estado de configuraciÃ³n
  if (view === 'loading') {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center">
        <div className="text-center">
          <div className="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-slate-400 text-sm">Iniciando Reina POS...</p>
        </div>
      </div>
    )
  }

  if (view === 'wizard')    return <SetupWizard />
  if (view === 'login')     return <LoginScreen />
  if (view === 'dashboard') return <Dashboard />

  return null
}
