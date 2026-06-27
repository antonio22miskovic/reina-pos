import { useState } from 'react'
import { useAppStore } from '../../store/appStore'
import { formatUSD, formatVES } from '../../utils/currency'

/**
 * Pantalla de bloqueo de seguridad que se muestra cuando no hay turno activo.
 * El usuario debe declarar el efectivo inicial antes de acceder al sistema.
 */
export default function OpenShiftScreen() {
  const currentUser = useAppStore((s) => s.currentUser)
  const currentRate = useAppStore((s) => s.currentRate)
  const setActiveShift = useAppStore((s) => s.setActiveShift)

  const [initialCashUsd, setInitialCashUsd] = useState('')
  const [initialCashVes, setInitialCashVes] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState(null)

  async function handleOpen(e) {
    e.preventDefault()
    setError(null)

    const usd = parseFloat(initialCashUsd) || 0
    const ves = parseFloat(initialCashVes) || 0

    setIsSubmitting(true)

    const res = await window.api.openShift({
      userId: currentUser.id,
      initialCashUsd: usd,
      initialCashVes: ves
    })

    setIsSubmitting(false)

    if (res.success) {
      // Guarda el turno reciÃ©n abierto en el store para desbloquear el dashboard
      setActiveShift(res.data)
    } else {
      setError(res.error ?? 'Error al abrir el turno.')
    }
  }

  return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        {/* Cabecera */}
        <div className="text-center mb-8">
          <div
            className="w-16 h-16 rounded-full bg-indigo-900/50 border border-indigo-700
            flex items-center justify-center mx-auto mb-4"
          >
            <span className="text-3xl">ðŸ”</span>
          </div>
          <h1 className="text-2xl font-bold text-white">Apertura de Turno</h1>
          <p className="text-slate-400 text-sm mt-1">
            Hola, <span className="text-white font-medium">{currentUser?.username}</span>. Declara
            el efectivo inicial para comenzar.
          </p>
        </div>

        {/* Formulario */}
        <form
          onSubmit={handleOpen}
          className="bg-slate-800/50 border border-slate-700 rounded-2xl p-8 shadow-2xl"
        >
          <div className="flex flex-col gap-5">
            {/* Efectivo inicial en USD */}
            <div className="flex flex-col gap-1">
              <label className="text-sm font-medium text-slate-300">Efectivo Inicial (USD)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={initialCashUsd}
                onChange={(e) => setInitialCashUsd(e.target.value)}
                placeholder="0.00"
                autoFocus
                className="bg-slate-800 border border-slate-600 rounded-lg px-4 py-2.5
                  text-white placeholder-slate-500 focus:outline-none focus:ring-2
                  focus:ring-indigo-500 transition-colors"
              />
              {initialCashUsd && parseFloat(initialCashUsd) > 0 && (
                <p className="text-xs text-slate-400">{formatUSD(parseFloat(initialCashUsd))}</p>
              )}
            </div>

            {/* Efectivo inicial en Bs */}
            <div className="flex flex-col gap-1">
              <label className="text-sm font-medium text-slate-300">Efectivo Inicial (Bs)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={initialCashVes}
                onChange={(e) => setInitialCashVes(e.target.value)}
                placeholder="0.00"
                className="bg-slate-800 border border-slate-600 rounded-lg px-4 py-2.5
                  text-white placeholder-slate-500 focus:outline-none focus:ring-2
                  focus:ring-indigo-500 transition-colors"
              />
              {initialCashVes && parseFloat(initialCashVes) > 0 && (
                <p className="text-xs text-slate-400">{formatVES(parseFloat(initialCashVes))}</p>
              )}
            </div>

            {/* Aviso si no hay tasa configurada */}
            {currentRate.rate === 0 && (
              <div className="p-3 bg-amber-900/30 border border-amber-700 rounded-lg">
                <p className="text-xs text-amber-300">
                  âš ï¸ No hay tasa BCV configurada. Puedes abrir el turno igualmente.
                </p>
              </div>
            )}

            {error && (
              <div className="p-3 bg-red-900/40 border border-red-700 rounded-lg">
                <p className="text-sm text-red-300">{error}</p>
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white
                font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed
                flex items-center justify-center gap-2"
            >
              {isSubmitting ? (
                <>
                  <span
                    className="w-4 h-4 border-2 border-white border-t-transparent
                    rounded-full animate-spin"
                  />
                  Abriendo turno...
                </>
              ) : (
                'ðŸ”“ Abrir Turno'
              )}
            </button>
          </div>
        </form>

        <p className="text-center text-xs text-slate-600 mt-4">Reina POS v1.0.0</p>
      </div>
    </div>
  )
}
