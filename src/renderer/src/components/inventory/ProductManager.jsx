import { useState, useEffect, useCallback } from 'react'
import PropTypes from 'prop-types'
import { useAppStore } from '../../store/appStore'
import { formatUSD, formatVES, toVES } from '../../utils/currency'

const UNIT_TYPES = [
  { value: 'unit', label: 'Unidad' },
  { value: 'kg', label: 'Kilogramo (Kg)' },
  { value: 'lt', label: 'Litro (Lt)' }
]

const EMPTY_FORM = {
  category_id: '',
  barcode: '',
  name: '',
  description: '',
  unit_type: 'unit',
  price_usd: '',
  stock: '',
  min_stock: '5',
  status: 'active'
}

/**
 * Aplana el árbol de categorías preservando la profundidad de cada nodo
 * para mostrar indentación visual en el selector del formulario.
 * Se define fuera del componente para evitar problemas de referencia en useCallback.
 */
function flattenCategoryTree(nodes, depth = 0) {
  const result = []
  for (const node of nodes) {
    result.push({ id: node.id, name: node.name, depth })
    if (node.children?.length) result.push(...flattenCategoryTree(node.children, depth + 1))
  }
  return result
}

// ─── Badge de stock ───────────────────────────────────────────────────────────

function StockBadge({ stock, minStock }) {
  if (stock === 0) {
    return (
      <span
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs
        font-semibold bg-red-900/50 text-red-300 border border-red-700"
      >
        Agotado
      </span>
    )
  }
  if (stock <= minStock) {
    return (
      <span className="inline-flex items-center gap-1 text-amber-400 font-semibold text-sm">
        ⚠️ {stock}
      </span>
    )
  }
  return <span className="text-white text-sm">{stock}</span>
}

StockBadge.propTypes = {
  stock: PropTypes.number.isRequired,
  minStock: PropTypes.number.isRequired
}

// ─── Componente principal ─────────────────────────────────────────────────────

export default function ProductManager() {
  const currentRate = useAppStore((s) => s.currentRate)

  const [products, setProducts] = useState([])
  const [categories, setCategories] = useState([]) // lista plana para el select
  const [form, setForm] = useState(EMPTY_FORM)
  const [editingId, setEditingId] = useState(null)
  const [showForm, setShowForm] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState(null)
  const [deleteError, setDeleteError] = useState(null)
  const [search, setSearch] = useState('')

  const loadData = useCallback(async () => {
    const [prodRes, catRes] = await Promise.all([
      window.api.getProducts(),
      window.api.getCategories()
    ])
    if (prodRes.success) setProducts(prodRes.data)
    if (catRes.success) setCategories(flattenCategoryTree(catRes.data))
  }, [])

  useEffect(() => {
    loadData()
  }, [loadData])

  function handleChange(field, value) {
    setForm((f) => ({ ...f, [field]: value }))
    setError(null)
  }

  function handleNew() {
    setEditingId(null)
    setForm(EMPTY_FORM)
    setError(null)
    setShowForm(true)
  }

  function handleEdit(product) {
    setEditingId(product.id)
    setForm({
      category_id: product.category_id,
      barcode: product.barcode ?? '',
      name: product.name,
      description: product.description ?? '',
      unit_type: product.unit_type,
      price_usd: String(product.price_usd),
      stock: String(product.stock),
      min_stock: String(product.min_stock ?? 5),
      status: product.status ?? 'active'
    })
    setError(null)
    setShowForm(true)
  }

  function handleCancel() {
    setShowForm(false)
    setEditingId(null)
    setForm(EMPTY_FORM)
    setError(null)
  }

  async function handleDelete(product) {
    setDeleteError(null)
    const res = await window.api.deleteProduct({ id: product.id })
    if (res.success) {
      await loadData()
    } else {
      setDeleteError(res.error)
    }
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setError(null)

    // Convierte los campos numéricos antes de enviar al IPC
    const payload = {
      ...(editingId ? { id: editingId } : {}),
      category_id: form.category_id,
      barcode: form.barcode || null,
      name: form.name,
      description: form.description || null,
      unit_type: form.unit_type,
      price_usd: parseFloat(form.price_usd) || 0,
      stock: parseFloat(form.stock) || 0,
      min_stock: parseFloat(form.min_stock) || 5,
      status: form.status
    }

    setIsSubmitting(true)
    const res = await window.api.saveProduct(payload)
    setIsSubmitting(false)

    if (res.success) {
      setShowForm(false)
      setEditingId(null)
      setForm(EMPTY_FORM)
      await loadData()
    } else {
      setError(res.error ?? 'Error al guardar el producto.')
    }
  }

  // Precio en Bs calculado en tiempo real desde el input de USD
  const priceUsdNum = parseFloat(form.price_usd) || 0
  const priceBs = toVES(priceUsdNum, currentRate.rate)

  // Filtro de búsqueda por nombre o barcode
  const filtered = products.filter(
    (p) =>
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      (p.barcode ?? '').toLowerCase().includes(search.toLowerCase())
  )

  const lowStockCount = products.filter((p) => p.is_low_stock).length

  return (
    <div className="flex flex-col gap-4">
      {/* Cabecera */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-white">Productos</h2>
          {lowStockCount > 0 && (
            <p className="text-amber-400 text-xs mt-0.5">
              ⚠️ {lowStockCount} producto{lowStockCount > 1 ? 's' : ''} con stock bajo
            </p>
          )}
        </div>
        <button
          onClick={handleNew}
          className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white
            text-sm font-semibold transition-colors flex items-center gap-2"
        >
          <span className="text-lg leading-none">+</span> Nuevo Producto
        </button>
      </div>

      {/* Error de borrado */}
      {deleteError && (
        <div className="p-3 bg-red-900/30 border border-red-700 rounded-lg">
          <p className="text-sm text-red-300">{deleteError}</p>
        </div>
      )}

      <div className={`grid gap-4 ${showForm ? 'grid-cols-1 xl:grid-cols-2' : 'grid-cols-1'}`}>
        {/* ── Tabla de productos ── */}
        <div className="bg-slate-800/50 border border-slate-700 rounded-xl overflow-hidden">
          {/* Buscador */}
          <div className="px-4 py-3 border-b border-slate-700">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nombre o código de barras..."
              className="w-full bg-slate-800 border border-slate-600 rounded-lg px-3 py-2
                text-white text-sm placeholder-slate-500 focus:outline-none
                focus:ring-2 focus:ring-indigo-500 transition-colors"
            />
          </div>

          {filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 gap-3">
              <span className="text-4xl">📦</span>
              <p className="text-slate-500 text-sm">
                {search ? 'Sin resultados.' : 'Sin productos aún.'}
              </p>
              {!search && (
                <button
                  onClick={handleNew}
                  className="text-indigo-400 hover:text-indigo-300 text-sm underline"
                >
                  Crear el primero
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-slate-400 text-xs uppercase tracking-wider border-b border-slate-700">
                    <th className="px-4 py-3 text-left">Producto</th>
                    <th className="px-4 py-3 text-left">Categoría</th>
                    <th className="px-4 py-3 text-right">Precio USD</th>
                    <th className="px-4 py-3 text-right">Precio Bs</th>
                    <th className="px-4 py-3 text-right">Stock</th>
                    <th className="px-4 py-3 text-center">Estado</th>
                    <th className="px-4 py-3" />
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((p) => (
                    <tr
                      key={p.id}
                      className="border-t border-slate-700/50 hover:bg-slate-700/20 transition-colors"
                    >
                      <td className="px-4 py-3">
                        <p className="text-white font-medium">{p.name}</p>
                        {p.barcode && (
                          <p className="text-slate-500 text-xs font-mono">{p.barcode}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-400 text-xs">{p.category_name ?? '—'}</td>
                      <td className="px-4 py-3 text-right font-mono text-white">
                        {formatUSD(p.price_usd)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-300 text-xs">
                        {currentRate.rate > 0
                          ? formatVES(toVES(p.price_usd, currentRate.rate))
                          : '—'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <StockBadge stock={p.stock} minStock={p.min_stock ?? 5} />
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span
                          className={`text-xs px-2 py-0.5 rounded-full font-medium
                          ${
                            p.status === 'active'
                              ? 'bg-emerald-900/40 text-emerald-400'
                              : 'bg-slate-700 text-slate-400'
                          }`}
                        >
                          {p.status === 'active' ? 'Activo' : 'Inactivo'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex gap-1 justify-end">
                          <button
                            onClick={() => handleEdit(p)}
                            className="px-2 py-1 text-xs text-slate-300 hover:text-white
                              hover:bg-slate-600 rounded transition-colors"
                          >
                            Editar
                          </button>
                          <button
                            onClick={() => handleDelete(p)}
                            className="px-2 py-1 text-xs text-red-400 hover:text-red-300
                              hover:bg-red-900/30 rounded transition-colors"
                          >
                            ✕
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* ── Formulario ── */}
        {showForm && (
          <div className="bg-slate-800/50 border border-slate-700 rounded-xl p-5">
            <h3 className="text-sm font-semibold text-white mb-4">
              {editingId ? 'Editar Producto' : 'Nuevo Producto'}
            </h3>

            <form onSubmit={handleSubmit} className="flex flex-col gap-3">
              {/* Nombre */}
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Nombre *
                </label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => handleChange('name', e.target.value)}
                  placeholder="Ej: Harina PAN 1kg"
                  autoFocus
                  className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2
                    text-white text-sm placeholder-slate-500 focus:outline-none
                    focus:ring-2 focus:ring-indigo-500 transition-colors"
                />
              </div>

              {/* Categoría con indentación jerárquica */}
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Categoría *
                </label>
                <select
                  value={form.category_id}
                  onChange={(e) => handleChange('category_id', e.target.value)}
                  className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2
                    text-white text-sm focus:outline-none focus:ring-2
                    focus:ring-indigo-500 transition-colors"
                >
                  <option value="">— Selecciona una categoría</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {'  '.repeat(c.depth)}
                      {c.depth > 0 ? '└ ' : ''}
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Código de barras */}
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Código de Barras
                </label>
                <input
                  type="text"
                  value={form.barcode}
                  onChange={(e) => handleChange('barcode', e.target.value)}
                  placeholder="Opcional — debe ser único"
                  className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2
                    text-white text-sm placeholder-slate-500 focus:outline-none
                    focus:ring-2 focus:ring-indigo-500 transition-colors font-mono"
                />
              </div>

              {/* Tipo de unidad */}
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Tipo de Unidad *
                </label>
                <select
                  value={form.unit_type}
                  onChange={(e) => handleChange('unit_type', e.target.value)}
                  className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2
                    text-white text-sm focus:outline-none focus:ring-2
                    focus:ring-indigo-500 transition-colors"
                >
                  {UNIT_TYPES.map((u) => (
                    <option key={u.value} value={u.value}>
                      {u.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Precio USD con conversión en tiempo real */}
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Precio (USD) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.price_usd}
                  onChange={(e) => handleChange('price_usd', e.target.value)}
                  placeholder="0.00"
                  className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2
                    text-white text-sm placeholder-slate-500 focus:outline-none
                    focus:ring-2 focus:ring-indigo-500 transition-colors"
                />
                {/* Conversión en tiempo real a Bs */}
                {currentRate.rate > 0 && priceUsdNum > 0 && (
                  <p className="text-xs text-slate-400">
                    ≈ <span className="text-emerald-400 font-mono">{formatVES(priceBs)}</span> a
                    tasa {parseFloat(currentRate.rate).toFixed(2)} Bs/$
                  </p>
                )}
                {currentRate.rate === 0 && (
                  <p className="text-xs text-amber-500">
                    ⚠️ Sin tasa BCV configurada — la conversión no está disponible
                  </p>
                )}
              </div>

              {/* Stock y Stock Mínimo en fila */}
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                    Stock Actual
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.stock}
                    onChange={(e) => handleChange('stock', e.target.value)}
                    placeholder="0"
                    className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2
                      text-white text-sm placeholder-slate-500 focus:outline-none
                      focus:ring-2 focus:ring-indigo-500 transition-colors"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                    Stock Mínimo ⚠️
                  </label>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    value={form.min_stock}
                    onChange={(e) => handleChange('min_stock', e.target.value)}
                    placeholder="5"
                    className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2
                      text-white text-sm placeholder-slate-500 focus:outline-none
                      focus:ring-2 focus:ring-indigo-500 transition-colors"
                  />
                </div>
              </div>

              {/* Estado */}
              <div
                className="flex items-center justify-between bg-slate-900/50 rounded-lg
                px-3 py-2.5 border border-slate-700"
              >
                <span className="text-sm text-slate-300">Producto activo</span>
                <button
                  type="button"
                  onClick={() =>
                    handleChange('status', form.status === 'active' ? 'inactive' : 'active')
                  }
                  className={`relative w-10 h-5 rounded-full transition-colors
                    ${form.status === 'active' ? 'bg-indigo-500' : 'bg-slate-600'}`}
                  role="switch"
                  aria-checked={form.status === 'active'}
                >
                  <span
                    className={`absolute top-0.5 left-0.5 w-4 h-4 bg-white rounded-full
                    shadow transition-transform
                    ${form.status === 'active' ? 'translate-x-5' : 'translate-x-0'}`}
                  />
                </button>
              </div>

              {/* Descripción */}
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                  Descripción
                </label>
                <input
                  type="text"
                  value={form.description}
                  onChange={(e) => handleChange('description', e.target.value)}
                  placeholder="Opcional"
                  className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2
                    text-white text-sm placeholder-slate-500 focus:outline-none
                    focus:ring-2 focus:ring-indigo-500 transition-colors"
                />
              </div>

              {error && <p className="text-sm text-red-400">{error}</p>}

              <div className="flex gap-3 pt-1">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex-1 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500
                    text-white text-sm font-semibold transition-colors disabled:opacity-50"
                >
                  {isSubmitting ? 'Guardando...' : editingId ? 'Actualizar' : 'Crear'}
                </button>
                <button
                  type="button"
                  onClick={handleCancel}
                  className="px-4 py-2 rounded-lg border border-slate-600 text-slate-300
                    text-sm hover:bg-slate-700 transition-colors"
                >
                  Cancelar
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  )
}
