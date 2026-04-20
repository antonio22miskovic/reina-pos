import { useState, useEffect, useCallback } from 'react'
import { useAppStore } from '../../store/appStore'
import { formatUSD } from '../../utils/currency'
import ReceiptTemplate from '../pos/ReceiptTemplate'
import Pagination from '../ui/Pagination'

// Tamaño de página por defecto
const DEFAULT_PAGE_SIZE = 20

// Badges de estado
const STATUS_CONFIG = {
  completed: { label: 'Completada', classes: 'bg-emerald-900/50 text-emerald-400 border-emerald-700/50' },
  annulled:  { label: 'Anulada',    classes: 'bg-red-900/50 text-red-400 border-red-700/50' }
}

// Filtros vacíos por defecto
const EMPTY_FILTERS = {
  status:      'all',
  cashierName: '',
  saleId:      '',
  dateFrom:    '',
  dateTo:      '',
  minUsd:      '',
  maxUsd:      ''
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
 * Historial de ventas con filtros server-side y paginación.
 */
export default function SalesHistory() {
  const currentUser = useAppStore((s) => s.currentUser)

  // Datos de la tabla
  const [sales, setSales]     = useState([])
  const [total, setTotal]     = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)

  // Paginación
  const [page, setPage]         = useState(1)
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE)

  // Filtros (estado del formulario)
  const [filters, setFilters]         = useState(EMPTY_FILTERS)
  const [appliedFilters, setApplied]  = useState(EMPTY_FILTERS)
  const [filtersOpen, setFiltersOpen] = useState(false)

  // Modal de detalle
  const [detailData, setDetailData]         = useState(null)
  const [isLoadingDetail, setIsLoadingDetail] = useState(false)

  // Anulación
  const [annullingId, setAnnullingId] = useState(null)
  const [annulError, setAnnulError]   = useState(null)

  const totalPages = Math.max(1, Math.ceil(total / pageSize))

  // Carga el historial con los filtros y paginación actuales
  const loadHistory = useCallback(async (pg, ps, flt) => {
    setIsLoading(true)
    setLoadError(null)
    const res = await window.api.getSalesHistory({ page: pg, pageSize: ps, filters: flt })
    setIsLoading(false)
    if (res.success) {
      setSales(res.data.sales)
      setTotal(res.data.total)
    } else {
      setLoadError(res.error || 'Error al cargar el historial.')
    }
  }, [])

  useEffect(() => {
    loadHistory(page, pageSize, appliedFilters)
  }, [page, pageSize, appliedFilters, loadHistory])

  // Aplica los filtros y vuelve a la página 1
  function handleApplyFilters(e) {
    e.preventDefault()
    setPage(1)
    setApplied({ ...filters })
  }

  // Limpia todos los filtros
  function handleClearFilters() {
    setFilters(EMPTY_FILTERS)
    setApplied(EMPTY_FILTERS)
    setPage(1)
  }

  // Cambia un campo del formulario de filtros
  function handleFilterChange(field, value) {
    setFilters((prev) => ({ ...prev, [field]: value }))
  }

  // Cambia de página
  function handlePageChange(newPage) {
    setPage(Math.max(1, Math.min(totalPages, newPage)))
  }

  // Cambia el tamaño de página y vuelve a la 1
  function handlePageSizeChange(newSize) {
    setPageSize(newSize)
    setPage(1)
  }

  // Abre el modal de detalle
  async function handleViewDetail(saleId) {
    setIsLoadingDetail(true)
    setDetailData(null)
    const res = await window.api.getSaleDetails({ saleId })
    setIsLoadingDetail(false)
    if (res.success) setDetailData(res.data)
  }

  // Anula una venta con confirmación doble
  async function handleAnnul(saleId) {
    const ok = window.confirm(
      '¿Estás seguro de que deseas ANULAR esta venta?\n\n' +
      'Esta acción revertirá el stock de todos los productos y no se puede deshacer.'
    )
    if (!ok) return

    setAnnullingId(saleId)
    setAnnulError(null)
    const res = await window.api.annulSale({ saleId, userId: currentUser.id })
    setAnnullingId(null)

    if (res.success) {
      loadHistory(page, pageSize, appliedFilters)
    } else {
      setAnnulError(res.error || 'Error al anular la venta.')
    }
  }

  // Cuenta cuántos filtros están activos (para el badge del botón)
  const activeFilterCount = Object.entries(appliedFilters).filter(
    ([k, v]) => k === 'status' ? v !== 'all' : v !== ''
  ).length

  return (
    <div className="flex flex-col gap-4">

      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-xl font-bold text-white">Historial de Ventas</h2>
          <p className="text-slate-400 text-sm mt-0.5">
            {total} {total === 1 ? 'venta' : 'ventas'} encontradas
          </p>
        </div>
        <div className="flex gap-2">
          {/* Botón de filtros */}
          <button
            onClick={() => setFiltersOpen((o) => !o)}
            className={`px-3 py-1.5 rounded-lg border text-xs transition-colors flex items-center gap-1.5
              ${filtersOpen || activeFilterCount > 0
                ? 'border-indigo-500 bg-indigo-600/20 text-indigo-300'
                : 'border-slate-600 text-slate-400 hover:text-white hover:bg-slate-700'}`}
          >
            <span>⚙ Filtros</span>
            {activeFilterCount > 0 && (
              <span className="bg-indigo-500 text-white text-xs rounded-full w-4 h-4 flex items-center justify-center font-bold">
                {activeFilterCount}
              </span>
            )}
          </button>
          {/* Actualizar */}
          <button
            onClick={() => loadHistory(page, pageSize, appliedFilters)}
            className="px-3 py-1.5 rounded-lg border border-slate-600 text-slate-400
              hover:text-white hover:bg-slate-700 transition-colors text-xs"
          >
            ↻ Actualizar
          </button>
        </div>
      </div>

      {/* Panel de filtros */}
      {filtersOpen && (
        <form
          onSubmit={handleApplyFilters}
          className="bg-slate-800/60 border border-slate-700 rounded-xl p-4 flex flex-col gap-3"
        >
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">

            {/* Estado */}
            <div className="flex flex-col gap-1">
              <label className="text-xs text-slate-400 uppercase tracking-wider">Estado</label>
              <select
                value={filters.status}
                onChange={(e) => handleFilterChange('status', e.target.value)}
                className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white
                  text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500"
              >
                <option value="all">Todos</option>
                <option value="completed">Completadas</option>
                <option value="annulled">Anuladas</option>
              </select>
            </div>

            {/* Cajero */}
            <div className="flex flex-col gap-1">
              <label className="text-xs text-slate-400 uppercase tracking-wider">Cajero</label>
              <input
                type="text"
                value={filters.cashierName}
                onChange={(e) => handleFilterChange('cashierName', e.target.value)}
                placeholder="Nombre del cajero..."
                className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white
                  text-xs placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>

            {/* ID de venta */}
            <div className="flex flex-col gap-1">
              <label className="text-xs text-slate-400 uppercase tracking-wider">ID Venta</label>
              <input
                type="text"
                value={filters.saleId}
                onChange={(e) => handleFilterChange('saleId', e.target.value)}
                placeholder="Primeros chars del ID..."
                className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white
                  text-xs placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 font-mono"
              />
            </div>

            {/* Fecha desde */}
            <div className="flex flex-col gap-1">
              <label className="text-xs text-slate-400 uppercase tracking-wider">Fecha Desde</label>
              <input
                type="date"
                value={filters.dateFrom}
                onChange={(e) => handleFilterChange('dateFrom', e.target.value)}
                className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white
                  text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>

            {/* Fecha hasta */}
            <div className="flex flex-col gap-1">
              <label className="text-xs text-slate-400 uppercase tracking-wider">Fecha Hasta</label>
              <input
                type="date"
                value={filters.dateTo}
                onChange={(e) => handleFilterChange('dateTo', e.target.value)}
                className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white
                  text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>

            {/* Monto mínimo USD */}
            <div className="flex flex-col gap-1">
              <label className="text-xs text-slate-400 uppercase tracking-wider">Monto Mín. ($)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={filters.minUsd}
                onChange={(e) => handleFilterChange('minUsd', e.target.value)}
                placeholder="0.00"
                className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white
                  text-xs placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 font-mono"
              />
            </div>

            {/* Monto máximo USD */}
            <div className="flex flex-col gap-1">
              <label className="text-xs text-slate-400 uppercase tracking-wider">Monto Máx. ($)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={filters.maxUsd}
                onChange={(e) => handleFilterChange('maxUsd', e.target.value)}
                placeholder="9999.00"
                className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white
                  text-xs placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 font-mono"
              />
            </div>
          </div>

          {/* Botones del formulario */}
          <div className="flex gap-2 pt-1">
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white
                text-xs font-semibold transition-colors"
            >
              Aplicar Filtros
            </button>
            <button
              type="button"
              onClick={handleClearFilters}
              className="px-4 py-2 rounded-lg border border-slate-600 text-slate-400
                hover:text-white hover:bg-slate-700 transition-colors text-xs"
            >
              Limpiar
            </button>
          </div>
        </form>
      )}

      {/* Error de anulación */}
      {annulError && (
        <p className="text-red-400 text-sm bg-red-950/40 border border-red-800/40 rounded-lg px-4 py-3">
          {annulError}
        </p>
      )}

      {/* Tabla */}
      <div className="bg-slate-800/50 border border-slate-700 rounded-xl overflow-hidden">
        {isLoading ? (
          <div className="flex items-center justify-center py-16">
            <span className="w-7 h-7 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : loadError ? (
          <p className="text-red-400 text-sm p-6">{loadError}</p>
        ) : sales.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-14 gap-2 text-slate-500">
            <span className="text-3xl">🔍</span>
            <p className="text-sm">No se encontraron ventas con los filtros aplicados.</p>
            {activeFilterCount > 0 && (
              <button onClick={handleClearFilters} className="text-indigo-400 text-xs hover:underline mt-1">
                Limpiar filtros
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-700 text-slate-400 text-xs uppercase tracking-wider bg-slate-800/40">
                    <th className="text-left px-4 py-3">Fecha</th>
                    <th className="text-left px-4 py-3">ID</th>
                    <th className="text-left px-4 py-3">Cajero</th>
                    <th className="text-right px-4 py-3">Total USD</th>
                    <th className="text-right px-4 py-3">Total Bs</th>
                    <th className="text-center px-4 py-3">Estado</th>
                    <th className="text-center px-4 py-3">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {sales.map((sale) => {
                    const statusCfg = STATUS_CONFIG[sale.status] ?? STATUS_CONFIG.completed
                    const isAnnulling = annullingId === sale.id
                    const isAnnulled = sale.status === 'annulled'

                    return (
                      <tr
                        key={sale.id}
                        className={`border-b border-slate-700/50 transition-colors
                          ${isAnnulled ? 'opacity-50' : 'hover:bg-slate-700/30'}`}
                      >
                        {/* Fecha */}
                        <td className="px-4 py-3 text-slate-300 font-mono text-xs whitespace-nowrap">
                          {fmtDate(sale.created_at)}
                        </td>

                        {/* ID */}
                        <td className="px-4 py-3">
                          <span className="text-slate-400 font-mono text-xs">
                            #{sale.id.slice(0, 8).toUpperCase()}
                          </span>
                        </td>

                        {/* Cajero */}
                        <td className="px-4 py-3 text-slate-300 text-xs">{sale.cashier_name}</td>

                        {/* Total USD */}
                        <td className="px-4 py-3 text-right">
                          <span className={`font-mono font-semibold text-xs
                            ${isAnnulled ? 'line-through text-slate-500' : 'text-white'}`}>
                            {formatUSD(sale.total_usd)}
                          </span>
                        </td>

                        {/* Total Bs */}
                        <td className="px-4 py-3 text-right">
                          <span className={`font-mono text-xs
                            ${isAnnulled ? 'line-through text-slate-600' : 'text-slate-400'}`}>
                            Bs {(Math.round((sale.total_bs ?? 0) * 100) / 100).toFixed(2)}
                          </span>
                        </td>

                        {/* Badge estado */}
                        <td className="px-4 py-3 text-center">
                          <span className={`inline-block px-2 py-0.5 rounded-full text-xs border ${statusCfg.classes}`}>
                            {statusCfg.label}
                          </span>
                        </td>

                        {/* Acciones */}
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-center gap-2">
                            <button
                              onClick={() => handleViewDetail(sale.id)}
                              className="px-2.5 py-1 rounded-lg bg-slate-700 hover:bg-slate-600
                                text-slate-300 text-xs transition-colors"
                            >
                              Ver
                            </button>
                            {!isAnnulled && currentUser?.role === 'admin' && (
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
            </div>

            {/* Paginación reutilizable */}
            <Pagination
              page={page}
              totalPages={totalPages}
              totalCount={total}
              pageSize={pageSize}
              onPageChange={handlePageChange}
              onPageSizeChange={handlePageSizeChange}
            />
          </>
        )}
      </div>

      {/* Modal de detalle */}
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