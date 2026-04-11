import { useState } from 'react'
import PropTypes from 'prop-types'

/**
 * Número de filas por página en la tabla de previsualización.
 */
const PAGE_SIZE = 20

/**
 * Modal de previsualización de importación Excel.
 * Muestra las filas parseadas con checkboxes, paginación y validación visual.
 * Solo permite importar las filas seleccionadas y válidas.
 *
 * @param {{ rows, onConfirm, onClose }} props
 */
export default function ImportPreviewModal({ rows, onConfirm, onClose }) {
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState(() => {
    // Pre-selecciona todas las filas válidas por defecto
    const set = new Set()
    rows.forEach((r, i) => { if (r._valid) set.add(i) })
    return set
  })
  const [isImporting, setIsImporting] = useState(false)

  const totalPages = Math.ceil(rows.length / PAGE_SIZE)
  const pageRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

  const validCount = rows.filter((r) => r._valid).length
  const selectedCount = selected.size

  // Checkbox maestro: selecciona/deselecciona todas las filas válidas de la página actual
  function togglePageAll() {
    const pageIndices = pageRows
      .map((_, i) => (page - 1) * PAGE_SIZE + i)
      .filter((i) => rows[i]._valid)

    const allSelected = pageIndices.every((i) => selected.has(i))
    const next = new Set(selected)

    if (allSelected) {
      pageIndices.forEach((i) => next.delete(i))
    } else {
      pageIndices.forEach((i) => next.add(i))
    }
    setSelected(next)
  }

  function toggleRow(globalIndex) {
    if (!rows[globalIndex]._valid) return
    const next = new Set(selected)
    if (next.has(globalIndex)) next.delete(globalIndex)
    else next.add(globalIndex)
    setSelected(next)
  }

  async function handleConfirm() {
    const toImport = rows.filter((_, i) => selected.has(i))
    setIsImporting(true)
    await onConfirm(toImport)
    setIsImporting(false)
  }

  const pageValidIndices = pageRows
    .map((_, i) => (page - 1) * PAGE_SIZE + i)
    .filter((i) => rows[i]._valid)
  const pageAllSelected = pageValidIndices.length > 0 && pageValidIndices.every((i) => selected.has(i))

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl w-full max-w-5xl max-h-[90vh] flex flex-col">
        {/* Cabecera */}
        <div className="px-6 py-4 border-b border-slate-700 flex items-center justify-between flex-shrink-0">
          <div>
            <h2 className="text-lg font-bold text-white">Previsualización de Importación</h2>
            <p className="text-slate-400 text-xs mt-0.5">
              {rows.length} filas leídas · {validCount} válidas · {rows.length - validCount} con errores
            </p>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white text-xl leading-none">✕</button>
        </div>

        {/* Tabla paginada */}
        <div className="flex-1 overflow-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-slate-900 z-10">
              <tr className="text-slate-400 text-xs uppercase tracking-wider border-b border-slate-700">
                <th className="px-4 py-3 text-center w-10">
                  {/* Checkbox maestro de la página */}
                  <input
                    type="checkbox"
                    checked={pageAllSelected}
                    onChange={togglePageAll}
                    className="accent-indigo-500 w-4 h-4"
                  />
                </th>
                <th className="px-4 py-3 text-left">Fila</th>
                <th className="px-4 py-3 text-left">Barcode</th>
                <th className="px-4 py-3 text-left">Nombre</th>
                <th className="px-4 py-3 text-left">Categoría</th>
                <th className="px-4 py-3 text-right">Precio USD</th>
                <th className="px-4 py-3 text-right">Stock</th>
                <th className="px-4 py-3 text-left">Estado</th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map((row, localIndex) => {
                const globalIndex = (page - 1) * PAGE_SIZE + localIndex
                const isSelected = selected.has(globalIndex)

                return (
                  <tr
                    key={globalIndex}
                    onClick={() => toggleRow(globalIndex)}
                    className={`border-t border-slate-800 cursor-pointer transition-colors
                      ${!row._valid ? 'bg-red-900/10' : isSelected ? 'bg-indigo-900/10' : 'hover:bg-slate-800/40'}`}
                  >
                    <td className="px-4 py-2.5 text-center">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        disabled={!row._valid}
                        onChange={() => toggleRow(globalIndex)}
                        onClick={(e) => e.stopPropagation()}
                        className="accent-indigo-500 w-4 h-4 disabled:opacity-30"
                      />
                    </td>
                    <td className="px-4 py-2.5 text-slate-500 text-xs font-mono">{row._index}</td>
                    <td className="px-4 py-2.5 text-slate-300 font-mono text-xs">{row.barcode ?? '—'}</td>
                    <td className="px-4 py-2.5">
                      <p className={`font-medium ${row._valid ? 'text-white' : 'text-red-300'}`}>
                        {row.name || <span className="italic text-red-400">Sin nombre</span>}
                      </p>
                      {/* Muestra los errores de validación en rojo */}
                      {row._errors?.length > 0 && (
                        <p className="text-red-400 text-xs mt-0.5">{row._errors.join(' · ')}</p>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-slate-400 text-xs">{row.category}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-white">
                      ${parseFloat(row.price_usd).toFixed(2)}
                    </td>
                    <td className="px-4 py-2.5 text-right text-slate-300">{row.stock}</td>
                    <td className="px-4 py-2.5">
                      {row._valid ? (
                        <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-900/40 text-emerald-400">
                          Válida
                        </span>
                      ) : (
                        <span className="text-xs px-2 py-0.5 rounded-full bg-red-900/40 text-red-400">
                          Error
                        </span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        {/* Paginación y acciones */}
        <div className="px-6 py-4 border-t border-slate-700 flex items-center justify-between flex-shrink-0 gap-4">
          {/* Paginación */}
          <div className="flex items-center gap-2">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page === 1}
              className="px-3 py-1.5 rounded-lg border border-slate-600 text-slate-300 text-xs
                hover:bg-slate-700 disabled:opacity-40 transition-colors"
            >
              ← Anterior
            </button>
            <span className="text-slate-400 text-xs">
              Página {page} de {totalPages}
            </span>
            <button
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page === totalPages}
              className="px-3 py-1.5 rounded-lg border border-slate-600 text-slate-300 text-xs
                hover:bg-slate-700 disabled:opacity-40 transition-colors"
            >
              Siguiente →
            </button>
          </div>

          {/* Botones de acción */}
          <div className="flex items-center gap-3">
            <span className="text-slate-400 text-xs">{selectedCount} seleccionados</span>
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-600 text-slate-300 text-sm
                hover:bg-slate-700 transition-colors"
            >
              Cancelar
            </button>
            <button
              onClick={handleConfirm}
              disabled={selectedCount === 0 || isImporting}
              className="px-5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white
                text-sm font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isImporting ? 'Importando...' : `Importar ${selectedCount} producto${selectedCount !== 1 ? 's' : ''}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

ImportPreviewModal.propTypes = {
  rows: PropTypes.array.isRequired,
  onConfirm: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired
}
