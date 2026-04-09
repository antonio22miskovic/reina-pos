import { useState, useEffect, useCallback } from 'react'
import PropTypes from 'prop-types'

/**
 * Colores predefinidos disponibles para las categorías.
 * Se muestran como swatches en el formulario.
 */
const PRESET_COLORS = [
  '#6366f1', // indigo
  '#8b5cf6', // violet
  '#ec4899', // pink
  '#ef4444', // red
  '#f97316', // orange
  '#eab308', // yellow
  '#22c55e', // green
  '#14b8a6', // teal
  '#3b82f6', // blue
  '#64748b' // slate
]

const PRESET_ICONS = ['📦', '🛒', '🍎', '🥩', '🧴', '👕', '💊', '🔧', '📱', '🏠']

const EMPTY_FORM = {
  name: '',
  description: '',
  parent_id: '',
  color: '#6366f1',
  icon: '📦'
}

// ─── Componente de nodo del árbol de categorías ───────────────────────────────

function CategoryNode({ category, depth, onEdit, onDelete }) {
  const [expanded, setExpanded] = useState(true)
  const hasChildren = category.children?.length > 0

  return (
    <div>
      <div
        className={`flex items-center justify-between px-4 py-2.5 rounded-lg
          hover:bg-slate-700/50 transition-colors group
          ${depth > 0 ? 'ml-6 border-l border-slate-700 pl-4 rounded-l-none' : ''}`}
      >
        <div className="flex items-center gap-3 min-w-0">
          {/* Botón de expansión para categorías con hijos */}
          {hasChildren ? (
            <button
              onClick={() => setExpanded((v) => !v)}
              className="text-slate-400 hover:text-white w-4 text-xs flex-shrink-0"
            >
              {expanded ? '▼' : '▶'}
            </button>
          ) : (
            <span className="w-4 flex-shrink-0" />
          )}

          {/* Ícono y color de la categoría */}
          <span className="text-lg leading-none">{category.icon}</span>
          <span
            className="w-2.5 h-2.5 rounded-full flex-shrink-0"
            style={{ backgroundColor: category.color }}
          />

          {/* Nombre y descripción */}
          <div className="min-w-0">
            <p className="text-white text-sm font-medium truncate">{category.name}</p>
            {category.description && (
              <p className="text-slate-500 text-xs truncate">{category.description}</p>
            )}
          </div>
        </div>

        {/* Acciones: editar y eliminar */}
        <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0">
          <button
            onClick={() => onEdit(category)}
            className="px-2 py-1 text-xs text-slate-300 hover:text-white hover:bg-slate-600
              rounded transition-colors"
          >
            Editar
          </button>
          <button
            onClick={() => onDelete(category)}
            className="px-2 py-1 text-xs text-red-400 hover:text-red-300 hover:bg-red-900/30
              rounded transition-colors"
          >
            Eliminar
          </button>
        </div>
      </div>

      {/* Subcategorías anidadas */}
      {hasChildren && expanded && (
        <div>
          {category.children.map((child) => (
            <CategoryNode
              key={child.id}
              category={child}
              depth={depth + 1}
              onEdit={onEdit}
              onDelete={onDelete}
            />
          ))}
        </div>
      )}
    </div>
  )
}

CategoryNode.propTypes = {
  category: PropTypes.shape({
    id: PropTypes.string.isRequired,
    name: PropTypes.string.isRequired,
    description: PropTypes.string,
    color: PropTypes.string,
    icon: PropTypes.string,
    parent_id: PropTypes.string,
    children: PropTypes.array
  }).isRequired,
  depth: PropTypes.number.isRequired,
  onEdit: PropTypes.func.isRequired,
  onDelete: PropTypes.func.isRequired
}

// ─── Componente principal: CategoryManager ────────────────────────────────────

export default function CategoryManager() {
  const [tree, setTree] = useState([])
  const [flatList, setFlatList] = useState([]) // lista plana para el select de padre
  const [form, setForm] = useState(EMPTY_FORM)
  const [editingId, setEditingId] = useState(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState(null)
  const [successMsg, setSuccessMsg] = useState(null)

  // useCallback para que loadCategories sea estable y pueda usarse en el useEffect
  const loadCategories = useCallback(async () => {
    const res = await window.api.getCategories()
    if (res.success) {
      setTree(res.data)
      setFlatList(flattenTree(res.data))
    }
  }, [])

  // Carga las categorías al montar el componente
  useEffect(() => {
    loadCategories()
  }, [loadCategories])

  /**
   * Aplana el árbol de categorías para usarlo en el select de padre.
   * Agrega un prefijo de indentación para indicar la jerarquía visualmente.
   */
  function flattenTree(nodes, depth = 0) {
    const result = []
    for (const node of nodes) {
      result.push({ id: node.id, name: `${'— '.repeat(depth)}${node.name}` })
      if (node.children?.length) {
        result.push(...flattenTree(node.children, depth + 1))
      }
    }
    return result
  }

  function handleChange(field, value) {
    setForm((f) => ({ ...f, [field]: value }))
    setError(null)
    setSuccessMsg(null)
  }

  function handleEdit(category) {
    setEditingId(category.id)
    setForm({
      name: category.name,
      description: category.description ?? '',
      parent_id: category.parent_id ?? '',
      color: category.color ?? '#6366f1',
      icon: category.icon ?? '📦'
    })
    setError(null)
    setSuccessMsg(null)
  }

  function handleCancelEdit() {
    setEditingId(null)
    setForm(EMPTY_FORM)
    setError(null)
  }

  async function handleDelete(category) {
    setError(null)
    const res = await window.api.deleteCategory({ id: category.id })
    if (res.success) {
      setSuccessMsg(`Categoría "${category.name}" eliminada.`)
      await loadCategories()
    } else {
      setError(res.error)
    }
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setError(null)
    setSuccessMsg(null)

    if (!form.name.trim()) {
      setError('El nombre es requerido.')
      return
    }

    setIsSubmitting(true)

    const payload = {
      name: form.name,
      description: form.description || null,
      parent_id: form.parent_id || null,
      color: form.color,
      icon: form.icon
    }

    const res = editingId
      ? await window.api.updateCategory({ id: editingId, ...payload })
      : await window.api.createCategory(payload)

    setIsSubmitting(false)

    if (res.success) {
      setSuccessMsg(editingId ? 'Categoría actualizada.' : 'Categoría creada.')
      setEditingId(null)
      setForm(EMPTY_FORM)
      await loadCategories()
    } else {
      setError(res.error ?? 'Error al guardar la categoría.')
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* ── Panel izquierdo: árbol de categorías ── */}
      <div className="bg-slate-800/50 border border-slate-700 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-700 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white">Categorías</h3>
          <span className="text-xs text-slate-500">{flatList.length} en total</span>
        </div>

        <div className="p-3">
          {tree.length === 0 ? (
            <p className="text-slate-500 text-sm text-center py-8">
              No hay categorías. Crea la primera.
            </p>
          ) : (
            tree.map((cat) => (
              <CategoryNode
                key={cat.id}
                category={cat}
                depth={0}
                onEdit={handleEdit}
                onDelete={handleDelete}
              />
            ))
          )}
        </div>
      </div>

      {/* ── Panel derecho: formulario ── */}
      <div className="bg-slate-800/50 border border-slate-700 rounded-xl p-6">
        <h3 className="text-sm font-semibold text-white mb-5">
          {editingId ? 'Editar Categoría' : 'Nueva Categoría'}
        </h3>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          {/* Nombre */}
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-slate-400 uppercase tracking-wider">
              Nombre *
            </label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => handleChange('name', e.target.value)}
              placeholder="Ej: Bebidas"
              className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white
                text-sm placeholder-slate-500 focus:outline-none focus:ring-2
                focus:ring-indigo-500 transition-colors"
            />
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
              className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white
                text-sm placeholder-slate-500 focus:outline-none focus:ring-2
                focus:ring-indigo-500 transition-colors"
            />
          </div>

          {/* Categoría padre */}
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-slate-400 uppercase tracking-wider">
              Categoría Padre
            </label>
            <select
              value={form.parent_id}
              onChange={(e) => handleChange('parent_id', e.target.value)}
              className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white
                text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-colors"
            >
              <option value="">— Ninguna (categoría principal)</option>
              {flatList
                .filter((c) => c.id !== editingId) // evita que se seleccione a sí misma
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
          </div>

          {/* Selector de ícono */}
          <div className="flex flex-col gap-2">
            <label className="text-xs font-medium text-slate-400 uppercase tracking-wider">
              Ícono
            </label>
            <div className="flex flex-wrap gap-2">
              {PRESET_ICONS.map((icon) => (
                <button
                  key={icon}
                  type="button"
                  onClick={() => handleChange('icon', icon)}
                  className={`w-9 h-9 rounded-lg text-lg flex items-center justify-center
                    transition-colors border
                    ${
                      form.icon === icon
                        ? 'border-indigo-500 bg-indigo-900/40'
                        : 'border-slate-600 hover:border-slate-400 bg-slate-800'
                    }`}
                >
                  {icon}
                </button>
              ))}
            </div>
          </div>

          {/* Selector de color */}
          <div className="flex flex-col gap-2">
            <label className="text-xs font-medium text-slate-400 uppercase tracking-wider">
              Color
            </label>
            <div className="flex flex-wrap gap-2">
              {PRESET_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => handleChange('color', color)}
                  className={`w-7 h-7 rounded-full transition-transform border-2
                    ${form.color === color ? 'scale-125 border-white' : 'border-transparent'}`}
                  style={{ backgroundColor: color }}
                  title={color}
                />
              ))}
            </div>
          </div>

          {/* Preview */}
          <div className="flex items-center gap-3 p-3 bg-slate-900/50 rounded-lg border border-slate-700">
            <span className="text-2xl">{form.icon}</span>
            <span
              className="w-3 h-3 rounded-full flex-shrink-0"
              style={{ backgroundColor: form.color }}
            />
            <span className="text-white text-sm font-medium">{form.name || 'Vista previa'}</span>
          </div>

          {/* Feedback */}
          {error && <p className="text-sm text-red-400">{error}</p>}
          {successMsg && <p className="text-sm text-emerald-400">{successMsg}</p>}

          {/* Botones */}
          <div className="flex gap-3 pt-1">
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex-1 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white
                text-sm font-semibold transition-colors disabled:opacity-50"
            >
              {isSubmitting ? 'Guardando...' : editingId ? 'Actualizar' : 'Crear'}
            </button>
            {editingId && (
              <button
                type="button"
                onClick={handleCancelEdit}
                className="px-4 py-2 rounded-lg border border-slate-600 text-slate-300
                  text-sm hover:bg-slate-700 transition-colors"
              >
                Cancelar
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  )
}
