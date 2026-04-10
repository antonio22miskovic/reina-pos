import { useState } from 'react'
import { useAppStore } from '../../store/appStore'
import { formatUSD, formatVES } from '../../utils/currency'

/**
 * Vista de cierre de turno.
 * Muestra el resumen de la jornada y permite al cajero declarar
 * el efectivo final antes de cerrar.
 */
export default function CloseShiftView() {
  const currentUser = useAppStore((s) => s.currentUser)
  const activeShift = useAppStore((s) => s.activeShift)
  const setActiveShift = useAppStore((s) => s.setActiveShift)
  const currentRate = useAppStore((s) => s.currentRate)

  const [finalCashUsd, setFinalCashUsd] = useState('')
  const [finalCashVes, setFinalCashVes] = useState('')
  const [notes, setNotes] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState(null)

  // Calcula la duración del turno en horas y minutos
  function getShiftDuration() {
    if (!activeShift?.openingTime) return '—'
    const start = new Date(activeShift.openingTime)
    const now = new Date()
    const diffMs = now - start
    const hours = Math.floor(diffMs / 3_600_000)
    const minutes = Math.floor((diffMs % 3_600_000) / 60_000)
    return `${hours}h ${minutes}m`
  }

  async function handleClose(e) {
    e.preventDefault()
    setError(null)

    const usd = parseFloat(finalCashUsd) || 0
    const ves = parseFloat(finalCashVes) || 0

    setIsSubmitting(true)

    const res = await window.api.closeShift({
      shiftId: activeShift.id,
      userId: currentUser.id,
      finalCashUsd: usd,
      finalCashVes: ves,
      notes: notes || null
    })

    setIsSubmitting(false)

    if (res.success) {
      // Limpia el turno activo en el store para volver a la pantalla de apertura
      setActiveShift(null)
    } else {
      setError(res.error ?? 'Error al cerrar el turno.')
    }
  }

  return (
    <div className="max-w-2xl mx-auto flex flex-col gap-6">
      <div>
        <h2 className="text-xl font-bold text-white">Cierre de Turno</h2>
        <p className="text-slate-400 text-sm mt-1">
          Declara el efectivo en mano para cerrar tu jornada.
        </p>
      </div>

      {/* Resumen del turno */}
      <div className="bg-slate-800/50 border border-slate-700 rounded-xl p-6">
        <h3 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-4">
          Resumen de Jornada
        </h3>
        <div className="grid grid-cols-2 gap-4">
          <SummaryItem label="Cajero" value={currentUser?.username} />
          <SummaryItem label="Duración" value={getShiftDuration()} />
          <SummaryItem
            label="Apertura"
            value={
              activeShift?.openingTime
                ? new Date(activeShift.openingTime).toLocaleString('es-VE')
                : '—'
            }
          />
          <SummaryItem
            label="Ventas del turno"
            value={formatUSD(activeShift?.total_sales_usd ?? 0)}
            highlight
          />
          <SummaryItem
            label="Efectivo inicial (USD)"
            value={formatUSD(activeShift?.initial_cash_usd ?? 0)}
          />
          <SummaryItem
            label="Efectivo inicial (Bs)"
            value={formatVES(activeShift?.initial_cash_ves ?? 0)}
          />
          {currentRate.rate > 0 && (
            <SummaryItem
              label="Tasa BCV activa"
              value={`${parseFloat(currentRate.rate).toFixed(2)} Bs/$`}
            />
          )}
        </div>
      </div>

      {/* Formulario de cierre */}
      <form
        onSubmit={handleClose}
        className="bg-slate-800/50 border border-slate-700 rounded-xl p-6 flex flex-col gap-4"
      >
        <h3 className="text-sm font-semibold text-white">Efectivo en Mano al Cierre</h3>

        <div className="grid grid-cols-2 gap-4">
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-slate-400 uppercase tracking-wider">
              Efectivo Final (USD)
            </label>
            <input
              type="number"
              step="0.01"
              min="0"
              value={finalCashUsd}
              onChange={(e) => setFinalCashUsd(e.target.value)}
              placeholder="0.00"
              className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2.5
                text-white placeholder-slate-500 focus:outline-none focus:ring-2
                focus:ring-indigo-500 transition-colors text-sm"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-slate-400 uppercase tracking-wider">
              Efectivo Final (Bs)
            </label>
            <input
              type="number"
              step="0.01"
              min="0"
              value={finalCashVes}
              onChange={(e) => setFinalCashVes(e.target.value)}
              placeholder="0.00"
              className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2.5
                text-white placeholder-slate-500 focus:outline-none focus:ring-2
                focus:ring-indigo-500 transition-colors text-sm"
            />
          </div>
        </div>

        {/* Notas opcionales */}
        <div className="flex flex-col gap-1">
          <label className="text-xs font-medium text-slate-400 uppercase tracking-wider">
            Notas (opcional)
          </label>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Observaciones del turno..."
            rows={2}
            className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2
              text-white placeholder-slate-500 focus:outline-none focus:ring-2
              focus:ring-indigo-500 transition-colors text-sm resize-none"
          />
        </div>

        {error && (
          <div className="p-3 bg-red-900/40 border border-red-700 rounded-lg">
            <p className="text-sm text-red-300">{error}</p>
          </div>
        )}

        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full py-2.5 rounded-lg bg-red-700 hover:bg-red-600 text-white
            font-semibold text-sm transition-colors disabled:opacity-50
            flex items-center justify-center gap-2"
        >
          {isSubmitting ? (
            <>
              <span
                className="w-4 h-4 border-2 border-white border-t-transparent
                rounded-full animate-spin"
              />
              Cerrando turno...
            </>
          ) : (
            '🔒 Cerrar Turno'
          )}
        </button>
      </form>
    </div>
  )
}

import PropTypes from 'prop-types'

/**
 * Componente auxiliar para mostrar un ítem del resumen del turno.
 */
function SummaryItem({ label, value, highlight = false }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-xs text-slate-500 uppercase tracking-wider">{label}</span>
      <span className={`text-sm font-semibold ${highlight ? 'text-emerald-400' : 'text-white'}`}>
        {value}
      </span>
    </div>
  )
}

SummaryItem.propTypes = {
  label: PropTypes.string.isRequired,
  value: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  highlight: PropTypes.bool
}
