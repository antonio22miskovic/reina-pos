import { useState, useEffect } from 'react'
import { useAppStore } from '../store/appStore'
import { formatVES } from '../utils/currency'

/**
 * Componente de administración de la tasa de cambio BCV.
 * Permite al usuario admin ingresar una nueva tasa y ver el histórico de los últimos 5 cambios.
 */
export default function CurrencySettings() {
  const currentUser = useAppStore((s) => s.currentUser)
  const fetchCurrentRate = useAppStore((s) => s.fetchCurrentRate)

  const [rateInput, setRateInput] = useState('')
  const [history, setHistory] = useState([])
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isFetching, setIsFetching] = useState(false)
  const [error, setError] = useState(null)
  const [successMsg, setSuccessMsg] = useState(null)

  // Carga el histórico al montar el componente
  useEffect(() => {
    loadHistory()
  }, [])

  async function loadHistory() {
    const res = await window.api.getRateHistory(5)
    if (res.success) setHistory(res.data)
  }

  // Consulta la tasa oficial del BCV via scraping y autocompleta el input.
  // NO guarda nada; el usuario debe presionar "Actualizar" para confirmar.
  async function handleFetchBcv() {
    setIsFetching(true)
    setError(null)
    setSuccessMsg(null)

    const res = await window.api.fetchBcvRate()

    setIsFetching(false)

    if (res.success) {
      // Autocompleta el input con la tasa obtenida para que el usuario la revise
      setRateInput(String(res.data))
      setSuccessMsg(`Tasa obtenida del BCV: ${res.data} Bs/$. Presiona "Actualizar" para guardar.`)
    } else {
      setError(res.error)
    }
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setError(null)
    setSuccessMsg(null)

    // Validación en el frontend: debe ser un número positivo
    const parsed = parseFloat(rateInput)
    if (isNaN(parsed) || parsed <= 0) {
      setError('Ingresa una tasa válida mayor que cero.')
      return
    }

    setIsSubmitting(true)

    const res = await window.api.updateExchangeRate({
      rate: parsed,
      userId: currentUser.id
    })

    setIsSubmitting(false)

    if (res.success) {
      setRateInput('')
      setSuccessMsg(`Tasa actualizada a ${formatVES(parsed)} por dólar.`)
      // Refresca la tasa en el store (actualiza el indicador del header)
      await fetchCurrentRate()
      await loadHistory()
    } else {
      setError(res.error ?? 'Error al actualizar la tasa.')
    }
  }

  return (
    <div className="max-w-2xl mx-auto flex flex-col gap-6">
      <div>
        <h2 className="text-xl font-bold text-white">Configuración de Moneda</h2>
        <p className="text-slate-400 text-sm mt-1">
          Actualiza la tasa de cambio BCV (Bs por $1 USD).
        </p>
      </div>

      {/* Formulario de nueva tasa */}
      <form
        onSubmit={handleSubmit}
        className="bg-slate-800/50 border border-slate-700 rounded-xl p-6 flex flex-col gap-4"
      >
        <label className="text-sm font-medium text-slate-300">Nueva Tasa BCV (Bs/$)</label>
        <div className="flex gap-3">
          <input
            type="number"
            step="0.01"
            min="0.01"
            value={rateInput}
            onChange={(e) => {
              setRateInput(e.target.value)
              setError(null)
              setSuccessMsg(null)
            }}
            placeholder="Ej: 36.55"
            className="flex-1 bg-slate-800 border border-slate-600 rounded-lg px-4 py-2.5
              text-white placeholder-slate-500 focus:outline-none focus:ring-2
              focus:ring-indigo-500 transition-colors"
          />
          {/* Botón para obtener la tasa automáticamente del sitio del BCV */}
          <button
            type="button"
            onClick={handleFetchBcv}
            disabled={isFetching || isSubmitting}
            className="px-4 py-2.5 rounded-lg bg-slate-700 hover:bg-slate-600 border
              border-slate-500 text-slate-200 text-sm font-medium transition-colors
              disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2
              whitespace-nowrap"
          >
            {isFetching ? (
              <>
                <span
                  className="w-3.5 h-3.5 border-2 border-slate-400 border-t-transparent
                  rounded-full animate-spin"
                />
                Obteniendo...
              </>
            ) : (
              <>⚡ Obtener del BCV</>
            )}
          </button>
          <button
            type="submit"
            disabled={isSubmitting || isFetching}
            className="px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white
              font-semibold text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isSubmitting ? 'Guardando...' : 'Actualizar'}
          </button>
        </div>

        {/* Mensajes de feedback */}
        {error && <p className="text-sm text-red-400">{error}</p>}
        {successMsg && <p className="text-sm text-emerald-400">{successMsg}</p>}
      </form>

      {/* Tabla de histórico de los últimos 5 cambios */}
      <div className="bg-slate-800/50 border border-slate-700 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-700">
          <h3 className="text-sm font-semibold text-white">Últimos cambios</h3>
        </div>

        {history.length === 0 ? (
          <p className="text-slate-500 text-sm text-center py-8">No hay registros de tasas aún.</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-slate-400 text-xs uppercase tracking-wider">
                <th className="px-6 py-3 text-left">Fecha</th>
                <th className="px-6 py-3 text-right">Tasa (Bs/$)</th>
                <th className="px-6 py-3 text-left">Usuario</th>
              </tr>
            </thead>
            <tbody>
              {history.map((entry, i) => (
                <tr
                  key={entry.id}
                  className={`border-t border-slate-700/50 ${i === 0 ? 'text-white' : 'text-slate-300'}`}
                >
                  <td className="px-6 py-3 font-mono text-xs">
                    {new Date(entry.createdAt).toLocaleString('es-VE')}
                  </td>
                  <td className="px-6 py-3 text-right font-mono font-semibold">
                    {parseFloat(entry.rate).toFixed(2)}
                  </td>
                  <td className="px-6 py-3 text-slate-400">{entry.updatedBy ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
