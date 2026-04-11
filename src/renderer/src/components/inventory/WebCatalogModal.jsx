import { useState } from 'react'
import PropTypes from 'prop-types'

/**
 * Número de resultados por página en el catálogo web.
 */
const PAGE_SIZE = 10

/**
 * Modal de búsqueda en el catálogo de Open Food Facts.
 * Permite buscar productos por nombre o barcode, seleccionarlos
 * y asignarles precio y categoría local antes de importarlos.
 */
export default function WebCatalogModal({ categories, onImport, onClose }) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState([])
  const [isSearching, setIsSearching] = useState(false)
  const [searchError, setSearchError] = useState(null)
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState(new Set())

  // Sub-modal para asignar precio y categoría antes de importar
  const [assignModal, setAssignModal] = useState(null) // { product }
  const [assignForm, setAssignForm] = useState({ price_usd: '', category_id: '' })
  const [isImporting, setIsImporting] = useState(false)

  const totalPages = Math.ceil(results.length / PAGE_SIZE)
  const pageResults = results.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

  /**
   * Consulta la API de Open Food Facts con el término de búsqueda.
   * Usa fetch nativo del renderer (no IPC) ya que es una API pública.
   */
  async function handleSearch(e) {
    e.preventDefault()
    if (!query.trim()) return

    setIsSearching(true)
    setSearchError(null)
    setResults([])
    setSelected(new Set())
    setPage(1)

    try {
      const url = `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(query.trim())}&search_simple=1&action=process&json=1&page_size=50`
      const res = await fetch(url)

      if (!res.ok) throw new Error(`Error HTTP ${res.status}`)

      const data = await res.json()
      const products = (data.products ?? []).map((p) => ({
        barcode: p.code ?? null,
        name: p.product_name || p.product_name_es || 'Sin nombre',
        brand: p.brands ?? null,
        image: p.image_small_url ?? p.image_url ?? null,
        category: p.categories_tags?.[0]?.replace('en:', '') ?? null
      })).filter((p) => p.name && p.name !== 'Sin nombre')

      setResults(products)
      if (products.length === 0) setSearchError('Sin resultados para esa búsqueda.')
    } catch (err) {
      setSearchError(`No se pudo conectar con Open Food Facts: ${err.message}`)
    } finally {
      setIsSearching(false)
    }
  }

  function toggleSelect(index) {
    const next = new Set(selected)
    if (next.has(index)) next.delete(index)
    else next.add(index)
    setSelected(next)
  }

  // Abre el sub-modal para asignar precio y categoría al primer seleccionado
  function handleOpenAssign() {
    const firstIndex = [...selected][0]
    if (firstIndex === undefined) return
    setAssignModal({ product: results[firstIndex], indices: [...selected] })
    setAssignForm({ price_usd: '', category_id: '' })
  }

  async function handleConfirmImport() {
    if (!assignModal) return
    const price = parseFloat(assignForm.price_usd)
    if (isNaN(price) || price < 0) return

    setIsImporting(true)

    const rows = assignModal.indices.map((i) => ({
      barcode: results[i].barcode,
      name: results[i].name,
      price_usd: price,
      category_id: assignForm.category_id || null,
      stock: 0,
      min_stock: 5,
      unit_type: 'unit'
    }))

    await onImport(rows)
    setIsImporting(false)
    setAssignModal(null)
    setSelected(new Set())
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col">
        {/* Cabecera */}
        <div className="px-6 py-4 border-b border-slate-700 flex items-center justify-between flex-shrink-0">
          <div>
            <h2 className="text-lg font-bold text-white">Catálogo Web</h2>
            <p className="text-slate-400 text-xs mt-0.5">Busca en Open Food Facts y agrega al inventario</p>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white text-xl leading-none">✕</button>
        </div>

        {/* Buscador */}
        <form onSubmit={handleSearch} className="px-6 py-4 border-b border-slate-700 flex gap-3 flex-shrink-0">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por nombre o código de barras..."
            autoFocus
            className="flex-1 bg-slate-800 border border-slate-600 rounded-lg px-4 py-2.5
              text-white text-sm placeholder-slate-500 focus:outline-none focus:ring-2
              focus:ring-indigo-500 transition-colors"
          />
          <button
            type="submit"
            disabled={isSearching || !query.trim()}
            className="px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white
              text-sm font-semibold transition-colors disabled:opacity-50"
          >
            {isSearching ? 'Buscando...' : 'Buscar'}
          </button>
        </form>

        {/* Resultados */}
        <div className="flex-1 overflow-y-auto">
          {searchError && (
            <div className="p-6 text-center">
              <p className="text-slate-400 text-sm">{searchError}</p>
            </div>
          )}

          {isSearching && (
            <div className="flex items-center justify-center py-12">
              <div className="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
            </div>
          )}

          {!isSearching && results.length > 0 && (
            <div className="divide-y divide-slate-800">
              {pageResults.map((product, localIndex) => {
                const globalIndex = (page - 1) * PAGE_SIZE + localIndex
                const isSelected = selected.has(globalIndex)

                return (
                  <div
                    key={globalIndex}
                    onClick={() => toggleSelect(globalIndex)}
                    className={`flex items-center gap-4 px-6 py-3 cursor-pointer transition-colors
                      ${isSelected ? 'bg-indigo-900/20' : 'hover:bg-slate-800/40'}`}
                  >
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelect(globalIndex)}
                      onClick={(e) => e.stopPropagation()}
                      className="accent-indigo-500 w-4 h-4 flex-shrink-0"
                    />

                    {/* Foto del producto */}
                    <div className="w-12 h-12 rounded-lg bg-slate-800 flex-shrink-0 overflow-hidden">
                      {product.image ? (
                        <img
                          src={product.image}
                          alt={product.name}
                          className="w-full h-full object-cover"
                          onError={(e) => { e.target.style.display = 'none' }}
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-slate-600 text-xl">
                          📦
                        </div>
                      )}
                    </div>

                    {/* Info del producto */}
                    <div className="flex-1 min-w-0">
                      <p className="text-white text-sm font-medium truncate">{product.name}</p>
                      {product.brand && (
                        <p className="text-slate-400 text-xs truncate">{product.brand}</p>
                      )}
                      {product.barcode && (
                        <p className="text-slate-600 text-xs font-mono">{product.barcode}</p>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* Paginación y acciones */}
        {results.length > 0 && (
          <div className="px-6 py-4 border-t border-slate-700 flex items-center justify-between flex-shrink-0 gap-4">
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
                {page} / {totalPages} · {results.length} resultados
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

            <button
              onClick={handleOpenAssign}
              disabled={selected.size === 0}
              className="px-5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white
                text-sm font-semibold transition-colors disabled:opacity-50"
            >
              Importar {selected.size > 0 ? `${selected.size} seleccionado${selected.size > 1 ? 's' : ''}` : ''}
            </button>
          </div>
        )}
      </div>

      {/* Sub-modal: asignar precio y categoría */}
      {assignModal && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/50">
          <div className="bg-slate-900 border border-slate-700 rounded-xl shadow-2xl w-full max-w-sm p-6">
            <h3 className="text-white font-semibold mb-1">Asignar Precio y Categoría</h3>
            <p className="text-slate-400 text-xs mb-4">
              Para {assignModal.indices.length} producto{assignModal.indices.length > 1 ? 's' : ''} seleccionado{assignModal.indices.length > 1 ? 's' : ''}
            </p>

            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Precio USD *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  autoFocus
                  value={assignForm.price_usd}
                  onChange={(e) => setAssignForm((f) => ({ ...f, price_usd: e.target.value }))}
                  placeholder="0.00"
                  className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white
                    text-sm placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Categoría Local
                </label>
                <select
                  value={assignForm.category_id}
                  onChange={(e) => setAssignForm((f) => ({ ...f, category_id: e.target.value }))}
                  className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white
                    text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="">— Crear categoría automáticamente</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {'  '.repeat(c.depth)}{c.depth > 0 ? 'L ' : ''}{c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex gap-3 pt-1">
                <button
                  onClick={() => setAssignModal(null)}
                  className="flex-1 py-2 rounded-lg border border-slate-600 text-slate-300
                    text-sm hover:bg-slate-700 transition-colors"
                >
                  Cancelar
                </button>
                <button
                  onClick={handleConfirmImport}
                  disabled={!assignForm.price_usd || isImporting}
                  className="flex-1 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white
                    text-sm font-semibold transition-colors disabled:opacity-50"
                >
                  {isImporting ? 'Guardando...' : 'Confirmar'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

WebCatalogModal.propTypes = {
  categories: PropTypes.array.isRequired,
  onImport: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired
}
