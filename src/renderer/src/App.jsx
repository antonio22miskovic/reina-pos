import { useEffect } from 'react'
import { useAppStore } from './store/appStore'
import SetupWizard from './components/SetupWizard'
import LoginScreen from './components/LoginScreen'
import Dashboard from './components/Dashboard'

export default function App() {
  const view = useAppStore((s) => s.view)
  const setView = useAppStore((s) => s.setView)

  useEffect(() => {
    // Al arrancar, consulta al proceso principal si la app ya fue configurada.
    // Según la respuesta, redirige al wizard o al login.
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
  }, [setView])

  // Pantalla de carga mientras se verifica el estado inicial
  if (view === 'loading') {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center">
        <div className="text-center">
          <div className="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-slate-400 text-sm">Iniciando Nexa POS...</p>
        </div>
      </div>
    )
  }

  if (view === 'wizard') return <SetupWizard />
  if (view === 'login') return <LoginScreen />
  if (view === 'dashboard') return <Dashboard />

  return null
}
