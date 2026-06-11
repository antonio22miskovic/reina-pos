import { useState, useRef, useCallback, useEffect, useMemo } from 'react'
import { useHotkeys } from 'react-hotkeys-hook'
import { useAppStore } from '../../store/appStore'
import { useCartStore } from '../../store/cartStore'
import { formatUSD, formatVES } from '../../utils/currency'
import PaymentModal from './PaymentModal'
import CustomerHeader from './CustomerHeader'
import QuantityModal from './QuantityModal'
import SupervisorAuthModal from './SupervisorAuthModal'
import PriceCheckModal from './PriceCheckModal'
import HeldSalesModal from './HeldSalesModal'
import ProductHelperCard from './ProductHelperCard' // Task 28
import InventoryLookupModal from './InventoryLookupModal' // Task 29
import CustomerCreditSearchModal from './CustomerCreditSearchModal'
import CreditPaymentModal from '../admin/CreditPaymentModal'

/**
 * Terminal de ventas del POS.
 * Diseñado para uso keyboard-first: el cajero no necesita el mouse.
 *
 * Atajos de teclado:
 *   F1  → Enfocar el buscador de productos
 *   F7  → Abrir modal de pago (Tarea 6B)
 *   ESC → Limpiar buscador o carrito
 */
export default function SalesTerminal() {
  const currentRate = useAppStore((s) => s.currentRate)
  const activeShift = useAppStore((s) => s.activeShift)
  const currentUser = useAppStore((s) => s.currentUser)
  const activeCustomer = useAppStore((s) => s.activeCustomer)
  const setActiveCustomer = useAppStore((s) => s.setActiveCustomer)
  const { cart, addToCart, updateQuantity, removeFromCart, clearCart } = useCartStore()
  const subtotalUsd = useCartStore((s) => s.subtotalUsd())
  const subtotalVesFn = useCartStore((s) => s.subtotalVes)

  const [query, setQuery] = useState('')
  const [results, setResults] = useState([])
  const [isSearching, setIsSearching] = useState(false)
  const [searchError, setSearchError] = useState(null)
  const [paymentModalOpen, setPaymentModalOpen] = useState(false)
  const [pendingProduct, setPendingProduct] = useState(null) // { product, scaleConnected? }
  const [voidPendingItem, setVoidPendingItem] = useState(null) // item del carrito a eliminar
  const [clearAllPending, setClearAllPending] = useState(false) // true = modal de vaciar todo
  const [isPriceCheckOpen, setIsPriceCheckOpen] = useState(false)
  // Estado del modal de ventas pausadas
  const [isHeldSalesOpen, setIsHeldSalesOpen] = useState(false)
  // Estado del modal de consulta de inventario (F9) - Task 29
  const [isInventoryLookupOpen, setIsInventoryLookupOpen] = useState(false)
  // Estado del modal de búsqueda de clientes para abonos
  const [isCreditSearchOpen, setIsCreditSearchOpen] = useState(false)
  const [creditCustomer, setCreditCustomer] = useState(null)
  // Contador de ventas pausadas para el badge del botón
  const [heldCount, setHeldCount] = useState(0)

  // Task 28: Estados para el ProductHelperCard (mostrado en panel izquierdo fijo)
  const [hoveredProduct, setHoveredProduct] = useState(null)

  // Función para limpiar el carrito Y el producto seleccionado
  function handleClearCart() {
    clearCart()
    setHoveredProduct(null)
  }

  // Task 28: Manejador para mostrar ProductHelperCard al pasar el mouse sobre un producto
  function handleProductMouseEnter(product) {
    setHoveredProduct(product)
  }

  // Task 28: Manejador para ocultar ProductHelperCard al salir del producto
  function handleProductMouseLeave() {
    setHoveredProduct(null)
  }

  // Limpiar hoveredProduct cuando el carrito se vacía
  useEffect(() => {
    if (cart.length === 0 && hoveredProduct) {
      setHoveredProduct(null)
    }
  }, [cart.length, hoveredProduct])

  const searchRef = useRef(null)
  const searchDebounceRef = useRef(null)
  const searchIdRef = useRef(0)

  const subtotalVes = useMemo(() => subtotalVesFn(currentRate.rate), [subtotalVesFn, currentRate.rate, cart])

  // ─── Atajos de teclado ────────────────────────────────────────────────────

  // F1: enfocar el buscador
  useHotkeys(
    'f1',
    (e) => {
      e.preventDefault()
      searchRef.current?.focus()
      searchRef.current?.select()
    },
    { enableOnFormTags: true }
  )

  // F7: abrir modal de pago
  useHotkeys(
    'f7',
    (e) => {
      e.preventDefault()
      if (cart.length > 0) {
        if (activeCustomer?.blocked) {
          alert('El cliente seleccionado está bloqueado. No se puede procesar la venta.')
          return
        }
        setPaymentModalOpen(true)
      }
    },
    { enableOnFormTags: true }
  )

  // F10: abrir consulta de precios sin interrumpir la venta
  useHotkeys(
    'f10',
    (e) => {
      e.preventDefault()
      setIsPriceCheckOpen(true)
    },
    { enableOnFormTags: true }
  )

  // F9: abrir/cerrar modal de consulta de inventario - Task 29
  useHotkeys(
    'f9',
    (e) => {
      e.preventDefault()
      setIsInventoryLookupOpen((prev) => !prev)
    },
    { enableOnFormTags: true }
  )

  // Cierra el modal de consulta de precios y devuelve el foco al buscador principal
  function handleClosePriceCheck() {
    setIsPriceCheckOpen(false)
    searchRef.current?.focus()
  }

  // Carga el contador de ventas pausadas al montar y cuando cambia
  useEffect(() => {
    refreshHeldCount()
  }, [])

  async function refreshHeldCount() {
    const res = await window.api.getHeldSales()
    if (res.success) setHeldCount(res.data.length)
  }

  // Estado del mini-modal de pausa (nombre de referencia)
  const [holdModalOpen, setHoldModalOpen] = useState(false)
  const [holdRefName, setHoldRefName]     = useState('')
  const [isHolding, setIsHolding]         = useState(false)

  // Abre el mini-modal de pausa con el nombre de referencia auto-generado
  function openHoldModal() {
    if (cart.length === 0) return
    const now = new Date()
    const pad = (n) => String(n).padStart(2, '0')
    const autoRef = `${pad(now.getHours())}:${pad(now.getMinutes())} (${cart.length} ítem${cart.length !== 1 ? 's' : ''})`
    setHoldRefName(autoRef)
    setHoldModalOpen(true)
  }

  // Confirma la pausa: guarda el carrito en la DB y limpia la terminal
  async function handleHoldSale(e) {
    e?.preventDefault()
    if (cart.length === 0 || isHolding) return

    setIsHolding(true)

    const cartPayload = {
      items:    cart,
      customer: activeCustomer ?? null
    }

    const res = await window.api.holdSale({
      reference_name: holdRefName.trim() || 'Venta en espera',
      cart_payload:   cartPayload
    })

    setIsHolding(false)

    if (res.success) {
      // Limpia el carrito, el cliente activo y el producto seleccionado para atender al siguiente cliente
      clearCart()
      setActiveCustomer(null)
      setHoveredProduct(null)
      setHoldModalOpen(false)
      setHoldRefName('')
      searchRef.current?.focus()
      refreshHeldCount()
    }
  }

  // Retoma una venta pausada: restaura el carrito y el cliente en la terminal
  function handleResumeSale(cartPayload) {
    if (!cartPayload) return

    // Restaura los ítems del carrito
    if (Array.isArray(cartPayload.items)) {
      clearCart()
      cartPayload.items.forEach((item) => addToCart(item))
    }

    // Restaura el cliente identificado si existía
    if (cartPayload.customer) {
      setActiveCustomer(cartPayload.customer)
    } else {
      setActiveCustomer(null)
    }

    // Cierra el modal y devuelve el foco al buscador
    setIsHeldSalesOpen(false)
    refreshHeldCount()
    searchRef.current?.focus()
  }

  // ESC: solo limpia el buscador, nunca toca el carrito
  useHotkeys(
    'escape',
    (e) => {
      e.preventDefault()
      if (query) {
        setQuery('')
        setResults([])
      }
    },
    { enableOnFormTags: true }
  )

  // ─── Búsqueda con debounce ────────────────────────────────────────────────

  const searchProducts = useCallback(async (term) => {
    if (!term.trim()) {
      setResults([])
      return
    }
    
    const currentSearchId = ++searchIdRef.current
    setIsSearching(true)
    setSearchError(null)
    
    const res = await window.api.searchProducts({ query: term })
    
    // Descarta respuesta obsoleta si ya hay una búsqueda más reciente
    if (currentSearchId !== searchIdRef.current) return
    
    setIsSearching(false)
    if (res.success) setResults(res.data)
    else setSearchError(res.error)
  }, [])

  function handleQueryChange(e) {
    const val = e.target.value
    setQuery(val)
    clearTimeout(searchDebounceRef.current)
    barcodeDebounceRef.current = setTimeout(() => searchProducts(val), 200)
  }

  // Ref para el debounce del buscador
  const barcodeDebounceRef = useRef(null)

  /**
   * Al presionar Enter en el buscador:
   * - Ejecuta búsqueda inmediata si no hay resultados (para escáner de barcode)
   * - Si hay coincidencia exacta de barcode → agrega al carrito y limpia
   * - Si hay un solo resultado → agrega al carrito y limpia
   * - Si hay múltiples → deja los resultados visibles para que el cajero elija
   * - Mantiene el foco en el input para siguiente producto
   */
  function handleSearchKeyDown(e) {
    if (e.key !== 'Enter') return
    e.preventDefault()

    const searchTerm = e.target.value.trim()
    if (!searchTerm) return

    const currentSearchId = ++searchIdRef.current
    setIsSearching(true)
    setSearchError(null)
    
    window.api.searchProducts({ query: searchTerm }).then((res) => {
      // Descarta respuesta obsoleta si ya hay una búsqueda más reciente
      if (currentSearchId !== searchIdRef.current) return
      
      setIsSearching(false)

      if (!res.success) {
        setSearchError(res.error)
        return
      }

      const searchResults = res.data
      
      if (searchResults.length === 0) {
        setSearchError('Producto no encontrado')
        e.target.focus()
        e.target.select()
        return
      }

      const exactBarcode = searchResults.find(
        (p) => p.barcode && p.barcode.toLowerCase() === searchTerm.toLowerCase()
      )
      const toAdd = exactBarcode ?? (searchResults.length === 1 ? searchResults[0] : null)

      if (toAdd) {
        if (toAdd.unit_type === 'unit') {
          addToCart(toAdd)
        } else if (toAdd.unit_type === 'kg') {
          window.api.getScaleStatus().then((res) => {
            setPendingProduct({ product: toAdd, scaleConnected: res.success && res.data.connected })
          }).catch(() => {
            setPendingProduct({ product: toAdd, scaleConnected: false })
          })
        } else {
          // lt
          setPendingProduct({ product: toAdd, scaleConnected: false })
        }
        e.target.value = ''
        setQuery('')
        setResults([])
        setSearchError(null)
        e.target.focus()
      } else {
        setResults(searchResults)
      }
    })
  }

  function handleAddProduct(product) {
    if (product.unit_type === 'unit') {
      addToCart(product)
      setQuery('')
      setResults([])
      searchRef.current?.focus()
      return
    }

    if (product.unit_type === 'kg') {
      window.api.getScaleStatus().then((res) => {
        setPendingProduct({ product, scaleConnected: res.success && res.data.connected })
      }).catch(() => {
        setPendingProduct({ product, scaleConnected: false })
      })
    } else {
      // lt
      setPendingProduct({ product, scaleConnected: false })
    }
    setQuery('')
    setResults([])
  }

  return (
    <div className="flex flex-col lg:flex-row flex-1 min-h-0 gap-4">
      {/* ── Panel izquierdo: buscador, resultados y preview de producto ── */}
      <div className="flex flex-col flex-1 gap-3 w-full lg:w-1/2 min-h-0">
        {/* Buscador */}
        <div className="relative">
          <input
            ref={searchRef}
            type="text"
            value={query}
            onChange={handleQueryChange}
            onKeyDown={handleSearchKeyDown}
            placeholder="Buscar producto o escanear barcode... (F1)"
            autoFocus
            className="w-full bg-slate-800 border border-slate-600 rounded-xl px-4 py-3
              text-white text-sm placeholder-slate-500 focus:outline-none focus:ring-2
              focus:ring-indigo-500 transition-colors font-mono"
          />
          {isSearching && (
            <div className="absolute right-3 top-1/2 -translate-y-1/2">
              <span className="w-4 h-4 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin block" />
            </div>
          )}
        </div>

        {/* Resultados de búsqueda (parte superior del panel) */}
        <div className="flex-1 bg-slate-800/50 border border-slate-700 rounded-xl overflow-y-auto">
          {searchError && <p className="text-red-400 text-sm p-4">{searchError}</p>}
          {!query && results.length === 0 && (
            <div className="flex flex-col items-center justify-center h-full gap-2 text-slate-600">
              <span className="text-4xl">🔍</span>
              <p className="text-sm">Escribe o escanea para buscar</p>
              <p className="text-xs">F1 para enfocar · Enter para agregar · F10 para consultar precio</p>
            </div>
          )}
          {results.map((product) => (
            <button
              key={product.id}
              onClick={() => handleAddProduct(product)}
              // Task 28: Event handlers para mostrar ProductHelperCard
              onMouseEnter={() => handleProductMouseEnter(product)}
              onMouseLeave={handleProductMouseLeave}
              className="w-full flex items-center justify-between px-4 py-3 border-b
                border-slate-700/50 hover:bg-slate-700/40 transition-colors text-left"
            >
              <div className="min-w-0">
                <p className="text-white text-sm font-medium truncate">{product.name}</p>
                <div className="flex items-center gap-2 mt-0.5">
                  {product.barcode && (
                    <span className="text-slate-500 text-xs font-mono">{product.barcode}</span>
                  )}
                  {product.is_combo ? (
                    <span className="text-xs px-1.5 py-0.5 rounded bg-indigo-900/50 text-indigo-300 border border-indigo-700">
                      Combo
                    </span>
                  ) : product.unit_type !== 'unit' ? (
                    <span className="text-xs px-1.5 py-0.5 rounded bg-amber-900/50 text-amber-300 border border-amber-700">
                      ⚖️ {product.unit_type}
                    </span>
                  ) : (
                    <span className="text-slate-500 text-xs">Stock: {product.stock}</span>
                  )}
                  {/* Task 23: Muestra badge de oferta activa */}
                  {product.has_active_offer && product.offer_label && (
                    <span className="text-xs px-1.5 py-0.5 rounded bg-amber-900/50 text-amber-300 border border-amber-700 font-medium">
                      {product.offer_label}
                    </span>
                  )}
                </div>
              </div>
              <div className="text-right flex-shrink-0 ml-4">
                {product.has_active_offer ? (
                  <>
                    {/* Task 23: Muestra precio original tachado y precio final destacado */}
                    <p className="text-slate-500 text-xs font-mono line-through">
                      {formatUSD(product.original_price)}
                    </p>
                    <p className="text-emerald-400 font-mono font-bold">
                      {formatUSD(product.final_price)}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="text-white font-mono font-semibold">{formatUSD(product.price_usd)}</p>
                    {currentRate.rate > 0 && (
                      <p className="text-slate-400 text-xs font-mono">
                        {formatVES(Math.round(product.price_usd * currentRate.rate * 100) / 100)}
                      </p>
                    )}
                  </>
                )}
              </div>
            </button>
          ))}
        </div>

        {/* Task 28: ProductHelperCard - zona fija inferior izquierda */}
        <div className="h-48 flex-shrink-0 bg-slate-800/50 border border-slate-700 rounded-xl p-4">
          {hoveredProduct ? (
            <ProductHelperCard product={hoveredProduct} />
          ) : (
            <div className="flex items-center justify-center h-full text-slate-500 text-sm">
              Pasa el mouse sobre un producto para ver detalles
            </div>
          )}
        </div>
      </div>

      {/* ── Panel derecho: carrito y totales ── */}
      <div className="flex flex-col flex-1 w-full lg:w-1/2 min-h-0">
        {/* Identificación de cliente */}
        <CustomerHeader />
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-white font-semibold text-sm">
            Carrito{' '}
            {cart.length > 0 && <span className="text-slate-400">({cart.length} ítems)</span>}
          </h3>
          {cart.length > 0 && (
            <button
              onClick={() => setClearAllPending(true)}
              className="text-xs text-red-400 hover:text-red-300 transition-colors"
            >
              Vaciar
            </button>
          )}
        </div>

        {/* Lista de ítems del carrito */}
        <div className="flex-1 bg-slate-800/50 border border-slate-700 rounded-xl overflow-y-auto mb-3">
          {cart.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full gap-2 text-slate-600">
              <span className="text-4xl">🛒</span>
              <p className="text-sm">Carrito vacío</p>
            </div>
          ) : (
            cart.map((item) => (
              <div
                key={item.id}
                className="flex items-center gap-3 px-4 py-3 border-b border-slate-700/50"
              >
                <div className="flex-1 min-w-0">
                  <p className="text-white text-sm font-medium truncate">{item.name}</p>
                  <p className="text-slate-400 text-xs font-mono">
                    {item.has_active_offer ? (
                      <>
                        {/* Task 23: Muestra precio original tachado y precio final destacado */}
                        <span className="line-through text-slate-500 mr-1">
                          {formatUSD(item.original_price)}
                        </span>
                        <span className="text-emerald-400 font-semibold">
                          {formatUSD(item.final_price)}
                        </span>
                        {' '}({item.unit_type === 'unit' ? 'c/u' : `/${item.unit_type}`})
                      </>
                    ) : (
                      <>
                        {formatUSD(item.price_usd)} {item.unit_type === 'unit' ? 'c/u' : `/${item.unit_type}`}
                      </>
                    )}
                  </p>
                  {/* Task 23: Muestra badge de oferta si está activa */}
                  {item.has_active_offer && item.offer_label && (
                    <span className="inline-block mt-1 px-1.5 py-0.5 rounded text-xs font-medium bg-amber-900/50 text-amber-300 border border-amber-700">
                      {item.offer_label}
                    </span>
                  )}
                </div>

                {/* Controles de cantidad — para pesables muestra el peso en kg */}
                <div className="flex items-center gap-1 flex-shrink-0">
                  {item.unit_type !== 'unit' ? (
                    <span className="text-white text-sm font-mono font-semibold px-2">
                      {item.quantity.toFixed(3)} {item.unit_type}
                    </span>
                  ) : (
                    <>
                      <button
                        onClick={() => {
                          if (item.quantity > 1) {
                            updateQuantity(item.id, item.quantity - 1)
                          } else {
                            setVoidPendingItem(item)
                          }
                        }}
                        className="w-7 h-7 rounded-lg bg-slate-700 hover:bg-slate-600 text-white
                          text-sm font-bold transition-colors flex items-center justify-center"
                      >
                        −
                      </button>
                      <span className="w-8 text-center text-white text-sm font-mono font-semibold">
                        {item.quantity}
                      </span>
                      <button
                        onClick={() => updateQuantity(item.id, item.quantity + 1)}
                        className="w-7 h-7 rounded-lg bg-slate-700 hover:bg-slate-600 text-white
                          text-sm font-bold transition-colors flex items-center justify-center"
                      >
                        +
                      </button>
                    </>
                  )}
                </div>

                {/* Subtotal del ítem — usa final_price si hay oferta activa */}
                <div className="text-right flex-shrink-0 w-20">
                  <p className="text-white font-mono font-semibold text-sm">
                    {formatUSD(Math.round((item.has_active_offer && item.final_price ? item.final_price : item.price_usd) * item.quantity * 100) / 100)}
                  </p>
                </div>

                <button
                  onClick={() => setVoidPendingItem(item)}
                  className="text-red-400 hover:text-red-300 text-xs flex-shrink-0"
                >
                  ✕
                </button>
              </div>
            ))
          )}
        </div>

        {/* Totales y botón de pago */}
        <div className="bg-slate-800/80 border border-slate-700 rounded-xl p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-slate-400 text-sm">Total USD</span>
            <span className="text-white font-mono font-bold text-2xl">
              {formatUSD(subtotalUsd)}
            </span>
          </div>
          {currentRate.rate > 0 && (
            <div className="flex items-center justify-between">
              <span className="text-slate-400 text-sm">Total Bs</span>
              <span className="text-slate-300 font-mono font-semibold text-lg">
                {formatVES(subtotalVes)}
              </span>
            </div>
          )}

          {/* Botón de pago — F7 */}
          <button
            onClick={() => {
              if (cart.length === 0) return
              if (activeCustomer?.blocked) {
                alert('El cliente seleccionado está bloqueado. No se puede procesar la venta.')
                return
              }
              setPaymentModalOpen(true)
            }}
            disabled={cart.length === 0}
            className="w-full py-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white
              font-bold text-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed
              flex items-center justify-center gap-3"
          >
            <span>💳</span>
            <span>Procesar Pago</span>
            <span className="text-emerald-300 text-sm font-normal">(F7)</span>
          </button>

          {/* Atajo F12 — consulta de precios */}
          <button
            onClick={() => setIsPriceCheckOpen(true)}
            className="w-full py-2 rounded-lg border border-slate-700 text-slate-500
              hover:text-slate-300 hover:border-slate-600 transition-colors text-xs
              flex items-center justify-center gap-2"
          >
            <span>🏷️</span>
            <span>Consultar Precio</span>
            <kbd className="ml-1 px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 font-mono text-xs">F10</kbd>
          </button>

          {/* Botón de abono directo desde POS */}
          <button
            onClick={() => setIsCreditSearchOpen(true)}
            className="w-full py-2 rounded-lg border border-amber-700/50 text-amber-400
              hover:bg-amber-900/30 hover:border-amber-600 transition-colors text-xs
              flex items-center justify-center gap-2"
          >
            <span>📋</span>
            <span>Registrar Abono</span>
          </button>

          {/* Botones de Hold & Resume — Task 19 */}
          <div className="flex gap-2">
            {/* Pausar venta — deshabilitado si el carrito está vacío */}
            <button
              onClick={openHoldModal}
              disabled={cart.length === 0}
              className="flex-1 py-2 rounded-lg border border-slate-700 text-slate-400
                hover:text-amber-300 hover:border-amber-700/50 transition-colors text-xs
                flex items-center justify-center gap-1.5 disabled:opacity-30 disabled:cursor-not-allowed"
            >
              <span>⏸️</span>
              <span>Pausar</span>
            </button>

            {/* Ventas en espera — con badge del contador */}
            <button
              onClick={() => setIsHeldSalesOpen(true)}
              className="flex-1 py-2 rounded-lg border border-slate-700 text-slate-400
                hover:text-slate-300 hover:border-slate-600 transition-colors text-xs
                flex items-center justify-center gap-1.5 relative"
            >
              <span>📋</span>
              <span>En Espera</span>
              {heldCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-amber-500
                  text-white text-xs flex items-center justify-center font-bold leading-none">
                  {heldCount > 9 ? '9+' : heldCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Modal de pago multimoneda — Tarea 6B */}
      {paymentModalOpen && (
        <PaymentModal
          subtotalUsd={subtotalUsd}
          subtotalVes={subtotalVes}
          exchangeRate={currentRate.rate}
          shiftId={activeShift?.id}
          userId={currentUser?.id}
          customerId={activeCustomer?.id ?? null}
          cart={cart}
          onSuccess={() => {
            // Limpia el carrito, el cliente activo, el producto seleccionado, cierra el modal y devuelve el foco al buscador
            clearCart()
            setActiveCustomer(null)
            setHoveredProduct(null)
            setPaymentModalOpen(false)
            searchRef.current?.focus()
          }}
          onClose={() => {
            setPaymentModalOpen(false)
            searchRef.current?.focus()
          }}
        />
      )}

      {/* Modal de autorización de supervisor para eliminar items */}
      {voidPendingItem && (
        <SupervisorAuthModal
          item={voidPendingItem}
          isClearAll={false}
          onAuthorized={() => {
            removeFromCart(voidPendingItem.id)
            setVoidPendingItem(null)
          }}
          onCancel={() => {
            setVoidPendingItem(null)
          }}
        />
      )}

      {/* Modal de autorización de supervisor para vaciar carrito completo */}
      {clearAllPending && (
        <SupervisorAuthModal
          item={{ name: `${cart.length} productos`, quantity: cart.length, unit_type: 'unit' }}
          isClearAll={true}
          onAuthorized={async (supervisor) => {
            const items = [...cart]
            for (const item of items) {
              await window.api.logVoid({
                productId: item.id,
                productName: item.name,
                quantity: item.quantity,
                voidedBy: supervisor.id
              })
              removeFromCart(item.id)
            }
            setClearAllPending(false)
          }}
          onCancel={() => {
            setClearAllPending(false)
          }}
        />
      )}

      {/* Modal de cantidad (kg/lt) — unifica WeightModal y FractionalAmountModal */}
      {pendingProduct && (
        <QuantityModal
          unitType={pendingProduct.product.unit_type}
          productName={pendingProduct.product.name}
          priceUsd={pendingProduct.product.price_usd}
          scaleConnected={pendingProduct.scaleConnected}
          onConfirm={(quantity) => {
            addToCart({ ...pendingProduct.product, quantity })
            setPendingProduct(null)
            searchRef.current?.focus()
          }}
          onCancel={() => {
            setPendingProduct(null)
            searchRef.current?.focus()
          }}
        />
      )}

      {/* Modal de consulta de precios — Task 18 (F12) */}
      {isPriceCheckOpen && (
        <PriceCheckModal onClose={handleClosePriceCheck} />
      )}

      {/* Modal de ventas pausadas — Task 19 */}
      {isHeldSalesOpen && (
        <HeldSalesModal
          onResume={handleResumeSale}
          onClose={() => {
            setIsHeldSalesOpen(false)
            refreshHeldCount()
            searchRef.current?.focus()
          }}
        />
      )}

      {/* Mini-modal de nombre de referencia para pausar la venta */}
      {holdModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-sm shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-700">
              <p className="text-white font-semibold text-sm">⏸️ Pausar Venta</p>
              <p className="text-slate-400 text-xs mt-0.5">
                Ingresa un nombre para identificar esta venta en espera
              </p>
            </div>
            <form onSubmit={handleHoldSale} className="p-5 flex flex-col gap-3">
              <input
                type="text"
                value={holdRefName}
                onChange={(e) => setHoldRefName(e.target.value)}
                placeholder="Ej: Cliente 1, Mesa 3..."
                autoFocus
                className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2.5
                  text-white text-sm placeholder-slate-500 focus:outline-none focus:ring-2
                  focus:ring-amber-500 transition-colors"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => { setHoldModalOpen(false); setHoldRefName('') }}
                  className="flex-1 py-2.5 rounded-xl border border-slate-600 text-slate-300
                    hover:bg-slate-700 transition-colors text-sm"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isHolding}
                  className="flex-[2] py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white
                    font-bold text-sm transition-colors disabled:opacity-40 flex items-center
                    justify-center gap-2"
                >
                  {isHolding ? (
                    <><span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /><span>Guardando...</span></>
                  ) : '⏸️ Pausar Venta'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Task 29: Modal de consulta de inventario (F9) */}
      {isInventoryLookupOpen && (
        <InventoryLookupModal
          onClose={() => setIsInventoryLookupOpen(false)}
          searchRef={searchRef}
        />
      )}

      {/* Modal de búsqueda de clientes para abono */}
      {isCreditSearchOpen && (
        <CustomerCreditSearchModal
          onSelect={(customer) => {
            setIsCreditSearchOpen(false)
            setCreditCustomer(customer)
          }}
          onClose={() => {
            setIsCreditSearchOpen(false)
            searchRef.current?.focus()
          }}
        />
      )}

      {/* Modal de abono multi-método */}
      {creditCustomer && (
        <CreditPaymentModal
          customer={creditCustomer}
          userId={currentUser?.id}
          onClose={() => {
            setCreditCustomer(null)
            searchRef.current?.focus()
          }}
          onSuccess={() => {
            setCreditCustomer(null)
            searchRef.current?.focus()
          }}
        />
      )}
    </div>
  )
}
