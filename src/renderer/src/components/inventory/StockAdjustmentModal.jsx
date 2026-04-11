import { useState } from 'react'
import PropTypes from 'prop-types'
import { useAppStore } from '../../store/appStore'

/**
 * Etiquetas legibles para cada tipo de movimiento de inventario.
 */
const MOVEMENT_TYPES = [
  { value: 'damaged', label: 'Dañado', icon: '💥', color: 'text-red-400' },
  { value: 'expired', label: 'Vencido', icon: '⏰', color: 'text-orange-400' },
  { value: 'internal_use', label: 'Uso Interno', icon: '🏢', color: 'text-blue-400' },
  { value: 'donation', label: 'Donación', icon: '🎁', color: 'text-purple-400' },
  { value: 'correction', label: 'Corrección Manual', icon: '✏️', color: 'text-slate-300' }
]

/**
 * Modal para registrar un ajuste de stock (merma, corrección, etc.).
 * Muestra el stock actual y calcula el stock resultante en tiempo real.
 *
 * @param {{ product, onClose, onSuccess }} props
 */
export default function StockAdjustmentModal({ product, onClose, onSuccess }) {
  const currentUser = useAppStore((s) => s.currentUser)

  const [type, setType] = useState('damaged')
  const [quantity, setQuantity] = useState('')
  const [notes, setNotes] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState(null)

  // Calcula el stock resultante en tiempo real para mostrar al usuario
  const qty = parseFloat(quantity) || 0
  const isCorrection = type === 'correction'

  // Para corrección: quantity negativa suma stock, positiva resta
  // Para mermas: siempre resta
  const stockDelta = isCorrection ? -qty : -Math.abs(qty)
  const resultingStock = product.stock + stockDelta

  const isStockInsufficient = !isCorrection && qty > 0 && resultingStock < 0

  async function handleSubmit(e) {
    e.preventDefault()
    setError(null)

    if (!qty || qty === 0) {
      setError('La cantidad no puede ser cero.')
      return
    }
    if (isStockInsufficient) {
      setError(`Stock insuficiente. Stock actual: ${product.stock}, cantidad: ${qty}.`)
      return
    }

    setIsSubmitting(true)

    const res = await window.api.adjustStock({
      productId: product.id,
      userId: currentUser.id,
      type,
      quantity: qty,
      notes: notes || null
    })

    setIsSubmitting(false)

    if (res.success) {
      onSuccess(res.data)
    } else {
      setError(res.error ?? 'Error al registrar el ajuste.')
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl w-full max-w-md">
        {/* Cabecera */}
        <div className="px-6 py-4 border-b border-slate-700 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-white">Ajuste de Stock</h2>
            <p className="text-slate-400 text-xs mt-0.5 truncate max-w-xs">{product.name}</p>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white text-xl leading-none"
          >
            ✕
          </button>
        </div>

        {/* Stock actual */}
        <div className="px-6 py-4 bg-slate-800/50 border-b border-slate-700 flex items-center justify-between">
          <span className="text-slate-400 text-sm">Stock actual</span>
          <span className="text-white font-bold text-lg font-mono">{product.stock}</span>
        </div>

        <form onSubmit={handleSubmit} className="px-6 py-5 flex flex-col gap-4">
          {/* Tipo de movimiento */}
          <div className="flex flex-col gap-2">
            <label className="text-xs font-medium text-slate-400 uppercase tracking-wider">
              Razón del Ajuste *
            </label>
            <div className="grid grid-cols-1 gap-1.5">
              {MOVEMENT_TYPES.map((mt) => (
                <button
                  key={mt.value}
                  type="button"
                  onClick={() => {
                    setType(mt.value)
                    setError(null)
                  }}
                  className={`flex items-center gap-3 px-4 py-2.5 rounded-lg border text-left
                    transition-colors text-sm
                    ${
                      type === mt.value
                        ? 'border-indigo-500 bg-indigo-900/30 text-white'
                        : 'border-slate-700 hover:border-slate-500 text-slate-300'
                    }`}
                >
                  <span className="text-base">{mt.icon}</span>
                  <span className={type === mt.value ? 'text-white' : mt.color}>{mt.label}</span>
                  {mt.value === 'correction' && (
                    <span className="ml-auto text-xs text-slate-500">Puede sumar o restar</span>
                  )}
                </button>
              ))}
            </div>
          </div>

          {/* Cantidad */}
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-slate-400 uppercase tracking-wider">
              {isCorrection ? 'Cantidad (negativo = sumar stock)' : 'Cantidad a Restar *'}
            </label>
            <input
              type="number"
              step="0.01"
              value={quantity}
              onChange={(e) => {
                setQuantity(e.target.value)
                setError(null)
              }}
              placeholder={isCorrection ? 'Ej: -10 (suma) o 5 (resta)' : 'Ej: 3'}
              autoFocus
              className={`bg-slate-800 border rounded-lg px-4 py-2.5 text-white text-sm
                placeholder-slate-500 focus:outline-none focus:ring-2 transition-colors
                ${
                  isStockInsufficient
                    ? 'border-red-500 focus:ring-red-500'
                    : 'border-slate-600 focus:ring-indigo-500'
                }`}
            />
          </div>

          {/* Preview del stock resultante */}
          {qty !== 0 && (
            <div
              className={`flex items-center justify-between p-3 rounded-lg border
              ${
                resultingStock < 0
                  ? 'bg-red-900/20 border-red-700'
                  : 'bg-slate-800/50 border-slate-700'
              }`}
            >
              <span className="text-slate-400 text-sm">Stock resultante</span>
              <span
                className={`font-bold font-mono text-lg
                ${resultingStock < 0 ? 'text-red-400' : 'text-emerald-400'}`}
              >
                {resultingStock.toFixed(2)}
              </span>
            </div>
          )}

          {/* Notas */}
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-slate-400 uppercase tracking-wider">
              Notas (opcional)
            </label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Describe el motivo del ajuste..."
              rows={2}
              className="bg-slate-800 border border-slate-600 rounded-lg px-4 py-2.5 text-white
                text-sm placeholder-slate-500 focus:outline-none focus:ring-2
                focus:ring-indigo-500 transition-colors resize-none"
            />
          </div>

          {error && (
            <div className="p-3 bg-red-900/30 border border-red-700 rounded-lg">
              <p className="text-sm text-red-300">{error}</p>
            </div>
          )}

          <div className="flex gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-lg border border-slate-600 text-slate-300
                text-sm hover:bg-slate-700 transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting || isStockInsufficient || !quantity}
              className="flex-1 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white
                text-sm font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting ? 'Guardando...' : 'Registrar Ajuste'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

StockAdjustmentModal.propTypes = {
  product: PropTypes.shape({
    id: PropTypes.string.isRequired,
    name: PropTypes.string.isRequired,
    stock: PropTypes.number.isRequired
  }).isRequired,
  onClose: PropTypes.func.isRequired,
  onSuccess: PropTypes.func.isRequired
}
