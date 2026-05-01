import { useState, useEffect } from 'react'
import { format } from 'date-fns'
import { es } from 'date-fns/locale'
import { useAppStore } from '../../store/appStore'

/**
 * Gestor de ofertas programadas de productos.
 * Permite crear, editar, activar/desactivar y eliminar ofertas.
 */
export default function OfferManager() {
  const offerProduct = useAppStore(s => s.offerProduct)
  const setOfferProduct = useAppStore(s => s.setOfferProduct)

  const [products, setProducts] = useState([])
  const [selectedProduct, setSelectedProduct] = useState(null)
  const [offers, setOffers] = useState([])
  const [loading, setLoading] = useState(false)
  const [showForm, setShowForm] = useState(false)
  const [editingOffer, setEditingOffer] = useState(null)

  // Form state
  const [formData, setFormData] = useState({
    discount_type: 'percentage',
    discount_value: 10,
    start_date: format(new Date(), "yyyy-MM-dd'T'HH:mm"),
    end_date: format(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), "yyyy-MM-dd'T'HH:mm"),
    is_active: 1
  })

  useEffect(() => {
    loadProducts()
  }, [])

  // Auto-seleccionar producto si viene de ProductManager
  useEffect(() => {
    if (offerProduct) {
      setSelectedProduct(offerProduct)
      setOfferProduct(null) // Limpiar después de usar
    }
  }, [offerProduct, setOfferProduct])

  useEffect(() => {
    if (selectedProduct) {
      loadOffers(selectedProduct.id)
    }
  }, [selectedProduct])

  async function loadProducts() {
    setLoading(true)
    const res = await window.api.getProducts({ pageSize: 500 })
    if (res.success) {
      setProducts(res.data)
    }
    setLoading(false)
  }

  async function loadOffers(productId) {
    const res = await window.api.getOffersByProduct({ product_id: productId })
    if (res.success) {
      setOffers(res.data)
    }
  }

  function openNewOfferForm() {
    setEditingOffer(null)
    setFormData({
      discount_type: 'percentage',
      discount_value: 10,
      start_date: format(new Date(), "yyyy-MM-dd'T'HH:mm"),
      end_date: format(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), "yyyy-MM-dd'T'HH:mm"),
      is_active: 1
    })
    setShowForm(true)
  }

  function openEditOfferForm(offer) {
    setEditingOffer(offer)
    setFormData({
      discount_type: offer.discount_type,
      discount_value: offer.discount_value,
      start_date: offer.start_date.slice(0, 16),
      end_date: offer.end_date.slice(0, 16),
      is_active: offer.is_active
    })
    setShowForm(true)
  }

  async function handleSubmit(e) {
    e.preventDefault()
    if (!selectedProduct) return

    const payload = {
      product_id: selectedProduct.id,
      ...formData,
      start_date: new Date(formData.start_date).toISOString(),
      end_date: new Date(formData.end_date).toISOString()
    }

    if (editingOffer) {
      payload.id = editingOffer.id
    }

    const res = await window.api.saveOffer(payload)
    if (res.success) {
      setShowForm(false)
      loadOffers(selectedProduct.id)
    } else {
      alert('Error: ' + res.error)
    }
  }

  async function handleToggleOffer(offer) {
    const res = await window.api.toggleOffer({
      id: offer.id,
      is_active: offer.is_active ? 0 : 1
    })
    if (res.success) {
      loadOffers(selectedProduct.id)
    }
  }

  async function handleDeleteOffer(offer) {
    if (!confirm('¿Eliminar esta oferta?')) return
    const res = await window.api.deleteOffer({ id: offer.id })
    if (res.success) {
      loadOffers(selectedProduct.id)
    }
  }

  function formatDate(dateStr) {
    try {
      return format(new Date(dateStr), 'dd/MM/yyyy HH:mm', { locale: es })
    } catch {
      return dateStr
    }
  }

  function getOfferLabel(offer) {
    if (offer.discount_type === 'percentage') {
      return `-${Math.round(offer.discount_value)}%`
    }
    return `-$${offer.discount_value}`
  }

  return (
    <div className="flex h-full gap-4 min-h-0">
      {/* Panel izquierdo: selección de producto */}
      <div className="w-1/2 flex flex-col min-h-0">
        <h3 className="text-white font-semibold mb-3">Seleccionar Producto</h3>
        <div className="flex-1 bg-slate-800/50 border border-slate-700 rounded-xl overflow-y-auto">
          {loading ? (
            <div className="flex items-center justify-center h-32 text-slate-400">
              Cargando productos...
            </div>
          ) : (
            products.map((product) => (
              <button
                key={product.id}
                onClick={() => setSelectedProduct(product)}
                className={`w-full flex items-center justify-between px-4 py-3 border-b border-slate-700/50 hover:bg-slate-700/40 transition-colors text-left ${
                  selectedProduct?.id === product.id ? 'bg-indigo-900/30 border-l-4 border-l-indigo-500' : ''
                }`}
              >
                <div className="min-w-0">
                  <p className="text-white text-sm font-medium truncate">{product.name}</p>
                  <p className="text-slate-500 text-xs font-mono">{product.barcode || 'Sin barcode'}</p>
                </div>
                <div className="text-right flex-shrink-0 ml-4">
                  <p className="text-white font-mono font-semibold">${product.price_usd}</p>
                  {product.has_active_offer && (
                    <span className="text-xs text-amber-400">{product.offer_label}</span>
                  )}
                </div>
              </button>
            ))
          )}
        </div>
      </div>

      {/* Panel derecho: gestión de ofertas */}
      <div className="w-1/2 flex flex-col min-h-0">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-white font-semibold">
            Ofertas del Producto
            {selectedProduct && (
              <span className="text-slate-400 font-normal">: {selectedProduct.name}</span>
            )}
          </h3>
          {selectedProduct && (
            <button
              onClick={openNewOfferForm}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium transition-colors"
            >
              + Nueva Oferta
            </button>
          )}
        </div>

        {!selectedProduct ? (
          <div className="flex-1 bg-slate-800/50 border border-slate-700 rounded-xl flex items-center justify-center">
            <p className="text-slate-500">Selecciona un producto para ver sus ofertas</p>
          </div>
        ) : offers.length === 0 ? (
          <div className="flex-1 bg-slate-800/50 border border-slate-700 rounded-xl flex items-center justify-center flex-col gap-2">
            <p className="text-slate-500">Este producto no tiene ofertas</p>
            <button
              onClick={openNewOfferForm}
              className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium transition-colors"
            >
              Crear Primera Oferta
            </button>
          </div>
        ) : (
          <div className="flex-1 bg-slate-800/50 border border-slate-700 rounded-xl overflow-y-auto">
            {offers.map((offer) => (
              <div
                key={offer.id}
                className={`px-4 py-3 border-b border-slate-700/50 ${
                  offer.is_active ? '' : 'opacity-50'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span className={`text-lg font-bold ${
                      offer.discount_type === 'percentage' ? 'text-amber-400' : 'text-emerald-400'
                    }`}>
                      {getOfferLabel(offer)}
                    </span>
                    {!offer.is_active && (
                      <span className="text-xs px-1.5 py-0.5 rounded bg-slate-700 text-slate-400">
                        Inactiva
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => handleToggleOffer(offer)}
                      className={`px-2 py-1 rounded text-xs font-medium transition-colors ${
                        offer.is_active
                          ? 'bg-amber-900/50 text-amber-400 hover:bg-amber-800/50'
                          : 'bg-emerald-900/50 text-emerald-400 hover:bg-emerald-800/50'
                      }`}
                    >
                      {offer.is_active ? 'Desactivar' : 'Activar'}
                    </button>
                    <button
                      onClick={() => openEditOfferForm(offer)}
                      className="px-2 py-1 rounded bg-slate-700 text-slate-300 hover:bg-slate-600 text-xs transition-colors"
                    >
                      Editar
                    </button>
                    <button
                      onClick={() => handleDeleteOffer(offer)}
                      className="px-2 py-1 rounded bg-red-900/50 text-red-400 hover:bg-red-800/50 text-xs transition-colors"
                    >
                      Eliminar
                    </button>
                  </div>
                </div>
                <div className="flex items-center gap-4 text-xs text-slate-400">
                  <span>📅 Inicio: {formatDate(offer.start_date)}</span>
                  <span>⏰ Fin: {formatDate(offer.end_date)}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modal de formulario */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-md shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-700">
              <p className="text-white font-semibold text-sm">
                {editingOffer ? 'Editar Oferta' : 'Nueva Oferta'}
              </p>
              <p className="text-slate-400 text-xs mt-0.5">
                {selectedProduct?.name}
              </p>
            </div>
            <form onSubmit={handleSubmit} className="p-5 flex flex-col gap-4">
              {/* Tipo de descuento */}
              <div>
                <label className="block text-slate-400 text-xs mb-1.5">Tipo de Descuento</label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, discount_type: 'percentage' })}
                    className={`flex-1 py-2 rounded-lg border text-sm font-medium transition-colors ${
                      formData.discount_type === 'percentage'
                        ? 'bg-amber-900/50 border-amber-700 text-amber-400'
                        : 'border-slate-600 text-slate-400 hover:border-slate-500'
                    }`}
                  >
                    Porcentaje (%)
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, discount_type: 'fixed' })}
                    className={`flex-1 py-2 rounded-lg border text-sm font-medium transition-colors ${
                      formData.discount_type === 'fixed'
                        ? 'bg-emerald-900/50 border-emerald-700 text-emerald-400'
                        : 'border-slate-600 text-slate-400 hover:border-slate-500'
                    }`}
                  >
                    Fijo ($)
                  </button>
                </div>
              </div>

              {/* Valor del descuento */}
              <div>
                <label className="block text-slate-400 text-xs mb-1.5">
                  Valor del Descuento {formData.discount_type === 'percentage' ? '(%)' : '($)'}
                </label>
                <input
                  type="number"
                  step={formData.discount_type === 'percentage' ? '1' : '0.01'}
                  min="0"
                  max={formData.discount_type === 'percentage' ? '100' : undefined}
                  value={formData.discount_value}
                  onChange={(e) => setFormData({ ...formData, discount_value: parseFloat(e.target.value) || 0 })}
                  className="w-full bg-slate-800 border border-slate-600 rounded-lg px-3 py-2.5
                    text-white text-sm placeholder-slate-500 focus:outline-none focus:ring-2
                    focus:ring-indigo-500 transition-colors"
                  required
                />
              </div>

              {/* Fecha de inicio */}
              <div>
                <label className="block text-slate-400 text-xs mb-1.5">Fecha de Inicio</label>
                <input
                  type="datetime-local"
                  value={formData.start_date}
                  onChange={(e) => setFormData({ ...formData, start_date: e.target.value })}
                  className="w-full bg-slate-800 border border-slate-600 rounded-lg px-3 py-2.5
                    text-white text-sm placeholder-slate-500 focus:outline-none focus:ring-2
                    focus:ring-indigo-500 transition-colors"
                  required
                />
              </div>

              {/* Fecha de fin */}
              <div>
                <label className="block text-slate-400 text-xs mb-1.5">Fecha de Fin</label>
                <input
                  type="datetime-local"
                  value={formData.end_date}
                  onChange={(e) => setFormData({ ...formData, end_date: e.target.value })}
                  className="w-full bg-slate-800 border border-slate-600 rounded-lg px-3 py-2.5
                    text-white text-sm placeholder-slate-500 focus:outline-none focus:ring-2
                    focus:ring-indigo-500 transition-colors"
                  required
                />
              </div>

              {/* Estado */}
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="is_active"
                  checked={formData.is_active === 1}
                  onChange={(e) => setFormData({ ...formData, is_active: e.target.checked ? 1 : 0 })}
                  className="w-4 h-4 rounded bg-slate-700 border-slate-600 text-indigo-500 focus:ring-indigo-500"
                />
                <label htmlFor="is_active" className="text-slate-300 text-sm">
                  Oferta activa
                </label>
              </div>

              {/* Vista previa */}
              <div className="bg-slate-800 rounded-lg p-3">
                <p className="text-slate-400 text-xs mb-1">Vista Previa</p>
                <p className="text-white font-semibold">
                  {selectedProduct?.name}: ${selectedProduct?.price_usd}
                </p>
                <p className="text-amber-400 font-bold text-lg">
                  → ${(selectedProduct?.price_usd - (
                    formData.discount_type === 'percentage'
                      ? selectedProduct?.price_usd * (formData.discount_value / 100)
                      : formData.discount_value
                  )).toFixed(2)}
                </p>
              </div>

              {/* Botones */}
              <div className="flex gap-2 mt-2">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-600 text-slate-300
                    hover:bg-slate-700 transition-colors text-sm"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex-[2] py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white
                    font-bold text-sm transition-colors"
                >
                  {editingOffer ? 'Guardar Cambios' : 'Crear Oferta'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}