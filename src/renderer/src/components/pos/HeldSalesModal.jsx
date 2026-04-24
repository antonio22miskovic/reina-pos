import { useState, useEffect } from 'react'

/**
 * HeldSalesModal — Modal de ventas pausadas (Hold & Resume).
 * Muestra la lista de carritos guardados con opciones para retomar o descartar.
 *
 * Props:
 *   onResume(cartPayload) - Callback al retomar una venta pausada
 *   onClose              - Callback al cerrar el modal
 */
export default function HeldSalesModal({ onResume, onClose }) {
  const [heldSales, setHeldSales]   = useState([])
  const [isLoading, setIsLoading]   = useState(true)
  const [actionError, setActionError] = useState(null)

  // Carga las ventas pausadas al montar el modal
  useEffect(() => {
    loadHeldSales()
  }, [])

  async function loadHeldSales() {
    setIsLoading(true)
    const res = await window.api.getHeldSales()
    setIsLoading(false)
    if (res.success) setHeldSales(res.data)
  }

  // Retoma una venta pausada: obtiene el carrito y lo elimina de la DB
  async function handleResume(id) {
    setActionError(null)
    const res = await window.api.resumeSale({ id })
    if (res.success) {
      // Notifica al terminal POS con el carrito recuperado
      onResume(res.data.cart_payload)
    } else {
      setActionError(res.error || 'Error al retomar la venta.')
    }
  }

  // Descarta una venta pausada sin retomar el carrito
  async function handleDelete(id) {
    setActionError(null)
    const res = await window.api.deleteHeldSale({ id })
    if (res.success) {
      // Recarga la lista tras eliminar
      setHeldSales((prev) => prev.filter((s) => s.id !== id))
    } else {
      setActionError(res.error || 'Error al descartar la venta.')
    }
  }

  // Formatea la hora de creación para mostrar en la tabla
  function formatTime(isoDate) {
    if (!isoDate) return '—'
    const d = new Date(isoDate)
    const pad = (n) => String(n).padStart(2, '0')
    return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
  }

  // Cuenta el número de ítems en el carrito guardado
  function getItemCount(cartPayload) {
    if (!cartPayload || !Array.isArray(cartPayload.items)) return 0
    return cartPayload.items.reduce((sum, item) => sum + (item.quantity || 1), 0)
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-lg shadow-2xl flex flex-col">

        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-700 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="text-2xl">📋</span>
            <div>
              <p className="text-white font-semibold">Ventas en Espera</p>
              <p className="text-slate-400 text-xs mt-0.5">
                {heldSales.length} {heldSales.length === 1 ? 'venta pausada' : 'ventas pausadas'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-500 hover:text-white text-lg leading-none transition-colors"
            aria-label="Cerrar ventas en espera"
          >
            ✕
          </button>
        </div>

        {/* Contenido */}
        <div className="flex flex-col overflow-y-auto max-h-[60vh]">
          {isLoading ? (
            <div className="flex items-center justify-center py-12">
              <span className="w-7 h-7 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : heldSales.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 gap-2 text-slate-600">
              <span className="text-4xl">📭</span>
              <p className="text-sm">No hay ventas en espera</p>
              <p className="text-xs text-slate-700">Usa ⏸️ Pausar para guardar el carrito actual</p>
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-700 text-slate-400 text-xs uppercase tracking-wider bg-slate-800/40">
                  <th className="text-left px-4 py-3">Hora</th>
                  <th className="text-left px-4 py-3">Referencia</th>
                  <th className="text-center px-4 py-3">Ítems</th>
                  <th className="text-center px-4 py-3">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {heldSales.map((sale) => (
                  <tr
                    key={sale.id}
                    className="border-b border-slate-700/50 hover:bg-slate-700/30 transition-colors"
                  >
                    {/* Hora de pausa */}
                    <td className="px-4 py-3 text-slate-400 font-mono text-xs whitespace-nowrap">
                      {formatTime(sale.created_at)}
                    </td>

                    {/* Nombre de referencia */}
                    <td className="px-4 py-3">
                      <p className="text-white text-sm font-medium">{sale.reference_name}</p>
                      {sale.cart_payload?.customer && (
                        <p className="text-slate-500 text-xs mt-0.5">
                          👤 {sale.cart_payload.customer.name}
                        </p>
                      )}
                    </td>

                    {/* Cantidad de ítems */}
                    <td className="px-4 py-3 text-center">
                      <span className="text-white font-mono text-sm">
                        {getItemCount(sale.cart_payload)}
                      </span>
                    </td>

                    {/* Botones de acción */}
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-center gap-2">
                        {/* Retomar la venta */}
                        <button
                          onClick={() => handleResume(sale.id)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600
                            text-white text-xs font-semibold transition-colors"
                        >
                          ▶ Retomar
                        </button>
                        {/* Descartar la venta */}
                        <button
                          onClick={() => handleDelete(sale.id)}
                          className="px-2.5 py-1.5 rounded-lg bg-red-900/50 hover:bg-red-800/60
                            text-red-400 text-xs transition-colors border border-red-800/40"
                        >
                          🗑
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Error de acción */}
        {actionError && (
          <div className="px-6 py-3 border-t border-slate-700">
            <p className="text-red-400 text-xs">{actionError}</p>
          </div>
        )}

        {/* Footer */}
        <div className="px-6 py-3 border-t border-slate-700/50 flex items-center justify-between">
          <p className="text-slate-600 text-xs">
            Las ventas pausadas persisten aunque se cierre la app
          </p>
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-600 text-slate-400
              hover:text-white hover:bg-slate-700 transition-colors text-xs"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  )
}