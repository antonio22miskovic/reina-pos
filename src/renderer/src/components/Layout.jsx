import PropTypes from 'prop-types'
import { useAppStore } from '../store/appStore'

/**
 * Determina si una fecha ISO es de hoy (en la zona horaria local).
 * @param {string|null} isoDate
 * @returns {boolean}
 */
function isToday(isoDate) {
  if (!isoDate) return false
  const today = new Date().toDateString()
  return new Date(isoDate).toDateString() === today
}

/**
 * Layout principal de la aplicación autenticada.
 * Muestra la barra de navegación superior con indicador BCV y usuario activo.
 */
export default function Layout({ children }) {
  const currentUser = useAppStore((s) => s.currentUser)
  const currentRate = useAppStore((s) => s.currentRate)
  const logout = useAppStore((s) => s.logout)

  const rateIsStale = currentRate.rate > 0 && !isToday(currentRate.createdAt)
  const rateIsAbsent = currentRate.rate === 0

  // Color del indicador: gris si no hay tasa, ambar si desactualizada, verde si es de hoy
  const rateColorClass = rateIsAbsent
    ? 'text-slate-500'
    : rateIsStale
      ? 'text-amber-400'
      : 'text-emerald-400'

  const rateLabel = rateIsAbsent
    ? 'Sin tasa'
    : `BCV: ${parseFloat(currentRate.rate).toFixed(2)} Bs/$`

  const rateTooltip = rateIsStale
    ? `Tasa desactualizada — última actualización: ${new Date(currentRate.createdAt).toLocaleDateString('es-VE')}`
    : rateIsAbsent
      ? 'No se ha registrado ninguna tasa de cambio'
      : `Actualizada hoy por ${currentRate.updatedBy ?? 'sistema'}`

  return (
    <div className="min-h-screen bg-slate-900 flex flex-col">
      <header className="bg-slate-800 border-b border-slate-700 px-6 py-3 flex items-center justify-between">
        <span className="text-white font-bold text-lg tracking-tight">Nexa POS</span>

        <div className="flex items-center gap-5">
          {/* Indicador de tasa BCV con tooltip de estado */}
          <div title={rateTooltip} className="flex items-center gap-1.5 cursor-default">
            <span
              className={`w-2 h-2 rounded-full ${
                rateIsAbsent ? 'bg-slate-500' : rateIsStale ? 'bg-amber-400' : 'bg-emerald-400'
              }`}
            />
            <span className={`text-sm font-mono font-medium ${rateColorClass}`}>{rateLabel}</span>
            {rateIsStale && <span className="text-amber-400 text-xs">&#9888;</span>}
          </div>

          <div className="w-px h-5 bg-slate-700" />

          {/* Información del usuario autenticado */}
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

          <button
            onClick={logout}
            className="px-3 py-1.5 rounded-lg border border-slate-600 text-slate-300 text-sm
              hover:bg-slate-700 hover:text-white transition-colors"
          >
            Logout
          </button>
        </div>
      </header>

      <main className="flex-1 p-6">{children}</main>
    </div>
  )
}

Layout.propTypes = {
  children: PropTypes.node.isRequired
}
