import { useState, useEffect, useCallback } from 'react'
import PropTypes from 'prop-types'
import Pagination from '../ui/Pagination'

const PRESET_COLORS = [
  '#6366f1',
  '#8b5cf6',
  '#ec4899',
  '#ef4444',
  '#f97316',
  '#eab308',
  '#22c55e',
  '#14b8a6',
  '#3b82f6',
  '#64748b'
]

const PRESET_ICONS = ['📦', '🛒', '🍎', '🥩', '🧴', '👕', '💊', '🔧', '📱', '🏠']

const EMPTY_FORM = { name: '', description: '', parent_id: '', color: '#6366f1', icon: '📦' }

const DEFAULT_CATEGORIES = [
  'Alimentos y Bebidas',
  'Electrónicos',
  'Ropa y Accesorios',
  'Salud y Belleza',
  'Hogar',
  'Deportes',
  'Juguetes y Ocio',
  'Servicios',
  'Otros'
]

// ─── Nodo del árbol ───────────────────────────────────────────────────────────

function CategoryNode({ category, depth, onEdit, onDelete, onAddChild }) {
  const [expanded, setExpanded] = useState(true)
  const hasChildren = category.children?.length > 0

  // Indicador visual de nivel: barra de color a la izquierda
  const depthColors = ['border-indigo-500', 'border-violet-500', 'border-teal-500']
  const depthBorder = depth > 0 ? depthColors[(depth - 1) % depthColors.length] : ''

  return (
    <div className={depth > 0 ? `ml-5 border-l-2 ${depthBorder} pl-3` : ''}>
      <div
        className="flex items-center justify-between py-1.5 px-2 rounded-lg
        hover:bg-slate-700/40 transition-colors group"
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {/* Toggle de expansión */}
          <button
            onClick={() => setExpanded((v) => !v)}
            className={`w-4 text-xs flex-shrink-0 transition-colors
              ${hasChildren ? 'text-slate-400 hover:text-white' : 'text-transparent cursor-default'}`}
          >
            {expanded ? '▾' : '▸'}
          </button>

          {/* Ícono y punto de color */}
          <span className="text-base leading-none flex-shrink-0">{category.icon}</span>
          <span
            className="w-2 h-2 rounded-full flex-shrink-0"
            style={{ backgroundColor: category.color }}
          />

          {/* Nombre */}
          <span className="text-white text-sm font-medium truncate">{category.name}</span>

          {/* Badge de nivel */}
          <span className="text-slate-600 text-xs flex-shrink-0">
            {depth === 0 ? 'Categoría' : depth === 1 ? 'Subcategoría' : 'Sección'}
          </span>
        </div>

        {/* Acciones — visibles al hover */}
        <div
          className="flex items-center gap-1 opacity-0 group-hover:opacity-100
          transition-opacity flex-shrink-0"
        >
          {/* Botón (+) para agregar hijo con UN clic */}
          {depth < 2 && (
            <button
              onClick={() => onAddChild(category)}
              title={`Agregar ${depth === 0 ? 'subcategoría' : 'sección'} dentro de "${category.name}"`}
              className="w-6 h-6 rounded flex items-center justify-center text-emerald-400
                hover:bg-emerald-900/40 hover:text-emerald-300 transition-colors text-sm font-bold"
            >
              +
            </button>
          )}
          <button
            onClick={() => onEdit(category)}
            className="px-2 py-0.5 text-xs text-slate-300 hover:text-white
              hover:bg-slate-600 rounded transition-colors"
          >
            Editar
          </button>
          <button
            onClick={() => onDelete(category)}
            className="px-2 py-0.5 text-xs text-red-400 hover:text-red-300
              hover:bg-red-900/30 rounded transition-colors"
          >
            ✕
          </button>
        </div>
      </div>

      {/* Hijos anidados */}
      {hasChildren && expanded && (
        <div>
          {category.children.map((child) => (
            <CategoryNode
              key={child.id}
              category={child}
              depth={depth + 1}
              onEdit={onEdit}
              onDelete={onDelete}
              onAddChild={onAddChild}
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
  onDelete: PropTypes.func.isRequired,
  onAddChild: PropTypes.func.isRequired
}

// ─── Formulario modal ─────────────────────────────────────────────────────────

function CategoryForm({
  form,
  editingId,
  flatList,
  onChange,
  onSubmit,
  onCancel,
  isSubmitting,
  error,
  successMsg
}) {
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      {/* Nombre */}
      <div className="flex flex-col gap-1">
        <label className="text-xs font-medium text-slate-400 uppercase tracking-wider">
          Nombre *
        </label>
        <input
          type="text"
          value={form.name}
          onChange={(e) => onChange('name', e.target.value)}
          placeholder="Ej: Harinas"
          autoFocus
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
          onChange={(e) => onChange('description', e.target.value)}
          placeholder="Opcional"
          className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white
            text-sm placeholder-slate-500 focus:outline-none focus:ring-2
            focus:ring-indigo-500 transition-colors"
        />
      </div>

      {/* Selector de padre con búsqueda */}
      <div className="flex flex-col gap-1">
        <label className="text-xs font-medium text-slate-400 uppercase tracking-wider">
          Categoría Padre
        </label>
        <select
          value={form.parent_id}
          onChange={(e) => onChange('parent_id', e.target.value)}
          className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white
            text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-colors"
        >
          <option value="">— Ninguna (categoría raíz)</option>
          {flatList
            .filter((c) => c.id !== editingId && c.depth < 2)
            .map((c) => (
              <option key={c.id} value={c.id}>
                {'  '.repeat(c.depth)}
                {c.depth > 0 ? '└ ' : ''}
                {c.name}
                {c.depth === 0 ? ' (Categoría)' : ' (Subcategoría)'}
              </option>
            ))}
        </select>
        <p className="text-xs text-slate-500">
          Máximo 3 niveles: Categoría › Subcategoría › Sección
        </p>
      </div>

      {/* Ícono */}
      <div className="flex flex-col gap-2">
        <label className="text-xs font-medium text-slate-400 uppercase tracking-wider">Ícono</label>
        <div className="flex flex-wrap gap-2">
          {PRESET_ICONS.map((icon) => (
            <button
              key={icon}
              type="button"
              onClick={() => onChange('icon', icon)}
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

      {/* Color */}
      <div className="flex flex-col gap-2">
        <label className="text-xs font-medium text-slate-400 uppercase tracking-wider">Color</label>
        <div className="flex flex-wrap gap-2">
          {PRESET_COLORS.map((color) => (
            <button
              key={color}
              type="button"
              onClick={() => onChange('color', color)}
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

      {error && <p className="text-sm text-red-400">{error}</p>}
      {successMsg && <p className="text-sm text-emerald-400">{successMsg}</p>}

      <div className="flex gap-3 pt-1">
        <button
          type="submit"
          disabled={isSubmitting}
          className="flex-1 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white
            text-sm font-semibold transition-colors disabled:opacity-50"
        >
          {isSubmitting ? 'Guardando...' : editingId ? 'Actualizar' : 'Crear'}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 rounded-lg border border-slate-600 text-slate-300
            text-sm hover:bg-slate-700 transition-colors"
        >
          Cancelar
        </button>
      </div>
    </form>
  )
}

CategoryForm.propTypes = {
  form: PropTypes.object.isRequired,
  editingId: PropTypes.string,
  flatList: PropTypes.array.isRequired,
  onChange: PropTypes.func.isRequired,
  onSubmit: PropTypes.func.isRequired,
  onCancel: PropTypes.func.isRequired,
  isSubmitting: PropTypes.bool.isRequired,
  error: PropTypes.string,
  successMsg: PropTypes.string
}

// ─── Componente principal ─────────────────────────────────────────────────────

export default function CategoryManager() {
  const [tree, setTree] = useState([])
  const [flatList, setFlatList] = useState([])
  const [meta, setMeta] = useState({ totalCount: 0, page: 1, pageSize: 10, totalPages: 1 })
  const [pageSize, setPageSize] = useState(10)
  const [searchInput, setSearchInput] = useState('')
  const [activeSearch, setActiveSearch] = useState('')
  const [form, setForm] = useState(EMPTY_FORM)
  const [editingId, setEditingId] = useState(null)
  const [showForm, setShowForm] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState(null)
  const [successMsg, setSuccessMsg] = useState(null)
  const [deleteError, setDeleteError] = useState(null)
  const [showBulkModal, setShowBulkModal] = useState(false)
  const [bulkText, setBulkText] = useState('')
  const [bulkSubmitting, setBulkSubmitting] = useState(false)
  const [bulkError, setBulkError] = useState(null)
  const [bulkSuccess, setBulkSuccess] = useState(null)

  const loadCategories = useCallback(
    async (page = 1, search = activeSearch, size = pageSize) => {
      const payload = search ? { search } : { page, pageSize: size }

      const res = await window.api.getCategories(payload)
      if (res.success) {
        setTree(res.data)
        setFlatList(flattenTree(res.data))
        if (res.meta) setMeta(res.meta)
      }
    },
    [activeSearch, pageSize]
  )

  useEffect(() => {
    loadCategories(1)
  }, [loadCategories])

  function handleSearchSubmit(e) {
    e.preventDefault()
    setActiveSearch(searchInput)
    loadCategories(1, searchInput, pageSize)
  }

  function handleClearSearch() {
    setSearchInput('')
    setActiveSearch('')
    loadCategories(1, '', pageSize)
  }

  function handlePageSizeChange(newSize) {
    setPageSize(newSize)
    loadCategories(1, activeSearch, newSize)
  }

  useEffect(() => {
    loadCategories(1)
  }, [loadCategories])

  /**
   * Aplana el árbol preservando la profundidad de cada nodo
   * para usarla en el selector de padre y en las validaciones del frontend.
   */
  function flattenTree(nodes, depth = 0) {
    const result = []
    for (const node of nodes) {
      result.push({ id: node.id, name: node.name, depth })
      if (node.children?.length) result.push(...flattenTree(node.children, depth + 1))
    }
    return result
  }

  function handleChange(field, value) {
    setForm((f) => ({ ...f, [field]: value }))
    setError(null)
    setSuccessMsg(null)
  }

  // Abre el formulario para crear una categoría raíz
  function handleNewRoot() {
    setEditingId(null)
    setForm(EMPTY_FORM)
    setError(null)
    setSuccessMsg(null)
    setShowForm(true)
  }

  // Abre el formulario con el parent_id ya preseleccionado — UN solo clic
  function handleAddChild(parentCategory) {
    setEditingId(null)
    setForm({ ...EMPTY_FORM, parent_id: parentCategory.id })
    setError(null)
    setSuccessMsg(null)
    setShowForm(true)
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
    setShowForm(true)
  }

  function handleCancel() {
    setShowForm(false)
    setEditingId(null)
    setForm(EMPTY_FORM)
    setError(null)
  }

  async function handleDelete(category) {
    setDeleteError(null)
    const res = await window.api.deleteCategory({ id: category.id })
    if (res.success) {
      await loadCategories()
    } else {
      setDeleteError(res.error)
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
      setShowForm(false)
      await loadCategories()
    } else {
      setError(res.error ?? 'Error al guardar la categoría.')
    }
  }

  function handleOpenBulk() {
    setBulkText('')
    setBulkError(null)
    setBulkSuccess(null)
    setShowBulkModal(true)
  }

  async function handleLoadDefaults() {
    setError(null)
    setSuccessMsg(null)
    setDeleteError(null)
    const categories = DEFAULT_CATEGORIES.map((name) => ({ name }))
    const res = await window.api.bulkCreateCategories({ categories })
    if (res.success) {
      setSuccessMsg(`${res.data.length} categorías creadas.`)
      await loadCategories()
    } else {
      setError(res.error ?? 'Error al cargar categorías por defecto.')
    }
  }

  async function handleBulkSubmit(e) {
    e.preventDefault()
    setBulkError(null)
    setBulkSuccess(null)

    const lines = bulkText
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0)

    if (lines.length === 0) {
      setBulkError('Ingrese al menos un nombre de categoría.')
      return
    }

    setBulkSubmitting(true)
    const categories = lines.map((name) => ({ name }))
    const res = await window.api.bulkCreateCategories({ categories })
    setBulkSubmitting(false)

    if (res.success) {
      setBulkSuccess(`${res.data.length} categorías creadas.`)
      setBulkText('')
      await loadCategories()
    } else {
      setBulkError(res.error ?? 'Error al crear categorías.')
    }
  }

  const hasActiveFilters = activeSearch !== ''

  return (
    <div className="max-w-4xl mx-auto flex flex-col gap-4">
      {/* Cabecera */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-white">Categorías de Inventario</h2>
          <p className="text-slate-400 text-xs mt-0.5">
            Jerarquía: Categoría › Subcategoría › Sección (máx. 3 niveles)
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleLoadDefaults}
            className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white
              text-sm font-semibold transition-colors"
          >
            Cargar por defecto
          </button>
          <button
            onClick={handleOpenBulk}
            className="px-4 py-2 rounded-lg bg-slate-600 hover:bg-slate-500 text-white
              text-sm font-semibold transition-colors"
          >
            Carga rápida
          </button>
          <button
            onClick={handleNewRoot}
            className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white
              text-sm font-semibold transition-colors flex items-center gap-2"
          >
            <span className="text-lg leading-none">+</span> Nueva Categoría
          </button>
        </div>
      </div>

      {/* Error de borrado */}
      {deleteError && (
        <div className="p-3 bg-red-900/30 border border-red-700 rounded-lg">
          <p className="text-sm text-red-300">{deleteError}</p>
        </div>
      )}

      <div className={`grid gap-4 ${showForm ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'}`}>
        {/* Panel del árbol */}
        <div className="bg-slate-800/50 border border-slate-700 rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-700 flex items-center justify-between">
            <span className="text-sm font-semibold text-white">Árbol de categorías</span>
            <span className="text-xs text-slate-500">{meta.totalCount} categorías raíz</span>
          </div>

          {/* Barra de búsqueda */}
          <form
            onSubmit={handleSearchSubmit}
            className="px-4 py-3 border-b border-slate-700 flex gap-2"
          >
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Buscar categoría por nombre..."
              className="flex-1 bg-slate-800 border border-slate-600 rounded-lg px-3 py-2
                text-white text-sm placeholder-slate-500 focus:outline-none
                focus:ring-2 focus:ring-indigo-500 transition-colors"
            />
            <button
              type="submit"
              className="px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors"
            >
              Buscar
            </button>
            {activeSearch && (
              <button
                type="button"
                onClick={handleClearSearch}
                className="px-3 py-2 rounded-lg border border-slate-600 text-slate-400 text-xs hover:bg-slate-700 transition-colors"
              >
                Limpiar
              </button>
            )}
          </form>

          <div className="p-3 min-h-[200px]">
            {tree.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 gap-3">
                <span className="text-4xl">📦</span>
                <p className="text-slate-500 text-sm">
                  {activeSearch ? 'Sin resultados para esa búsqueda.' : 'Sin categorías aún.'}
                </p>
                {!activeSearch && (
                  <button
                    onClick={handleNewRoot}
                    className="text-indigo-400 hover:text-indigo-300 text-sm underline"
                  >
                    Crear la primera
                  </button>
                )}
              </div>
            ) : (
              tree.map((cat) => (
                <CategoryNode
                  key={cat.id}
                  category={cat}
                  depth={0}
                  onEdit={handleEdit}
                  onDelete={handleDelete}
                  onAddChild={handleAddChild}
                />
              ))
            )}
          </div>

          {/* Paginación — solo visible cuando no hay búsqueda activa */}
          {!activeSearch && (
            <Pagination
              page={meta.page}
              totalPages={meta.totalPages}
              totalCount={meta.totalCount}
              pageSize={meta.pageSize}
              onPageChange={(page) => loadCategories(page, '', pageSize)}
              onPageSizeChange={handlePageSizeChange}
            />
          )}
        </div>

        {/* Panel del formulario — solo visible cuando showForm = true */}
        {showForm && (
          <div className="bg-slate-800/50 border border-slate-700 rounded-xl p-5">
            <h3 className="text-sm font-semibold text-white mb-4">
              {editingId
                ? 'Editar Categoría'
                : form.parent_id
                  ? `Nueva subcategoría en "${flatList.find((c) => c.id === form.parent_id)?.name ?? ''}"`
                  : 'Nueva Categoría Raíz'}
            </h3>
            <CategoryForm
              form={form}
              editingId={editingId}
              flatList={flatList}
              onChange={handleChange}
              onSubmit={handleSubmit}
              onCancel={handleCancel}
              isSubmitting={isSubmitting}
              error={error}
              successMsg={successMsg}
            />
          </div>
        )}
      </div>

      {/* Modal de carga rápida */}
      {showBulkModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
          <div className="bg-slate-800 border border-slate-700 rounded-xl p-6 w-full max-w-lg mx-4 shadow-2xl">
            <h3 className="text-lg font-semibold text-white mb-1">Carga rápida de categorías</h3>
            <p className="text-xs text-slate-400 mb-4">
              Escriba un nombre por línea. Se crearán como categorías raíz.
            </p>

            <form onSubmit={handleBulkSubmit}>
              <textarea
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                placeholder={`Alimentos y Bebidas\nElectrónicos\nRopa y Accesorios\n...`}
                rows={8}
                className="w-full bg-slate-900 border border-slate-600 rounded-lg px-3 py-2
                  text-white text-sm placeholder-slate-500 focus:outline-none
                  focus:ring-2 focus:ring-indigo-500 transition-colors resize-none"
              />

              {bulkError && (
                <p className="mt-2 text-sm text-red-400">{bulkError}</p>
              )}
              {bulkSuccess && (
                <p className="mt-2 text-sm text-emerald-400">{bulkSuccess}</p>
              )}

              <div className="flex justify-end gap-2 mt-4">
                <button
                  type="button"
                  onClick={() => setShowBulkModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-600 text-slate-300
                    text-sm hover:bg-slate-700 transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={bulkSubmitting}
                  className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500
                    text-white text-sm font-semibold transition-colors
                    disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {bulkSubmitting ? 'Creando…' : 'Crear categorías'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
