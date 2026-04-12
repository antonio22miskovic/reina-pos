import PropTypes from 'prop-types'

/**
 * Opciones disponibles para el selector de registros por página.
 */
const PAGE_SIZE_OPTIONS = [10, 20, 30, 50]

/**
 * Componente de paginación reutilizable con selector de tamaño de página.
 * Siempre muestra el contador de registros y el selector de cantidad.
 * Los botones de navegación solo aparecen cuando hay más de una página.
 */
export default function Pagination({ page, totalPages, totalCount, pageSize, onPageChange, onPageSizeChange }) {
  const from = totalCount === 0 ? 0 : (page - 1) * pageSize + 1
  const to = Math.min(page * pageSize, totalCount)

  return (
    <div className="flex items-center justify-between px-4 py-3 border-t border-slate-700 bg-slate-800/30 flex-wrap gap-3">
      {/* Izquierda: contador + selector de cantidad por página */}
      <div className="flex items-center gap-3">
        <span className="text-xs text-slate-400">
          {totalCount === 0
            ? 'Sin resultados'
            : totalPages <= 1
              ? `${totalCount} producto${totalCount !== 1 ? 's' : ''}`
              : `${from}–${to} de ${totalCount} productos`}
        </span>

        {/* Selector de registros por página */}
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-slate-500">Mostrar</span>
          <select
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            className="bg-slate-800 border border-slate-600 rounded px-2 py-1 text-white
              text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500 transition-colors"
          >
            {PAGE_SIZE_OPTIONS.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
          <span className="text-xs text-slate-500">por página</span>
        </div>
      </div>

      {/* Derecha: botones de navegación (solo si hay más de una página) */}
      {totalPages > 1 && (
        <div className="flex items-center gap-1">
          <button
            onClick={() => onPageChange(1)}
            disabled={page === 1}
            className="px-2 py-1.5 rounded text-xs text-slate-400 hover:text-white
              hover:bg-slate-700 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            title="Primera página"
          >
            «
          </button>
          <button
            onClick={() => onPageChange(page - 1)}
            disabled={page === 1}
            className="px-3 py-1.5 rounded text-xs text-slate-300 hover:text-white
              hover:bg-slate-700 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
          >
            ← Anterior
          </button>
          <span className="px-3 py-1.5 text-xs text-white bg-indigo-600 rounded font-medium">
            {page} / {totalPages}
          </span>
          <button
            onClick={() => onPageChange(page + 1)}
            disabled={page === totalPages}
            className="px-3 py-1.5 rounded text-xs text-slate-300 hover:text-white
              hover:bg-slate-700 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
          >
            Siguiente →
          </button>
          <button
            onClick={() => onPageChange(totalPages)}
            disabled={page === totalPages}
            className="px-2 py-1.5 rounded text-xs text-slate-400 hover:text-white
              hover:bg-slate-700 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            title="Última página"
          >
            »
          </button>
        </div>
      )}
    </div>
  )
}

Pagination.propTypes = {
  page: PropTypes.number.isRequired,
  totalPages: PropTypes.number.isRequired,
  totalCount: PropTypes.number.isRequired,
  pageSize: PropTypes.number.isRequired,
  onPageChange: PropTypes.func.isRequired,
  onPageSizeChange: PropTypes.func.isRequired
}
