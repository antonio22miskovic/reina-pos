import { useState, useEffect, useCallback } from 'react'
import { useAppStore } from '../../store/appStore'
import { formatUSD } from '../../utils/currency'
import Pagination from '../ui/Pagination'
import ZReportTemplate from '../pos/ZReportTemplate'

const DEFAULT_PAGE_SIZE = 20

const FISCAL_STATUS_CONFIG = {
  completed: { label: 'Completado', classes: 'bg-emerald-900/50 text-emerald-400 border-emerald-700/50' },
  failed: { label: 'Fallido', classes: 'bg-red-900/50 text-red-400 border-red-700/50' },
  pending: { label: 'Pendiente', classes: 'bg-yellow-900/50 text-yellow-400 border-yellow-700/50' }
}

const PAYMENT_LABELS = {
  CASH_USD: 'Efectivo USD',
  CASH_BS: 'Efectivo Bs',
  PAGO_MOVIL: 'Pago Móvil',
  ZELLE: 'Zelle',
  CARD: 'Punto de Venta',
  CASHEA: 'Cashea',
  CRYPTO: 'USDT / Crypto'
}

const getDefaultDateRange = () => {
  const endDate = new Date()
  const startDate = new Date()
  startDate.setDate(startDate.getDate() - 30)
  return {
    dateFrom: startDate.toISOString().split('T')[0],
    dateTo: endDate.toISOString().split('T')[0]
  }
}

const EMPTY_FILTERS = {
  ...getDefaultDateRange(),
  cashierName: '',
  fiscalStatus: 'all',
  minTotalUsd: '',
  maxTotalUsd: '',
  zReportNumber: ''
}

function fmtDate(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  const pad = (n) => String(n).padStart(2, '0')
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function fmtUsd(amount) {
  return `$${(Math.round((amount ?? 0) * 100) / 100).toFixed(2)}`
}

function fmtVes(amount) {
  return `Bs ${(Math.round((amount ?? 0) * 100) / 100).toFixed(2)}`
}

function fmtDateShort(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  const pad = (n) => String(n).padStart(2, '0')
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`
}

const IVA_LABELS = {
  G: 'General (16%)',
  R: 'Reducida (8%)',
  A: 'Adicional (31%)',
  E: 'Exento (0%)'
}

export default function ShiftHistory() {
  const [shifts, setShifts] = useState([])
  const [total, setTotal] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)

  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE)

  const [filters, setFilters] = useState(EMPTY_FILTERS)
  const [appliedFilters, setApplied] = useState(EMPTY_FILTERS)
  const [filtersOpen, setFiltersOpen] = useState(false)

  const [detailData, setDetailData] = useState(null)
  const [isLoadingDetail, setIsLoadingDetail] = useState(false)

  const totalPages = Math.max(1, Math.ceil(total / pageSize))

  const loadHistory = useCallback(async (pg, ps, flt) => {
    setIsLoading(true)
    setLoadError(null)
    const res = await window.api.getShiftHistory({
      page: pg,
      pageSize: ps,
      dateFrom: flt.dateFrom,
      dateTo: flt.dateTo,
      cashierName: flt.cashierName || undefined,
      fiscalStatus: flt.fiscalStatus !== 'all' ? flt.fiscalStatus : undefined,
      minTotalUsd: flt.minTotalUsd ? parseFloat(flt.minTotalUsd) : undefined,
      maxTotalUsd: flt.maxTotalUsd ? parseFloat(flt.maxTotalUsd) : undefined,
      zReportNumber: flt.zReportNumber ? parseInt(flt.zReportNumber, 10) : undefined
    })
    setIsLoading(false)
    if (res.success) {
      setShifts(res.data.shifts)
      setTotal(res.data.total)
    } else {
      setLoadError(res.error || 'Error al cargar el historial.')
    }
  }, [])

  useEffect(() => {
    loadHistory(page, pageSize, appliedFilters)
  }, [page, pageSize, appliedFilters, loadHistory])

  function handleApplyFilters(e) {
    e.preventDefault()
    setPage(1)
    setApplied({ ...filters })
  }

  function handleClearFilters() {
    setFilters(EMPTY_FILTERS)
    setApplied(EMPTY_FILTERS)
    setPage(1)
  }

  function handleFilterChange(field, value) {
    setFilters((prev) => ({ ...prev, [field]: value }))
  }

  function handlePageChange(newPage) {
    setPage(Math.max(1, Math.min(totalPages, newPage)))
  }

  function handlePageSizeChange(newSize) {
    setPageSize(newSize)
    setPage(1)
  }

  async function handleViewDetail(shiftId) {
    setIsLoadingDetail(true)
    setDetailData(null)
    const res = await window.api.getShiftHistorySummary({ shiftId })
    setIsLoadingDetail(false)
    if (res.success) setDetailData(res.data)
  }

  const activeFilterCount = Object.entries(appliedFilters).filter(
    ([k, v]) => k === 'fiscalStatus' ? v !== 'all' : v !== ''
  ).length

  return (
    <div className="flex flex-col gap-4">

      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-xl font-bold text-white">Historial de Turnos</h2>
          <p className="text-slate-400 text-sm mt-0.5">
            {total} {total === 1 ? 'turno' : 'turnos'} encontrados
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setFiltersOpen((o) => !o)}
            className={`px-3 py-1.5 rounded-lg border text-xs transition-colors flex items-center gap-1.5
              ${filtersOpen || activeFilterCount > 0
                ? 'border-indigo-500 bg-indigo-600/20 text-indigo-300'
                : 'border-slate-600 text-slate-400 hover:text-white hover:bg-slate-700'}`}
          >
            <span>Filtros</span>
            {activeFilterCount > 0 && (
              <span className="bg-indigo-500 text-white text-xs rounded-full w-4 h-4 flex items-center justify-center font-bold">
                {activeFilterCount}
              </span>
            )}
          </button>
          <button
            onClick={() => loadHistory(page, pageSize, appliedFilters)}
            className="px-3 py-1.5 rounded-lg border border-slate-600 text-slate-400
              hover:text-white hover:bg-slate-700 transition-colors text-xs"
          >
            Actualizar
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

            {/* Fecha Desde */}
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

            {/* Fecha Hasta */}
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

            {/* Estado Fiscal */}
            <div className="flex flex-col gap-1">
              <label className="text-xs text-slate-400 uppercase tracking-wider">Estado Fiscal</label>
              <select
                value={filters.fiscalStatus}
                onChange={(e) => handleFilterChange('fiscalStatus', e.target.value)}
                className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white
                  text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500"
              >
                <option value="all">Todos</option>
                <option value="completed">Completado</option>
                <option value="failed">Fallido</option>
                <option value="pending">Pendiente</option>
              </select>
            </div>

            {/* Monto Mínimo USD */}
            <div className="flex flex-col gap-1">
              <label className="text-xs text-slate-400 uppercase tracking-wider">Total Mín. ($)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={filters.minTotalUsd}
                onChange={(e) => handleFilterChange('minTotalUsd', e.target.value)}
                placeholder="0.00"
                className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white
                  text-xs placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 font-mono"
              />
            </div>

            {/* Monto Máximo USD */}
            <div className="flex flex-col gap-1">
              <label className="text-xs text-slate-400 uppercase tracking-wider">Total Máx. ($)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={filters.maxTotalUsd}
                onChange={(e) => handleFilterChange('maxTotalUsd', e.target.value)}
                placeholder="9999.00"
                className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white
                  text-xs placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 font-mono"
              />
            </div>

            {/* # Reporte Z */}
            <div className="flex flex-col gap-1">
              <label className="text-xs text-slate-400 uppercase tracking-wider"># Reporte Z</label>
              <input
                type="number"
                min="1"
                step="1"
                value={filters.zReportNumber}
                onChange={(e) => handleFilterChange('zReportNumber', e.target.value)}
                placeholder="Ej: 5"
                className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white
                  text-xs placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 font-mono"
              />
            </div>
          </div>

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

      {/* Error */}
      {loadError && (
        <p className="text-red-400 text-sm bg-red-950/40 border border-red-800/40 rounded-lg px-4 py-3">
          {loadError}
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
        ) : shifts.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-14 gap-2 text-slate-500">
            <span className="text-3xl">🔍</span>
            <p className="text-sm">No se encontraron turnos con los filtros aplicados.</p>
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
                    <th className="text-left px-4 py-3">Apertura</th>
                    <th className="text-left px-4 py-3">Cierre</th>
                    <th className="text-left px-4 py-3">Cajero</th>
                    <th className="text-right px-4 py-3">Total USD</th>
                    <th className="text-right px-4 py-3">Total Bs</th>
                    <th className="text-right px-4 py-3">Trans.</th>
                    <th className="text-center px-4 py-3"># Z</th>
                    <th className="text-center px-4 py-3">Estado Fiscal</th>
                    <th className="text-center px-4 py-3">Acción</th>
                  </tr>
                </thead>
                <tbody>
                  {shifts.map((s) => {
                    const fiscalCfg = FISCAL_STATUS_CONFIG[s.fiscal_closure_status] || FISCAL_STATUS_CONFIG.pending
                    return (
                      <tr
                        key={s.id}
                        className="border-b border-slate-700/50 transition-colors hover:bg-slate-700/30"
                      >
                        <td className="px-4 py-3 text-slate-300 font-mono text-xs whitespace-nowrap">
                          {fmtDate(s.opening_time)}
                        </td>
                        <td className="px-4 py-3 text-slate-300 font-mono text-xs whitespace-nowrap">
                          {fmtDate(s.closing_time)}
                        </td>
                        <td className="px-4 py-3 text-slate-300 text-xs">{s.cashier_name}</td>
                        <td className="px-4 py-3 text-right">
                          <span className="font-mono font-semibold text-xs text-white">
                            {formatUSD(s.total_sales_usd)}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <span className="font-mono text-xs text-slate-400">
                            Bs {(Math.round((s.total_sales_ves ?? 0) * 100) / 100).toFixed(2)}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs text-slate-400">
                          {s.total_transactions ?? 0}
                        </td>
                        <td className="px-4 py-3 text-center font-mono text-xs text-slate-400">
                          {s.z_report_number ? `#${s.z_report_number}` : '—'}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className={`inline-block px-2 py-0.5 rounded-full text-xs border ${fiscalCfg.classes}`}>
                            {fiscalCfg.label}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <button
                            onClick={() => handleViewDetail(s.id)}
                            className="px-2.5 py-1 rounded-lg bg-slate-700 hover:bg-slate-600
                              text-slate-300 text-xs transition-colors"
                          >
                            Ver
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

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
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-lg flex flex-col shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-700 flex items-center justify-between">
              <p className="text-white font-semibold text-sm">Resumen del Turno</p>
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
              <div className="px-5 py-4 max-h-[70vh] overflow-y-auto space-y-4 text-sm">

                {/* Cabecera del turno */}
                <div className="bg-slate-800/60 rounded-xl p-4 space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Cajero</span>
                    <span className="text-white font-medium">{detailData.shift.cashier_name}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Apertura</span>
                    <span className="text-slate-300">{fmtDate(detailData.shift.opening_time)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Cierre</span>
                    <span className="text-slate-300">{fmtDate(detailData.shift.closing_time)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400"># Reporte Z</span>
                    <span className="text-white font-mono">#{detailData.shift.z_report_number || '—'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Transacciones</span>
                    <span className="text-white font-mono">{detailData.totalTransactions ?? 0}</span>
                  </div>
                </div>

                {/* Totales */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="bg-indigo-950/30 border border-indigo-800/50 rounded-xl p-4 text-center">
                    <div className="text-xs text-indigo-400 font-medium">Total USD</div>
                    <div className="text-xl font-bold text-white font-mono mt-1">
                      {fmtUsd(detailData.totalSalesUsd)}
                    </div>
                  </div>
                  <div className="bg-emerald-950/30 border border-emerald-800/50 rounded-xl p-4 text-center">
                    <div className="text-xs text-emerald-400 font-medium">Total Bs</div>
                    <div className="text-xl font-bold text-emerald-300 font-mono mt-1">
                      {fmtVes(detailData.totalSalesVes)}
                    </div>
                  </div>
                </div>

                {/* Desglose por método de pago */}
                <div>
                  <h4 className="text-xs text-slate-400 uppercase tracking-wider font-semibold mb-2">
                    Pagos por Método
                  </h4>
                  <div className="bg-slate-800/40 rounded-xl overflow-hidden">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-slate-700 text-slate-500 uppercase tracking-wider">
                          <th className="text-left px-3 py-2">Método</th>
                          <th className="text-right px-3 py-2">USD</th>
                          <th className="text-right px-3 py-2">Bs</th>
                          <th className="text-right px-3 py-2">IGTF</th>
                        </tr>
                      </thead>
                      <tbody>
                        {detailData.paymentsByMethod?.length > 0 ? (
                          detailData.paymentsByMethod.map((p, i) => (
                            <tr key={i} className="border-b border-slate-700/50">
                              <td className="px-3 py-2 text-slate-300">{PAYMENT_LABELS[p.method] || p.method}</td>
                              <td className="px-3 py-2 text-right font-mono text-slate-300">{p.total_usd > 0 ? fmtUsd(p.total_usd) : '—'}</td>
                              <td className="px-3 py-2 text-right font-mono text-slate-300">{p.total_ves > 0 ? fmtVes(p.total_ves) : '—'}</td>
                              <td className="px-3 py-2 text-right font-mono text-slate-400">{p.total_igtf > 0 ? fmtUsd(p.total_igtf) : '—'}</td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan="4" className="px-3 py-3 text-center text-slate-500">Sin pagos registrados</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Breakdown de IVA */}
                {detailData.ivaBreakdown?.length > 0 && (
                  <div>
                    <h4 className="text-xs text-slate-400 uppercase tracking-wider font-semibold mb-2">
                      Desglose de IVA
                    </h4>
                    <div className="bg-slate-800/40 rounded-xl overflow-hidden">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-b border-slate-700 text-slate-500 uppercase tracking-wider">
                            <th className="text-left px-3 py-2">Tasa</th>
                            <th className="text-right px-3 py-2">Base</th>
                            <th className="text-right px-3 py-2">Monto</th>
                          </tr>
                        </thead>
                        <tbody>
                          {detailData.ivaBreakdown.map((t, i) => (
                            <tr key={i} className="border-b border-slate-700/50">
                              <td className="px-3 py-2 text-slate-300">{IVA_LABELS[t.tax_type] || t.tax_type}</td>
                              <td className="px-3 py-2 text-right font-mono text-slate-300">{fmtUsd(t.base)}</td>
                              <td className="px-3 py-2 text-right font-mono text-slate-300">{fmtUsd(t.monto)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* IGTF Total */}
                {detailData.igtfTotal > 0 && (
                  <div className="bg-red-950/30 border border-red-800/50 rounded-xl p-3 flex justify-between items-center">
                    <span className="text-sm text-red-400 font-medium">IGTF Total (3%)</span>
                    <span className="text-sm font-bold text-red-400 font-mono">{fmtUsd(detailData.igtfTotal)}</span>
                  </div>
                )}

              </div>
            )}
            <div className="px-5 pb-5 flex gap-3 pt-2">
              <button
                onClick={() => setDetailData(null)}
                className="flex-1 py-2.5 rounded-xl border border-slate-600 text-slate-300
                  hover:bg-slate-700 transition-colors text-sm"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
