import { useState, useRef, useCallback, useEffect } from 'react'
import { useHotkeys } from 'react-hotkeys-hook'
import { useAppStore } from '../../store/appStore'
import { formatUSD, formatVES } from '../../utils/currency'

/**
 * PriceCheckModal — Modal de consulta rápida de precios.
 * Se abre con F12 desde la terminal POS y se cierra con ESC.
 * No modifica el carrito ni interrumpe la venta en curso.
 *
 * Props:
 *   onClose - Callback al cerrar el modal (restaura el foco al input principal)
 */
export default function PriceCheckModal({ onClose }) {
  // Tasa de cambio activa para calcular el precio en Bs
  const currentRate = useAppStore((s) => s.currentRate)

  // Estado del buscador interno del modal
  const [query, setQuery]       = useState('')
  const [results, setResults]   = useState([])
  const [isSearching, setIsSearching] = useState(false)
  const [searchError, setSearchError] = useState(null)

  const inputRef      = useRef(null)
  const debounceRef   = useRef(null)

  // Enfoca el input al montar el modal
  useEffect(() => {
    setTimeout(() => inputRef.current?.focus(), 30)
  }, [])

  // ESC: cierra el modal y devuelve el foco al input principal de la terminal
  useHotkeys(
    'escape',
    (e) => {
      e.preventDefault()
      e.stopPropagation()
      onClose()
    },
    { enableOnFormTags: true }
  )

  // Busca productos usando el handler IPC existente de la terminal
  const searchProducts = useCallback(async (term) => {
    if (!term.trim()) {
      setResults([])
      return
    }
    setIsSearching(true)
    setSearchError(null)
    const res = await window.api.searchProducts({ query: term })
    setIsSearching(false)
    if (res.success) {
      setResults(res.data)
    } else {
      setSearchError(res.error)
    }
  }, [])

  function handleQueryChange(e) {
    const val = e.target.value
    setQuery(val)
    // Debounce de 200ms para no saturar el IPC con cada tecla
    clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => searchProducts(val), 200)
  }

  // Enter en el input del modal: NO agrega al carrito, solo busca
  function handleKeyDown(e) {
    if (e.key === 'Enter') {
      e.preventDefault()
      e.stopPropagation()
      // Fuerza la búsqueda inmediata sin esperar el debounce
      clearTimeout(debounceRef.current)
      searchProducts(query)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      // Clic en el fondo oscuro cierra el modal
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-xl shadow-2xl flex flex-col">

        {/* ── Header ── */}
        <div className="px-6 py-4 border-b border-slate-700 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="text-2xl">🏷️</span>
            <div>
              <p className="text-white font-semibold">Consulta de Precios</p>
              <p className="text-slate-400 text-xs mt-0.5">
                Escanea el código o escribe el nombre del producto
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {/* Indicador de tasa activa */}
            {currentRate.rate > 0 && (
              <span className="text-slate-500 text-xs font-mono">
                Tasa: {parseFloat(currentRate.rate).toFixed(2)} Bs/$
              </span>
            )}
            <button
              onClick={onClose}
              className="text-slate-500 hover:text-white text-lg leading-none transition-colors"
              aria-label="Cerrar consulta de precios"
            >
              ✕
            </button>
          </div>
        </div>

        {/* ── Input de búsqueda ── */}
        <div className="px-6 pt-5 pb-3">
          <div className="relative">
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={handleQueryChange}
              onKeyDown={handleKeyDown}
              placeholder="Barcode o nombre del producto..."
              autoFocus
              className="w-full bg-slate-800 border border-slate-600 rounded-xl px-4 py-3
                text-white text-base placeholder-slate-500 focus:outline-none focus:ring-2
                focus:ring-violet-500 transition-colors font-mono"
            />
            {isSearching && (
              <div className="absolute right-4 top-1/2 -translate-y-1/2">
                <span className="w-4 h-4 border-2 border-violet-500 border-t-transparent rounded-full animate-spin block" />
              </div>
            )}
          </div>
          {searchError && (
            <p className="text-red-400 text-xs mt-2">{searchError}</p>
          )}
        </div>

        {/* ── Área de resultados ── */}
        <div className="px-6 pb-6 flex flex-col gap-2 overflow-y-auto max-h-[55vh]">
          {!query && results.length === 0 && (
            <div className="flex flex-col items-center justify-center py-10 gap-2 text-slate-600">
              <span className="text-4xl">🔍</span>
              <p className="text-sm">Escribe o escanea para consultar el precio</p>
              <p className="text-xs text-slate-700">ESC para cerrar y volver a la venta</p>
            </div>
          )}

          {query && results.length === 0 && !isSearching && (
            <div className="flex flex-col items-center justify-center py-8 gap-2 text-slate-500">
              <span className="text-3xl">😕</span>
              <p className="text-sm">Sin resultados para "{query}"</p>
            </div>
          )}

          {results.map((product) => {
            // Calcula el precio en Bs usando la tasa activa
            const priceVes = currentRate.rate > 0
              ? Math.round(product.price_usd * currentRate.rate * 100) / 100
              : null

            // Determina el color del stock según disponibilidad
            const stockColor = product.stock === 0
              ? 'text-red-400'
              : product.stock <= (product.min_stock ?? 5)
                ? 'text-amber-400'
                : 'text-emerald-400'

            return (
              <div
                key={product.id}
                className="bg-slate-800/60 border border-slate-700 rounded-xl px-5 py-4
                  flex items-center justify-between gap-4"
              >
                {/* Información del producto */}
                <div className="flex-1 min-w-0">
                  <p className="text-white font-semibold text-base truncate">
                    {product.name}
                  </p>
                  <div className="flex items-center gap-2 mt-1">
                    {product.barcode && (
                      <span className="text-slate-500 text-xs font-mono">{product.barcode}</span>
                    )}
                    {product.is_combo && (
                      <span className="text-xs px-1.5 py-0.5 rounded bg-indigo-900/50 text-indigo-300 border border-indigo-700">
                        Combo
                      </span>
                    )}
                    {product.unit_type !== 'unit' && (
                      <span className="text-xs px-1.5 py-0.5 rounded bg-amber-900/50 text-amber-300 border border-amber-700">
                        ⚖️ {product.unit_type}
                      </span>
                    )}
                    {product.category_name && (
                      <span className="text-slate-600 text-xs">{product.category_name}</span>
                    )}
                  </div>
                </div>

                {/* Precios y stock — fuente grande para visibilidad rápida */}
                <div className="text-right flex-shrink-0">
                  {/* Precio en USD — fuente grande */}
                  <p className="text-white font-mono font-bold text-2xl">
                    {formatUSD(product.price_usd)}
                  </p>
                  {/* Precio en Bs */}
                  {priceVes !== null && (
                    <p className="text-slate-300 font-mono text-sm">
                      {formatVES(priceVes)}
                    </p>
                  )}
                  {/* Stock disponible */}
                  <p className={`font-mono text-xs mt-1 ${stockColor}`}>
                    {product.is_combo
                      ? 'Stock dinámico'
                      : product.unit_type !== 'unit'
                        ? `${product.stock} ${product.unit_type} disp.`
                        : `${product.stock} uds disp.`}
                  </p>
                </div>
              </div>
            )
          })}
        </div>

        {/* ── Footer con atajo ── */}
        <div className="px-6 py-3 border-t border-slate-700/50 flex items-center justify-between">
          <p className="text-slate-600 text-xs">
            Solo consulta — no modifica el carrito
          </p>
          <kbd className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-500 text-xs font-mono">
            ESC para cerrar
          </kbd>
        </div>
      </div>
    </div>
  )
}