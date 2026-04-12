import { useState, useMemo } from 'react'
import PropTypes from 'prop-types'

/**
 * Número de resultados por página en el catálogo web.
 */
const PAGE_SIZE = 10

/**
 * Modal de búsqueda en el catálogo de Open Food Facts.
 * Permite buscar productos, seleccionar múltiples y asignar
 * precio y categoría INDIVIDUAL a cada uno antes de importar.
 */
export default function WebCatalogModal({ categories, onImport, onClose }) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState([])
  const [isSearching, setIsSearching] = useState(false)
  const [searchError, setSearchError] = useState(null)
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState(new Set())

  // Estado del sub-modal de configuración por lote.
  // showAssign: controla la visibilidad del sub-modal.
  // importConfig: mapa indexado por posición global → { price_usd, category_id }
  const [showAssign, setShowAssign] = useState(false)
  const [importConfig, setImportConfig] = useState({})
  const [isImporting, setIsImporting] = useState(false)

  const totalPages = Math.ceil(results.length / PAGE_SIZE)
  const pageResults = results.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

  // Lista de productos seleccionados con su índice global para el sub-modal
  const selectedProducts = useMemo(
    () => [...selected].map((idx) => ({ idx, product: results[idx] })).filter((x) => x.product),
    [selected, results]
  )

  /**
   * Verifica que todos los productos en el sub-modal tengan precio válido y categoría.
   * Se usa para habilitar/deshabilitar el botón de confirmación.
   */
  const allConfigured = useMemo(() => {
    if (selectedProducts.length === 0) return false
    return selectedProducts.every(({ idx }) => {
      const cfg = importConfig[idx]
      if (!cfg) return false
      const price = parseFloat(cfg.price_usd)
      return !isNaN(price) && price >= 0 && cfg.category_id
    })
  }, [selectedProducts, importConfig])

  /**
   * Consulta Open Food Facts via IPC (Main Process) para evitar el bloqueo del CSP.
   */
  async function handleSearch(e) {
    e.preventDefault()
    if (!query.trim()) return

    setIsSearching(true)
    setSearchError(null)
    setResults([])
    setSelected(new Set())
    setPage(1)

    const res = await window.api.searchOpenFoodFacts({ query: query.trim() })
    setIsSearching(false)

    if (res.success) {
      setResults(res.data)
      if (res.data.length === 0) setSearchError('Sin resultados para esa búsqueda.')
    } else {
      setSearchError(res.error)
    }
  }

  function toggleSelect(index) {
    const next = new Set(selected)
    if (next.has(index)) next.delete(index)
    else next.add(index)
    setSelected(next)
  }

  /**
   * Abre el sub-modal e inicializa el mapa de configuración con valores vacíos
   * para cada producto seleccionado.
   */
  function handleOpenAssign() {
    if (selected.size === 0) return

    // Inicializa la configuración solo para los productos recién seleccionados
    const initial = {}
    for (const idx of selected) {
      initial[idx] = importConfig[idx] ?? { price_usd: '', category_id: '' }
    }
    setImportConfig(initial)
    setShowAssign(true)
  }

  /**
   * Actualiza el campo de configuración de un producto específico en el mapa.
   * @param {number} idx - Índice global del producto en results[]
   * @param {string} field - 'price_usd' o 'category_id'
   * @param {string} value - Nuevo valor
   */
  function handleConfigChange(idx, field, value) {
    setImportConfig((prev) => ({
      ...prev,
      [idx]: { ...prev[idx], [field]: value }
    }))
  }

  /**
   * Construye el array final combinando cada producto con su configuración
   * individual y lo envía al handler de importación.
   */
  async function handleConfirmImport() {
    if (!allConfigured) return

    setIsImporting(true)

    const rows = selectedProducts.map(({ idx, product }) => {
      const cfg = importConfig[idx]
      return {
        barcode: product.barcode ?? null,
        name: product.name,
        price_usd: parseFloat(cfg.price_usd),
        category_id: cfg.category_id || null,
        stock: 0,
        min_stock: 5,
        unit_type: 'unit'
      }
    })

    await onImport(rows)
    setIsImporting(false)
    setShowAssign(false)
    setSelected(new Set())
    setImportConfig({})
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col">
        {/* Cabecera */}
        <div className="px-6 py-4 border-b border-slate-700 flex items-center justify-between flex-shrink-0">
          <div>
            <h2 className="text-lg font-bold text-white">Catálogo Web</h2>
            <p className="text-slate-400 text-xs mt-0.5">
              Busca en Open Food Facts y agrega al inventario
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white text-xl leading-none"
          >
            ✕
          </button>
        </div>

        {/* Buscador */}
        <form
          onSubmit={handleSearch}
          className="px-6 py-4 border-b border-slate-700 flex gap-3 flex-shrink-0"
        >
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
                          onError={(e) => {
                            e.target.style.display = 'none'
                          }}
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
              Importar{' '}
              {selected.size > 0
                ? `${selected.size} seleccionado${selected.size > 1 ? 's' : ''}`
                : ''}
            </button>
          </div>
        )}
      </div>

      {/* ─── Sub-modal: configuración individual por producto ─────────────────
          Reemplaza el formulario simple anterior.
          Cada producto seleccionado tiene su propio precio y categoría.
          max-height con scroll para soportar hasta 10+ productos sin desbordarse.
      ──────────────────────────────────────────────────────────────────────── */}
      {showAssign && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl w-full max-w-2xl flex flex-col max-h-[85vh]">
            {/* Cabecera del sub-modal */}
            <div className="px-6 py-4 border-b border-slate-700 flex items-center justify-between flex-shrink-0">
              <div>
                <h3 className="text-white font-semibold">Asignar Precio y Categoría</h3>
                <p className="text-slate-400 text-xs mt-0.5">
                  Configura cada producto individualmente antes de importar
                </p>
              </div>
              <button
                onClick={() => setShowAssign(false)}
                className="text-slate-400 hover:text-white text-xl leading-none"
              >
                ✕
              </button>
            </div>

            {/* Tabla iterativa — scroll interno para muchos productos */}
            <div className="flex-1 overflow-y-auto">
              {/* Header de la tabla */}
              <div
                className="grid grid-cols-[1fr_120px_160px] gap-3 px-6 py-2 border-b border-slate-800
                text-xs font-medium text-slate-500 uppercase tracking-wider sticky top-0 bg-slate-900"
              >
                <span>Producto</span>
                <span>Precio USD *</span>
                <span>Categoría *</span>
              </div>

              {/* Filas: una por producto seleccionado */}
              <div className="divide-y divide-slate-800">
                {selectedProducts.map(({ idx, product }) => {
                  const cfg = importConfig[idx] ?? { price_usd: '', category_id: '' }
                  const priceNum = parseFloat(cfg.price_usd)
                  const priceInvalid = cfg.price_usd !== '' && (isNaN(priceNum) || priceNum < 0)
                  const missingCategory = !cfg.category_id

                  return (
                    <div
                      key={idx}
                      className="grid grid-cols-[1fr_120px_160px] gap-3 px-6 py-3 items-center"
                    >
                      {/* Nombre y barcode del producto */}
                      <div className="min-w-0">
                        <p className="text-white text-sm font-medium truncate">{product.name}</p>
                        {product.barcode && (
                          <p className="text-slate-500 text-xs font-mono truncate">
                            {product.barcode}
                          </p>
                        )}
                        {product.brand && (
                          <p className="text-slate-500 text-xs truncate">{product.brand}</p>
                        )}
                      </div>

                      {/* Input de precio individual */}
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={cfg.price_usd}
                        onChange={(e) => handleConfigChange(idx, 'price_usd', e.target.value)}
                        placeholder="0.00"
                        className={`bg-slate-800 border rounded-lg px-3 py-2 text-white text-sm
                          placeholder-slate-500 focus:outline-none focus:ring-2 transition-colors w-full
                          ${
                            priceInvalid
                              ? 'border-red-500 focus:ring-red-500'
                              : 'border-slate-600 focus:ring-indigo-500'
                          }`}
                      />

                      {/* Select de categoría individual */}
                      <select
                        value={cfg.category_id}
                        onChange={(e) => handleConfigChange(idx, 'category_id', e.target.value)}
                        className={`bg-slate-800 border rounded-lg px-3 py-2 text-white text-sm
                          focus:outline-none focus:ring-2 transition-colors w-full
                          ${
                            missingCategory && cfg.price_usd
                              ? 'border-amber-600 focus:ring-amber-500'
                              : 'border-slate-600 focus:ring-indigo-500'
                          }`}
                      >
                        <option value="">— Selecciona</option>
                        {categories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {'  '.repeat(c.depth)}
                            {c.depth > 0 ? 'L ' : ''}
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Footer con validación y botones */}
            <div className="px-6 py-4 border-t border-slate-700 flex items-center justify-between flex-shrink-0 gap-4">
              {/* Indicador de progreso de configuración */}
              <p className="text-xs text-slate-400">
                {
                  selectedProducts.filter(({ idx }) => {
                    const cfg = importConfig[idx]
                    if (!cfg) return false
                    const p = parseFloat(cfg.price_usd)
                    return !isNaN(p) && p >= 0 && cfg.category_id
                  }).length
                }
                {' / '}
                {selectedProducts.length} configurados
              </p>

              <div className="flex gap-3">
                <button
                  onClick={() => setShowAssign(false)}
                  className="px-4 py-2 rounded-lg border border-slate-600 text-slate-300
                    text-sm hover:bg-slate-700 transition-colors"
                >
                  Cancelar
                </button>
                <button
                  onClick={handleConfirmImport}
                  disabled={!allConfigured || isImporting}
                  className="px-5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white
                    text-sm font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isImporting
                    ? 'Importando...'
                    : `Guardar ${selectedProducts.length} producto${selectedProducts.length !== 1 ? 's' : ''}`}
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
