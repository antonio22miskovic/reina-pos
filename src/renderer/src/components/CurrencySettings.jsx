import { useState, useEffect, useCallback } from 'react'
import { useAppStore } from '../store/appStore'
import { formatVES } from '../utils/currency'
import Pagination from './ui/Pagination'

/**
 * Columnas disponibles para ordenar el histórico de tasas.
 */
const SORT_FIELDS = {
  created_at: 'Fecha',
  rate: 'Tasa'
}

export default function CurrencySettings() {
  const currentUser = useAppStore((s) => s.currentUser)
  const fetchCurrentRate = useAppStore((s) => s.fetchCurrentRate)

  // Estado del formulario de nueva tasa
  const [rateInput, setRateInput] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isFetching, setIsFetching] = useState(false)
  const [formError, setFormError] = useState(null)
  const [successMsg, setSuccessMsg] = useState(null)

  // Estado del histórico con paginación, filtros y sort
  const [history, setHistory] = useState([])
  const [meta, setMeta] = useState({ totalCount: 0, page: 1, pageSize: 10, totalPages: 1 })
  const [pageSize, setPageSize] = useState(10)
  const [filters, setFilters] = useState({ dateFrom: '', dateTo: '', priceMin: '', priceMax: '' })
  const [activeFilters, setActiveFilters] = useState({})
  const [sort, setSort] = useState({ field: 'created_at', direction: 'DESC' })

  const loadHistory = useCallback(
    async (page = 1, filtersToApply = activeFilters, sortToApply = sort, size = pageSize) => {
      const payload = {
        page,
        pageSize: size,
        filters: {
          dateFrom: filtersToApply.dateFrom || undefined,
          dateTo: filtersToApply.dateTo || undefined,
          priceMin:
            filtersToApply.priceMin !== '' ? parseFloat(filtersToApply.priceMin) : undefined,
          priceMax: filtersToApply.priceMax !== '' ? parseFloat(filtersToApply.priceMax) : undefined
        },
        sort: sortToApply
      }
      const res = await window.api.getRateHistory(payload)
      if (res.success) {
        setHistory(res.data)
        if (res.meta) setMeta(res.meta)
      }
    },
    [activeFilters, sort, pageSize]
  )

  useEffect(() => {
    loadHistory(1)
  }, [loadHistory])

  // Cambia el ordenamiento al hacer clic en una cabecera de columna
  function handleSortChange(field) {
    const newSort =
      sort.field === field
        ? { field, direction: sort.direction === 'DESC' ? 'ASC' : 'DESC' }
        : { field, direction: 'DESC' }
    setSort(newSort)
    loadHistory(1, activeFilters, newSort, pageSize)
  }

  function handleFilterChange(field, value) {
    setFilters((f) => ({ ...f, [field]: value }))
  }

  function handleApplyFilters(e) {
    e.preventDefault()
    setActiveFilters(filters)
    loadHistory(1, filters, sort, pageSize)
  }

  function handleClearFilters() {
    const empty = { dateFrom: '', dateTo: '', priceMin: '', priceMax: '' }
    setFilters(empty)
    setActiveFilters({})
    loadHistory(1, {}, sort, pageSize)
  }

  function handlePageSizeChange(newSize) {
    setPageSize(newSize)
    loadHistory(1, activeFilters, sort, newSize)
  }

  // Ícono de ordenamiento para las cabeceras de columna
  function SortIcon({ field }) {
    if (sort.field !== field) return <span className="text-slate-600 ml-1">↕</span>
    return <span className="text-indigo-400 ml-1">{sort.direction === 'DESC' ? '↓' : '↑'}</span>
  }

  async function handleFetchBcv() {
    setIsFetching(true)
    setFormError(null)
    setSuccessMsg(null)
    const res = await window.api.fetchBcvRate()
    setIsFetching(false)
    if (res.success) {
      setRateInput(String(res.data))
      setSuccessMsg(
        `Tasa obtenida del BCV: ${res.data.toFixed(2)} Bs/$. Presiona "Actualizar" para guardar.`
      )
    } else {
      setFormError(res.error)
    }
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setFormError(null)
    setSuccessMsg(null)
    const parsed = parseFloat(rateInput)
    if (isNaN(parsed) || parsed <= 0) {
      setFormError('Ingresa una tasa válida mayor que cero.')
      return
    }
    setIsSubmitting(true)
    const res = await window.api.updateExchangeRate({ rate: parsed, userId: currentUser.id })
    setIsSubmitting(false)
    if (res.success) {
      setRateInput('')
      setSuccessMsg(`Tasa actualizada a ${formatVES(parsed)} por dólar.`)
      await fetchCurrentRate()
      await loadHistory(1)
    } else {
      setFormError(res.error ?? 'Error al actualizar la tasa.')
    }
  }

  const hasActiveFilters = Object.values(activeFilters).some((v) => v !== '' && v !== undefined)

  return (
    <div className="max-w-3xl mx-auto flex flex-col gap-6">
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
              setFormError(null)
              setSuccessMsg(null)
            }}
            placeholder="Ej: 36.55"
            className="flex-1 bg-slate-800 border border-slate-600 rounded-lg px-4 py-2.5
              text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-colors"
          />
          <button
            type="button"
            onClick={handleFetchBcv}
            disabled={isFetching || isSubmitting}
            className="px-4 py-2.5 rounded-lg bg-slate-700 hover:bg-slate-600 border border-slate-500
              text-slate-200 text-sm font-medium transition-colors disabled:opacity-50 flex items-center gap-2 whitespace-nowrap"
          >
            {isFetching ? (
              <>
                <span className="w-3.5 h-3.5 border-2 border-slate-400 border-t-transparent rounded-full animate-spin" />
                Obteniendo...
              </>
            ) : (
              <>⚡ Obtener del BCV</>
            )}
          </button>
          <button
            type="submit"
            disabled={isSubmitting || isFetching}
            className="px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-sm transition-colors disabled:opacity-50"
          >
            {isSubmitting ? 'Guardando...' : 'Actualizar'}
          </button>
        </div>
        {formError && <p className="text-sm text-red-400">{formError}</p>}
        {successMsg && <p className="text-sm text-emerald-400">{successMsg}</p>}
      </form>

      {/* Histórico con filtros, sort y paginación */}
      <div className="bg-slate-800/50 border border-slate-700 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-700 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white">Histórico de Tasas</h3>
          <span className="text-xs text-slate-500">{meta.totalCount} registros</span>
        </div>

        {/* Barra de filtros */}
        <form
          onSubmit={handleApplyFilters}
          className="px-6 py-3 border-b border-slate-700 bg-slate-900/30"
        >
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-xs text-slate-500">Fecha desde</label>
              <input
                type="date"
                value={filters.dateFrom}
                onChange={(e) => handleFilterChange('dateFrom', e.target.value)}
                className="bg-slate-800 border border-slate-600 rounded px-3 py-1.5 text-white text-xs
                  focus:outline-none focus:ring-1 focus:ring-indigo-500 transition-colors"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs text-slate-500">Fecha hasta</label>
              <input
                type="date"
                value={filters.dateTo}
                onChange={(e) => handleFilterChange('dateTo', e.target.value)}
                className="bg-slate-800 border border-slate-600 rounded px-3 py-1.5 text-white text-xs
                  focus:outline-none focus:ring-1 focus:ring-indigo-500 transition-colors"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs text-slate-500">Tasa mínima</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={filters.priceMin}
                onChange={(e) => handleFilterChange('priceMin', e.target.value)}
                placeholder="0.00"
                className="bg-slate-800 border border-slate-600 rounded px-3 py-1.5 text-white text-xs
                  placeholder-slate-600 focus:outline-none focus:ring-1 focus:ring-indigo-500 transition-colors"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs text-slate-500">Tasa máxima</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={filters.priceMax}
                onChange={(e) => handleFilterChange('priceMax', e.target.value)}
                placeholder="0.00"
                className="bg-slate-800 border border-slate-600 rounded px-3 py-1.5 text-white text-xs
                  placeholder-slate-600 focus:outline-none focus:ring-1 focus:ring-indigo-500 transition-colors"
              />
            </div>
          </div>
          <div className="flex gap-2 mt-3">
            <button
              type="submit"
              className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors"
            >
              Filtrar
            </button>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleClearFilters}
                className="px-4 py-1.5 rounded-lg border border-slate-600 text-slate-400 text-xs hover:bg-slate-700 transition-colors"
              >
                Limpiar
              </button>
            )}
          </div>
        </form>

        {/* Tabla con cabeceras ordenables */}
        {history.length === 0 ? (
          <p className="text-slate-500 text-sm text-center py-8">
            {hasActiveFilters
              ? 'Sin resultados para los filtros aplicados.'
              : 'No hay registros de tasas aún.'}
          </p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-slate-400 text-xs uppercase tracking-wider border-b border-slate-700">
                {/* Cabecera Fecha — clickeable para ordenar */}
                <th className="px-6 py-3 text-left">
                  <button
                    type="button"
                    onClick={() => handleSortChange('created_at')}
                    className="flex items-center hover:text-white transition-colors"
                  >
                    {SORT_FIELDS.created_at}
                    <SortIcon field="created_at" />
                  </button>
                </th>
                {/* Cabecera Tasa — clickeable para ordenar */}
                <th className="px-6 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleSortChange('rate')}
                    className="flex items-center ml-auto hover:text-white transition-colors"
                  >
                    {SORT_FIELDS.rate} (Bs/$)
                    <SortIcon field="rate" />
                  </button>
                </th>
                <th className="px-6 py-3 text-left">Usuario</th>
              </tr>
            </thead>
            <tbody>
              {history.map((entry, i) => (
                <tr
                  key={entry.id}
                  className={`border-t border-slate-700/50 ${i === 0 && meta.page === 1 ? 'text-white' : 'text-slate-300'}`}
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

        {/* Paginación */}
        <Pagination
          page={meta.page}
          totalPages={meta.totalPages}
          totalCount={meta.totalCount}
          pageSize={meta.pageSize}
          onPageChange={(page) => loadHistory(page, activeFilters, sort, pageSize)}
          onPageSizeChange={handlePageSizeChange}
        />
      </div>
    </div>
  )
}
