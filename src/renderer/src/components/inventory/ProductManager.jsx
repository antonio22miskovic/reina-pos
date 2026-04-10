import { useState, useEffect, useCallback, useRef } from 'react'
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
  status: 'active',
  is_combo: false,
  components: [] // [{ product_id, product_name, quantity }]
}

function flattenCategoryTree(nodes, depth = 0) {
  const result = []
  for (const node of nodes) {
    result.push({ id: node.id, name: node.name, depth })
    if (node.children?.length) result.push(...flattenCategoryTree(node.children, depth + 1))
  }
  return result
}

// ─── Badge de stock ───────────────────────────────────────────────────────────

function StockBadge({ stock, minStock, isCombo }) {
  if (isCombo) {
    return <span className="text-indigo-400 text-xs font-medium">Dinámico</span>
  }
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
  minStock: PropTypes.number.isRequired,
  isCombo: PropTypes.bool
}

// ─── Selector de componentes del combo ───────────────────────────────────────

function BundleComponentSelector({ components, allProducts, onChange }) {
  const [search, setSearch] = useState('')

  // Filtra productos simples (no combos) para evitar combos dentro de combos
  const available = allProducts.filter(
    (p) =>
      !p.is_combo &&
      p.name.toLowerCase().includes(search.toLowerCase()) &&
      !components.find((c) => c.product_id === p.id)
  )

  function addComponent(product) {
    onChange([...components, { product_id: product.id, product_name: product.name, quantity: 1 }])
    setSearch('')
  }

  function updateQuantity(productId, qty) {
    onChange(
      components.map((c) =>
        c.product_id === productId ? { ...c, quantity: parseFloat(qty) || 1 } : c
      )
    )
  }

  function removeComponent(productId) {
    onChange(components.filter((c) => c.product_id !== productId))
  }

  return (
    <div className="flex flex-col gap-2">
      <label className="text-xs font-medium text-slate-400 uppercase tracking-wider">
        Productos Integrantes *
      </label>

      {/* Lista de componentes ya agregados */}
      {components.length > 0 && (
        <div className="flex flex-col gap-1">
          {components.map((comp) => (
            <div
              key={comp.product_id}
              className="flex items-center gap-2 bg-slate-900/50 border border-slate-700
                rounded-lg px-3 py-2"
            >
              <span className="text-white text-sm flex-1 truncate">{comp.product_name}</span>
              <input
                type="number"
                min="0.01"
                step="0.01"
                value={comp.quantity}
                onChange={(e) => updateQuantity(comp.product_id, e.target.value)}
                className="w-16 bg-slate-800 border border-slate-600 rounded px-2 py-1
                  text-white text-xs text-center focus:outline-none focus:ring-1
                  focus:ring-indigo-500"
              />
              <span className="text-slate-500 text-xs">uds</span>
              <button
                type="button"
                onClick={() => removeComponent(comp.product_id)}
                className="text-red-400 hover:text-red-300 text-xs ml-1"
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Buscador para agregar componentes */}
      <div className="relative">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar producto para agregar..."
          className="w-full bg-slate-800 border border-slate-600 rounded-lg px-3 py-2
            text-white text-sm placeholder-slate-500 focus:outline-none
            focus:ring-2 focus:ring-indigo-500 transition-colors"
        />
        {search && available.length > 0 && (
          <div
            className="absolute z-10 top-full left-0 right-0 mt-1 bg-slate-800 border
            border-slate-600 rounded-lg shadow-xl max-h-40 overflow-y-auto"
          >
            {available.slice(0, 8).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => addComponent(p)}
                className="w-full text-left px-3 py-2 text-sm text-white hover:bg-slate-700
                  transition-colors flex items-center justify-between"
              >
                <span>{p.name}</span>
                <span className="text-slate-400 text-xs font-mono">{formatUSD(p.price_usd)}</span>
              </button>
            ))}
          </div>
        )}
        {search && available.length === 0 && (
          <p className="text-xs text-slate-500 mt-1">Sin resultados.</p>
        )}
      </div>
    </div>
  )
}

BundleComponentSelector.propTypes = {
  components: PropTypes.array.isRequired,
  allProducts: PropTypes.array.isRequired,
  onChange: PropTypes.func.isRequired
}
