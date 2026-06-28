import { useEffect, useState } from 'react'
import { useAppStore } from './store/appStore'
import { useThemeStore } from './store/themeStore'
import SetupWizard from './components/SetupWizard'
import LoginScreen from './components/LoginScreen'
import Dashboard from './components/Dashboard'
import LicenseLockScreen from './components/auth/LicenseLockScreen'

/**
 * Razón especial que indica que la app nunca fue configurada.
 * Se usa para mostrar el SetupWizard en lugar del LicenseLockScreen
 * en una instalación nueva, evitando el bug "PC virgen atrapada".
 */
const NOT_CONFIGURED = 'NOT_CONFIGURED'

export default function App() {
  const view    = useAppStore((s) => s.view)
  const setView = useAppStore((s) => s.setView)
  const theme = useThemeStore((s) => s.theme)

  // Sincroniza el tema actual al <html> para que las variables CSS se activen
  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  // Estado de la licencia — null = verificando, objeto = resultado
  const [licenseStatus, setLicenseStatus] = useState(null)

  useEffect(() => {
    initializeApp()
  }, [])

  /**
   * Flujo de inicialización:
   *   1. Consulta checkSetupStatus PRIMERO.
   *      - Si la app nunca fue configurada (o falla) → muestra SetupWizard.
   *        Esto evita que una PC virgen quede atrapada en el LicenseLockScreen
   *        con una DB vacía donde el UPDATE de la licencia no persiste nada.
   *   2. Si ya está configurada → consulta checkLicenseStatus.
   *      - Licencia válida → carga wizard o login.
   *      - Licencia inválida → LicenseLockScreen para reactivar.
   */
  async function initializeApp() {
    let setupIsConfigured = false

    try {
      const setupRes = await window.api.checkSetupStatus()
      setupIsConfigured = setupRes.success && setupRes.data.isConfigured
    } catch (err) {
      // Si checkSetupStatus falla, asumimos que la app NO está configurada
      // y mostramos el wizard (es el camino más seguro ante DB no inicializada).
      console.error('[App] checkSetupStatus falló, asumiendo no configurada:', err)
    }

    if (!setupIsConfigured) {
      // Primera instalación: ir directo al wizard
      setView('wizard')
      setLicenseStatus({ isValid: false, reason: NOT_CONFIGURED, lifetime: false })
      return
    }

    // Ya configurada: verificar licencia
    try {
      const licenseRes = await window.api.checkLicenseStatus()
      if (licenseRes.success) {
        setLicenseStatus(licenseRes.data)
        if (licenseRes.data.isValid) {
          loadAppState()
        }
      } else {
        setLicenseStatus({ isValid: false, reason: 'INVALID', lifetime: false })
      }
    } catch (err) {
      console.error('[App] checkLicenseStatus falló:', err)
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

  // ─── Pantalla de carga mientras se verifica la licencia ─────────────────────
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

  // ─── Primera instalación: mostrar wizard directamente ─────────────────────
  // Sin este branch, una PC virgen vería LicenseLockScreen con DB vacía,
  // y el UPDATE de la licencia no persistiría nada (tabla business_settings vacía).
  if (view === 'wizard') {
    return <SetupWizard />
  }

  // ─── Guardia de licencia: bloquea la app si la licencia es inválida ──────
  // Se excluye NOT_CONFIGURED porque en una instalación nueva el wizard es el
  // que determina la vista, no el estado de licencia (que aún no se ha verificado).
  if (!licenseStatus.isValid && licenseStatus.reason !== NOT_CONFIGURED) {
    return (
      <LicenseLockScreen
        reason={licenseStatus.reason}
        onUnlock={handleLicenseUnlock}
      />
    )
  }

  // ─── Flujo normal de la app (licencia válida) ─────────────────────────────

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
