import { useState, useRef, useCallback, useEffect } from 'react'
import { useHotkeys } from 'react-hotkeys-hook'
import { useAppStore } from '../../store/appStore'
import { useCartStore } from '../../store/cartStore'
import { formatUSD, formatVES } from '../../utils/currency'
import ImageZoom from '../ImageZoom'
import QuantityModal from './QuantityModal'

/**
 * InventoryLookupModal — Modal de consulta de inventario.
 * Se abre con F9 desde la terminal POS y se cierra con ESC.
 * Permite buscar productos, ver stock, ubicaciones y casos de uso.
 * Al presionar Enter en un producto, lo agrega al carrito.
 *
 * Props:
 *   onClose - Callback al cerrar el modal (restaura el foco al input principal)
 *   searchRef - Referencia al input principal de búsqueda en SalesTerminal
 */
export default function InventoryLookupModal({ onClose, searchRef }) {
  // Tasa de cambio activa para calcular el precio en Bs
  const currentRate = useAppStore((s) => s.currentRate)
  const addToCart = useCartStore((s) => s.addToCart)
  const [pendingProduct, setPendingProduct] = useState(null) // { product, scaleConnected? }

  // Estado del buscador interno del modal
  const [query, setQuery] = useState('')
  const [results, setResults] = useState([])
  const [selectedIndex, setSelectedIndex] = useState(-1)
  const [isSearching, setIsSearching] = useState(false)
  const [searchError, setSearchError] = useState(null)
  // Estado para zoom de imagen
  const [zoomedImage, setZoomedImage] = useState(null)

  const inputRef = useRef(null)
  const resultsRef = useRef(null)
  const debounceRef = useRef(null)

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
      handleClose()
    },
    { enableOnFormTags: true }
  )

  // Navegación con flechas
  useHotkeys(
    'up',
    (e) => {
      e.preventDefault()
      e.stopPropagation()
      navigateSelection(-1)
    },
    { enableOnFormTags: true }
  )

  useHotkeys(
    'down',
    (e) => {
      e.preventDefault()
      e.stopPropagation()
      navigateSelection(1)
    },
    { enableOnFormTags: true }
  )

  // Enter: agrega el producto seleccionado al carrito
  useHotkeys(
    'enter',
    (e) => {
      e.preventDefault()
      e.stopPropagation()
      handleSelectProduct()
    },
    { enableOnFormTags: true }
  )

  // Busca productos usando el handler IPC existente de la terminal
  const searchProducts = useCallback(async (term) => {
    if (!term.trim()) {
      setResults([])
      setSelectedIndex(-1)
      return
    }
    setIsSearching(true)
    setSearchError(null)
    const res = await window.api.searchProducts({ query: term })
    setIsSearching(false)
    if (res.success) {
      setResults(res.data)
      // Seleccionar el primer resultado por defecto
      setSelectedIndex(res.data.length > 0 ? 0 : -1)
    } else {
      setSearchError(res.error)
      setResults([])
      setSelectedIndex(-1)
    }
  }, [])

  function handleQueryChange(e) {
    const val = e.target.value
    setQuery(val)
    // Debounce de 200ms para no saturar el IPC con cada tecla
    clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => searchProducts(val), 200)
  }

  // Enter en el input del modal: fuerza la búsqueda inmediata
  function handleKeyDown(e) {
    if (e.key === 'Enter') {
      e.preventDefault()
      e.stopPropagation()
      // Fuerza la búsqueda inmediata sin esperar el debounce
      clearTimeout(debounceRef.current)
      searchProducts(query)
    }
  }

  // Navegación entre resultados
  function navigateSelection(direction) {
    if (results.length === 0) return
    
    setSelectedIndex((prev) => {
      let newIndex = prev + direction
      // Wrapping behavior
      if (newIndex < 0) {
        newIndex = results.length - 1
      } else if (newIndex >= results.length) {
        newIndex = 0
      }
      return newIndex
    })
  }

  // Seleccionar producto y agregar al carrito
  function handleSelectProduct() {
    if (selectedIndex < 0 || selectedIndex >= results.length) return
    
    const product = results[selectedIndex]
    
    if (product.unit_type === 'unit') {
      addToCart(product, 1)
      handleClose()
      return
    }
    
    // kg o lt — abre QuantityModal
    if (product.unit_type === 'kg') {
      window.api.getScaleStatus().then((res) => {
        setPendingProduct({ product, scaleConnected: res.success && res.data.connected })
      }).catch(() => {
        setPendingProduct({ product, scaleConnected: false })
      })
    } else {
      setPendingProduct({ product, scaleConnected: false })
    }
  }

  // Cerrar el modal y restaurar foco
  function handleClose() {
    clearTimeout(debounceRef.current)
    // Restaurar foco al input principal de la terminal
    if (searchRef?.current) {
      searchRef.current.focus()
    }
    onClose()
  }

  // Scroll al producto seleccionado
  useEffect(() => {
    if (selectedIndex >= 0 && resultsRef.current) {
      const selectedElement = resultsRef.current.children[selectedIndex]
      if (selectedElement) {
        selectedElement.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
      }
    }
  }, [selectedIndex])

  // Renderiza el badge de stock con código de colores
  function renderStockBadge(product) {
    if (product.is_combo) {
      return (
        <span className="text-xs px-2 py-1 rounded-full bg-blue-900/50 text-blue-300 border border-blue-700">
          Dinámico
        </span>
      )
    }
    if (product.stock === 0) {
      return (
        <span className="text-xs px-2 py-1 rounded-full bg-red-900/50 text-red-300 border border-red-700">
          Agotado
        </span>
      )
    }
    return (
      <span className="text-slate-300 font-mono text-sm">
        {product.unit_type !== 'unit' ? `${product.stock} ${product.unit_type}` : `${product.stock} uds`}
      </span>
    )
  }

  // Componente interno para mostrar imagen con fallback (usa getProductImage IPC para Electron)
  function ProductImage({ product, onZoom }) {
    const [imageDataUrl, setImageDataUrl] = useState(null)
    const [imageLoading, setImageLoading] = useState(true)
    const [imageError, setImageError] = useState(false)

    useEffect(() => {
      let mounted = true

      const fetchImage = async () => {
        if (!product.image_path || !product.image_path.trim()) {
          setImageLoading(false)
          return
        }

        try {
          if (window.api?.getProductImage) {
            const res = await window.api.getProductImage({ imagePath: product.image_path })
            if (mounted && res.success && res.data && res.data.dataUrl) {
              setImageDataUrl(res.data.dataUrl)
            }
          }
        } catch (err) {
          console.error('[InventoryLookupModal] Error getting image:', err)
        } finally {
          if (mounted) setImageLoading(false)
        }
      }

      fetchImage()
      return () => { mounted = false }
    }, [product.image_path])

    const showFallback = !imageDataUrl || imageError

    const handleClick = () => {
      if (imageDataUrl && onZoom) {
        onZoom(imageDataUrl, product.name)
      }
    }

    if (showFallback) {
      return (
        <div className="w-16 h-16 rounded-lg bg-slate-700 flex items-center justify-center text-3xl cursor-default">
          📦
        </div>
      )
    }

    return (
      <img
        src={imageDataUrl}
        alt={product.name}
        className="w-16 h-16 rounded-lg object-cover bg-slate-700 cursor-pointer hover:ring-2 hover:ring-indigo-500 transition-all"
        onLoad={() => setImageLoading(false)}
        onError={() => {
          setImageError(true)
          setImageLoading(false)
        }}
        onClick={handleClick}
        title="Click para ampliar"
      />
    )
  }

  // Renderiza el precio con oferta si aplica
  function renderPrice(product) {
    const hasOffer = product.original_price && product.original_price > product.price_usd
    const displayPrice = hasOffer ? product.final_price : product.price_usd
    
    // Precio en VES
    const priceVes = currentRate.rate > 0
      ? Math.round(displayPrice * currentRate.rate * 100) / 100
      : null

    return (
      <div className="text-right">
        <p className="text-white font-mono font-bold text-lg">
          {formatUSD(displayPrice)}
        </p>
        {hasOffer && (
          <p className="text-slate-500 font-mono text-xs line-through">
            {formatUSD(product.original_price)}
          </p>
        )}
        {priceVes !== null && (
          <p className="text-slate-400 font-mono text-xs">
            {formatVES(priceVes)}
          </p>
        )}
      </div>
    )
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/90 p-4"
      // Clic en el fondo oscuro cierra el modal
      onClick={(e) => { if (e.target === e.currentTarget) handleClose() }}
    >
      <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-2xl shadow-2xl flex flex-col max-h-[85vh]">

        {/* ── Header ── */}
        <div className="px-6 py-4 border-b border-slate-700 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="text-2xl">🔍</span>
            <div>
              <p className="text-white font-semibold">Consulta de Inventario</p>
              <p className="text-slate-400 text-xs mt-0.5">
                Busca por nombre, código, ubicación o caso de uso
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
              onClick={handleClose}
              className="text-slate-500 hover:text-white text-lg leading-none transition-colors"
              aria-label="Cerrar consulta de inventario"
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
              placeholder="Buscar producto por nombre, código, ubicación o caso de uso..."
              autoFocus
              className="w-full bg-slate-800 border border-slate-600 rounded-xl px-4 py-3
                text-white text-base placeholder-slate-500 focus:outline-none focus:ring-2
                focus:ring-indigo-500 transition-colors font-mono"
            />
            {isSearching && (
              <div className="absolute right-4 top-1/2 -translate-y-1/2">
                <span className="w-4 h-4 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin block" />
              </div>
            )}
          </div>
          {searchError && (
            <p className="text-red-400 text-xs mt-2">{searchError}</p>
          )}
        </div>

        {/* ── Área de resultados ── */}
        <div 
          ref={resultsRef}
          className="px-6 pb-6 flex flex-col gap-2 overflow-y-auto"
          style={{ maxHeight: '55vh' }}
        >
          {!query && results.length === 0 && (
            <div className="flex flex-col items-center justify-center py-10 gap-2 text-slate-600">
              <span className="text-4xl">🔍</span>
              <p className="text-sm">Escribe para buscar productos</p>
              <p className="text-xs text-slate-700">Usa ↑↓ para navegar, ENTER para agregar al carrito</p>
            </div>
          )}

          {query && results.length === 0 && !isSearching && (
            <div className="flex flex-col items-center justify-center py-8 gap-2 text-slate-500">
              <span className="text-3xl">😕</span>
              <p className="text-sm">Sin resultados para "{query}"</p>
            </div>
          )}

          {results.map((product, index) => (
            <div
              key={product.id}
              className={`bg-slate-800 border rounded-xl px-5 py-4 flex items-center gap-4 transition-colors ${
                index === selectedIndex
                  ? 'bg-slate-700 border-indigo-500'
                  : 'border-slate-700 hover:border-slate-600'
              }`}
            >
              {/* Imagen del producto */}
              <div className="flex-shrink-0">
                <ProductImage product={product} onZoom={(img, name) => setZoomedImage({ img, name })} />
              </div>

              {/* Información del producto */}
              <div className="flex-1 min-w-0">
                <p className="text-white font-semibold text-base truncate">
                  {product.name}
                </p>
                <div className="flex items-center gap-2 mt-1 flex-wrap">
                  {product.barcode && (
                    <span className="text-slate-500 text-xs font-mono">{product.barcode}</span>
                  )}
                  {!!product.is_combo ? (
                    <span className="text-xs px-1.5 py-0.5 rounded bg-blue-900/50 text-blue-300 border border-blue-700">
                      Combo
                    </span>
                  ) : product.unit_type !== 'unit' ? (
                    <span className="text-xs px-1.5 py-0.5 rounded bg-amber-900/50 text-amber-300 border border-amber-700">
                      ⚖️ {product.unit_type}
                    </span>
                  ) : (
                    <span className="text-xs px-1.5 py-0.5 rounded bg-slate-700/50 text-slate-400 border border-slate-600">
                      📦 unidad
                    </span>
                  )}
                  {product.category_name && (
                    <span className="text-slate-600 text-xs">{product.category_name}</span>
                  )}
                </div>
                
                {/* Ubicación y caso de uso */}
                <div className="mt-2 space-y-1">
                  {product.warehouse_location && (
                    <p className="text-slate-400 text-xs">
                      📍 {product.warehouse_location}
                    </p>
                  )}
                  {product.use_case && (
                    <p className="text-slate-500 text-xs truncate" title={product.use_case}>
                      💡 {product.use_case}
                    </p>
                  )}
                </div>
              </div>

              {/* Precio y stock */}
              <div className="flex flex-col items-end gap-2 flex-shrink-0">
                {renderPrice(product)}
                {renderStockBadge(product)}
              </div>
            </div>
          ))}
        </div>

        {/* ── Footer con atajos ── */}
        <div className="px-6 py-3 border-t border-slate-700/50 flex items-center justify-between">
          <p className="text-slate-600 text-xs">
            ENTER para agregar al carrito • ESC para cerrar
          </p>
          <div className="flex items-center gap-2">
            <kbd className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-500 text-xs font-mono">
              ↑↓
            </kbd>
            <kbd className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-500 text-xs font-mono">
              ENTER
            </kbd>
            <kbd className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-500 text-xs font-mono">
              ESC
            </kbd>
          </div>
        </div>
      </div>

      {/* ── Modal de cantidad (kg/lt) ── */}
      {pendingProduct && (
        <QuantityModal
          unitType={pendingProduct.product.unit_type}
          productName={pendingProduct.product.name}
          priceUsd={pendingProduct.product.price_usd}
          scaleConnected={pendingProduct.scaleConnected}
          onConfirm={(quantity) => {
            addToCart({ ...pendingProduct.product, quantity })
            setPendingProduct(null)
            handleClose()
          }}
          onCancel={() => {
            setPendingProduct(null)
          }}
        />
      )}

      {/* ── Modal de Zoom de Imagen ── */}
      <ImageZoom
        src={zoomedImage?.img}
        alt={zoomedImage?.name}
        isOpen={!!zoomedImage}
        onClose={() => setZoomedImage(null)}
        title={zoomedImage?.name}
      />
    </div>
  )
}