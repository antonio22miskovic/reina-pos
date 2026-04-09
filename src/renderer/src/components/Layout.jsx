import { useAppStore } from '../store/appStore'

/**
 * Layout principal de la aplicación autenticada.
 * Muestra la barra de navegación superior con el usuario activo y el botón de logout.
 * Envuelve el contenido de cada vista del dashboard.
 */
export default function Layout({ children }) {
  const currentUser = useAppStore((s) => s.currentUser)
  const logout = useAppStore((s) => s.logout)

  return (
    <div className="min-h-screen bg-slate-900 flex flex-col">
      {/* Barra de navegación superior */}
      <header className="bg-slate-800 border-b border-slate-700 px-6 py-3 flex items-center justify-between">
        <span className="text-white font-bold text-lg tracking-tight">Nexa POS</span>

        <div className="flex items-center gap-4">
          {/* Muestra el rol y nombre del usuario autenticado */}
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-full bg-indigo-600 flex items-center justify-center">
              <span className="text-white text-sm font-semibold uppercase">
                {currentUser?.username?.[0] ?? '?'}
              </span>
            </div>
            <div className="flex flex-col leading-tight">
              <span className="text-white text-sm font-medium">{currentUser?.username}</span>
              <span className="text-slate-400 text-xs capitalize">{currentUser?.role}</span>
            </div>
          </div>

          {/* Botón de cierre de sesión */}
          <button
            onClick={logout}
            className="px-3 py-1.5 rounded-lg border border-slate-600 text-slate-300 text-sm
              hover:bg-slate-700 hover:text-white transition-colors"
          >
            Logout
          </button>
        </div>
      </header>

      {/* Contenido principal de la vista activa */}
      <main className="flex-1 p-6">{children}</main>
    </div>
  )
}
