import { useState, useEffect, useCallback } from 'react'
import { useAppStore } from '../../store/appStore'
import { formatUSD } from '../../utils/currency'
import ReceiptTemplate from '../pos/ReceiptTemplate'

// Tamaño de página para el historial
const PAGE_SIZE = 20

// Etiquetas y colores para el badge de estado de la venta
const STATUS_CONFIG = {
  completed: { label: 'Completada', classes: 'bg-emerald-900/50 text-emerald-400 border-emerald-700/50' },
  annulled:  { label: 'Anulada',    classes: 'bg-red-900/50 text-red-400 border-red-700/50' }
}

/**
 * Formatea una fecha ISO a formato venezolano legible.
 */
function fmtDate(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  const pad = (n) => String(n).padStart(2, '0')
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/**
 * Pantalla de historial de ventas con anulación atómica.
 * Solo visible para administradores (rol admin).
 */
export default function SalesHistory() {
  const currentUser = useAppStore((s) => s.currentUser)

  const [sales, setSales] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)

  // Estado del modal de detalle
  const [detailData, setDetailData] = useState(null)
  const [isLoadingDetail, setIsLoadingDetail] = useState(false)

  // Estado de la anulación en curso
  const [annullingId, setAnnullingId] = useState(null)
  const [annulError, setAnnulError] = useState(null)

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  // Carga el historial de ventas
  const loadHistory = useCallback(async (pageNum) => {
    setIsLoading(true)
    setLoadError(null)
    const res = await window.api.getSalesHistory({
      limit: PAGE_SIZE,
      offset: (pageNum - 1) * PAGE_SIZE
    })
    setIsLoading(false)
    if (res.success) {
      setSales(res.data.sales)
      setTotal(res.data.total)
    } else {
      setLoadError(res.error || 'Error al cargar el historial.')
    }
  }, [])

  useEffect(() => {
    loadHistory(page)
  }, [page, loadHistory])

  // Abre el modal de detalle de una venta
  async function handleViewDetail(saleId) {
    setIsLoadingDetail(true)
    setDetailData(null)
    const res = await window.api.getSaleDetails({ saleId })
    setIsLoadingDetail(false)
    if (res.success) setDetailData(res.data)
  }

  // Anula una venta con confirmación doble
  async function handleAnnul(saleId) {
    const confirmed = window.confirm(
      '¿Estás seguro de que deseas ANULAR esta venta?\n\n' +
      'Esta acción revertirá el stock de todos los productos y no se puede deshacer.'
    )
    if (!confirmed) return

    setAnnullingId(saleId)
    setAnnulError(null)

    const res = await window.api.annulSale({ saleId, userId: currentUser.id })
    setAnnullingId(null)

    if (res.success) {
      // Recarga la página actual para reflejar el cambio de status
      loadHistory(page)
    } else {
      setAnnulError(res.error || 'Error al anular la venta.')
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-white">Historial de Ventas</h2>
          <p className="text-slate-400 text-sm mt-0.5">{total} ventas registradas</p>
        </div>
        <button
          onClick={() => loadHistory(page)}
          className="px-3 py-1.5 rounded-lg border border-slate-600 text-slate-400
            hover:text-white hover:bg-slate-700 transition-colors text-xs"
        >
          ↻ Actualizar
        </button>
      </div>

      {/* Error de anulación */}
      {annulError && (
        <p className="text-red-400 text-sm bg-red-950/40 border border-red-800/40 rounded-lg px-4 py-3">
          {annulError}
        </p>
      )}

      {/* Tabla de ventas */}
      <div className="bg-slate-800/50 border border-slate-700 rounded-xl overflow-hidden">
        {isLoading ? (
          <div className="flex items-center justify-center py-16">
            <span className="w-7 h-7 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : loadError ? (
          <p className="text-red-400 text-sm p-6">{loadError}</p>
        ) : sales.length === 0 ? (
          <p className="text-slate-500 text-sm text-center py-12">No hay ventas registradas.</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-700 text-slate-400 text-xs uppercase tracking-wider">
                <th className="text-left px-4 py-3">Fecha</th>
                <th className="text-left px-4 py-3">ID</th>
                <th className="text-left px-4 py-3">Cajero</th>
                <th className="text-right px-4 py-3">Total USD</th>
                <th className="text-center px-4 py-3">Estado</th>
                <th className="text-center px-4 py-3">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {sales.map((sale) => {
                const statusCfg = STATUS_CONFIG[sale.status] ?? STATUS_CONFIG.completed
                const isAnnulling = annullingId === sale.id

                return (
                  <tr
                    key={sale.id}
                    className={`border-b border-slate-700/50 transition-colors
                      ${sale.status === 'annulled' ? 'opacity-50' : 'hover:bg-slate-700/30'}`}
                  >
                    {/* Fecha */}
                    <td className="px-4 py-3 text-slate-300 font-mono text-xs whitespace-nowrap">
                      {fmtDate(sale.created_at)}
                    </td>

                    {/* ID truncado */}
                    <td className="px-4 py-3">
                      <span className="text-slate-400 font-mono text-xs">
                        #{sale.id.slice(0, 8).toUpperCase()}
                      </span>
                    </td>

                    {/* Cajero */}
                    <td className="px-4 py-3 text-slate-300 text-xs">{sale.cashier_name}</td>

                    {/* Total USD */}
                    <td className="px-4 py-3 text-right">
                      <span className={`font-mono font-semibold ${sale.status === 'annulled' ? 'line-through text-slate-500' : 'text-white'}`}>
                        {formatUSD(sale.total_usd)}
                      </span>
                    </td>

                    {/* Badge de estado */}
                    <td className="px-4 py-3 text-center">
                      <span className={`inline-block px-2 py-0.5 rounded-full text-xs border ${statusCfg.classes}`}>
                        {statusCfg.label}
                      </span>
                    </td>

                    {/* Acciones */}
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-center gap-2">
                        {/* Ver detalle */}
                        <button
                          onClick={() => handleViewDetail(sale.id)}
                          className="px-2.5 py-1 rounded-lg bg-slate-700 hover:bg-slate-600
                            text-slate-300 text-xs transition-colors"
                        >
                          Ver
                        </button>

                        {/* Anular — solo si está completada y el usuario es admin */}
                        {sale.status === 'completed' && currentUser?.role === 'admin' && (
                          <button
                            onClick={() => handleAnnul(sale.id)}
                            disabled={isAnnulling}
                            className="px-2.5 py-1 rounded-lg bg-red-900/50 hover:bg-red-800/60
                              text-red-400 text-xs transition-colors border border-red-800/40
                              disabled:opacity-40"
                          >
                            {isAnnulling ? '...' : 'Anular'}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Paginación */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-sm">
          <span className="text-slate-500 text-xs">
            Página {page} de {totalPages}
          </span>
          <div className="flex gap-2">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page === 1}
              className="px-3 py-1.5 rounded-lg border border-slate-600 text-slate-400
                hover:text-white hover:bg-slate-700 transition-colors text-xs disabled:opacity-40"
            >
              ← Anterior
            </button>
            <button
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page === totalPages}
              className="px-3 py-1.5 rounded-lg border border-slate-600 text-slate-400
                hover:text-white hover:bg-slate-700 transition-colors text-xs disabled:opacity-40"
            >
              Siguiente →
            </button>
          </div>
        </div>
      )}

      {/* Modal de detalle de venta */}
      {(isLoadingDetail || detailData) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-sm flex flex-col shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-700 flex items-center justify-between">
              <p className="text-white font-semibold text-sm">Detalle de Venta</p>
              <button
                onClick={() => setDetailData(null)}
                className="text-slate-500 hover:text-white text-lg leading-none"
              >
                ✕
              </button>
            </div>

            {isLoadingDetail ? (
              <div className="flex items-center justify-center py-12">
                <span className="w-6 h-6 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
              </div>
            ) : (
              <>
                <div className="overflow-y-auto max-h-[60vh] bg-white rounded-lg mx-4 my-4 shadow-inner">
                  <ReceiptTemplate
                    sale={detailData.sale}
                    items={detailData.items}
                    payments={detailData.payments}
                  />
                </div>
                <div className="px-5 pb-5 flex gap-3">
                  <button
                    onClick={() => setDetailData(null)}
                    className="flex-1 py-2.5 rounded-xl border border-slate-600 text-slate-300
                      hover:bg-slate-700 transition-colors text-sm"
                  >
                    Cerrar
                  </button>
                  <button
                    onClick={() => window.print()}
                    className="flex-1 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500
                      text-white font-semibold text-sm transition-colors"
                  >
                    🖨️ Imprimir
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}