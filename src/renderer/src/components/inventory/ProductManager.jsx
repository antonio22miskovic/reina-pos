import { useState, useEffect, useCallback, useRef } from "react"
import PropTypes from "prop-types"
import { useAppStore } from "../../store/appStore"
import { formatUSD, formatVES, toVES } from "../../utils/currency"
import { parseExcelFile, downloadTemplate } from "../../utils/excelImport"
import ImportPreviewModal from "./ImportPreviewModal"
import WebCatalogModal from "./WebCatalogModal"
import StockAdjustmentModal from "./StockAdjustmentModal"
import Pagination from "../ui/Pagination"
import ImageZoom from "../ImageZoom"
import CategoryCombobox from "../ui/CategoryCombobox"

const PAGE_SIZE = 10

const UNIT_TYPES = [
  { value: "unit", label: "Unidad" },
  { value: "kg", label: "Kilogramo (Kg)" },
  { value: "lt", label: "Litro (Lt)" }
]

// Task 24: Tipos de IVA
const TAX_TYPES = [
  { value: "G", label: "General (16%)" },
  { value: "R", label: "Reducida (8%)" },
  { value: "E", label: "Exento (0%)" },
  { value: "A", label: "Adicional (31%)" }
]

const EMPTY_FORM = {
  category_id: "", barcode: "", name: "", description: "",
  unit_type: "unit", price_usd: "", stock: "", min_stock: "5",
  status: "active", is_combo: false, is_weighable: false, 
  tax_type: "G", // Task 24: Tipo de IVA por defecto
  components: [],
  // Task 28: Nuevos campos para identificación visual y almacén
  image_path: "",
  imageData: "", // Base64 de la imagen para preview/upload
  use_case: "",
  warehouse_location: "",
  search_tags: ""
}

const EMPTY_FILTERS = {
  name: "", category_id: "", unit_type: "", price_min: "", price_max: "",
  low_stock: false, has_offer: false, status: ""
}

function flattenCategoryTree(nodes, depth = 0) {
  const result = []
  for (const node of nodes) {
    result.push({ id: node.id, name: node.name, depth })
    if (node.children?.length) result.push(...flattenCategoryTree(node.children, depth + 1))
  }
  return result
}

export function StockBadge({ stock, minStock = 5, isCombo = false }) {
  if (isCombo) return <span className="text-indigo-400 text-xs font-medium">Dinamico</span>
  if (stock === 0) return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-red-900/50 text-red-300 border border-red-700">Agotado</span>
  if (stock <= minStock) return <span className="inline-flex items-center gap-1 text-amber-400 font-semibold text-sm">! {stock}</span>
  return <span className="text-white text-sm">{stock}</span>
}
StockBadge.propTypes = { stock: PropTypes.number.isRequired, minStock: PropTypes.number, isCombo: PropTypes.bool }

function BundleComponentSelector({ components, allProducts, onChange }) {
  const [search, setSearch] = useState("")
  const available = allProducts.filter(p => !p.is_combo && p.name.toLowerCase().includes(search.toLowerCase()) && !components.find(c => c.product_id === p.id))
  function addComponent(product) { onChange([...components, { product_id: product.id, product_name: product.name, quantity: 1 }]); setSearch("") }
  function updateQuantity(productId, qty) { onChange(components.map(c => c.product_id === productId ? { ...c, quantity: parseFloat(qty) || 1 } : c)) }
  function removeComponent(productId) { onChange(components.filter(c => c.product_id !== productId)) }
  return (
    <div className="flex flex-col gap-2">
      <label className="text-xs font-medium text-slate-400 uppercase tracking-wider">Productos Integrantes *</label>
      {components.length > 0 && <div className="flex flex-col gap-1">{components.map(comp => (<div key={comp.product_id} className="flex items-center gap-2 bg-slate-900/50 border border-slate-700 rounded-lg px-3 py-2"><span className="text-white text-sm flex-1 truncate">{comp.product_name}</span><input type="number" min="0.01" step="0.01" value={comp.quantity} onChange={e => updateQuantity(comp.product_id, e.target.value)} className="w-16 bg-slate-800 border border-slate-600 rounded px-2 py-1 text-white text-xs text-center focus:outline-none" /><span className="text-slate-500 text-xs">uds</span><button type="button" onClick={() => removeComponent(comp.product_id)} className="text-red-400 hover:text-red-300 text-xs ml-1">x</button></div>))}</div>}
      <div className="relative">
        <input type="text" value={search} onChange={e => setSearch(e.target.value)} placeholder="Buscar producto para agregar..." className="w-full bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500" />
        {search && available.length > 0 && <div className="absolute z-10 top-full left-0 right-0 mt-1 bg-slate-800 border border-slate-600 rounded-lg shadow-xl max-h-40 overflow-y-auto">{available.slice(0, 8).map(p => (<button key={p.id} type="button" onClick={() => addComponent(p)} className="w-full text-left px-3 py-2 text-sm text-white hover:bg-slate-700 flex items-center justify-between"><span>{p.name}</span><span className="text-slate-400 text-xs font-mono">{formatUSD(p.price_usd)}</span></button>))}</div>}
        {search && available.length === 0 && <p className="text-xs text-slate-500 mt-1">Sin resultados.</p>}
      </div>
    </div>
  )
}
BundleComponentSelector.propTypes = { components: PropTypes.array.isRequired, allProducts: PropTypes.array.isRequired, onChange: PropTypes.func.isRequired }
export default function ProductManager() {
  const currentRate = useAppStore(s => s.currentRate)
  const currentUser = useAppStore(s => s.currentUser)
  const setOfferProduct = useAppStore(s => s.setOfferProduct)
  const setDashboardSection = useAppStore(s => s.setDashboardSection)

  const [products, setProducts] = useState([])
  const [categories, setCategories] = useState([])
  const [meta, setMeta] = useState({ totalCount: 0, page: 1, pageSize: PAGE_SIZE, totalPages: 1 })
  const [pageSize, setPageSize] = useState(PAGE_SIZE)
  const [filters, setFilters] = useState(EMPTY_FILTERS)
  const [activeFilters, setActiveFilters] = useState(EMPTY_FILTERS)
  const [form, setForm] = useState(EMPTY_FORM)
  const [editingId, setEditingId] = useState(null)
  const [showForm, setShowForm] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState(null)
  const [deleteError, setDeleteError] = useState(null)
  const [importRows, setImportRows] = useState(null)
  const [showWebCatalog, setShowWebCatalog] = useState(false)
  const [importResult, setImportResult] = useState(null)
  const [adjustingProduct, setAdjustingProduct] = useState(null)
  const [quickStockId, setQuickStockId] = useState(null)
  const [quickStockValue, setQuickStockValue] = useState("")
  const [quickStockSaving, setQuickStockSaving] = useState(false)
  const nameRef = useRef(null)
  const minStockRef = useRef(null)
  const barcodeDebounceRef = useRef(null)
  const [duplicateProduct, setDuplicateProduct] = useState(null)
  const [barcodeChecking, setBarcodeChecking] = useState(false)
  const fileInputRef = useRef(null)
  
  // Task 28: Estado para previsualización de imagen
  const [imagePreview, setImagePreview] = useState("")
  // Estado para zoom de imagen
  const [zoomOpen, setZoomOpen] = useState(false)

  const loadData = useCallback(async (page = 1, filtersToApply = activeFilters, size = pageSize) => {
    const payload = {
      page,
      pageSize: size,
      filters: {
        name: filtersToApply.name || undefined,
        category_id: filtersToApply.category_id || undefined,
        unit_type: filtersToApply.unit_type || undefined,
        price_min: filtersToApply.price_min !== "" ? parseFloat(filtersToApply.price_min) : undefined,
        price_max: filtersToApply.price_max !== "" ? parseFloat(filtersToApply.price_max) : undefined,
        low_stock: filtersToApply.low_stock || undefined,
        has_offer: filtersToApply.has_offer || undefined,
        status: filtersToApply.status || undefined
      }
    }
    const [prodRes, catRes] = await Promise.all([
      window.api.getProducts(payload),
      window.api.getCategories()
    ])
    if (prodRes.success) {
      setProducts(prodRes.data)
      if (prodRes.meta) setMeta(prodRes.meta)
    }
    if (catRes.success) setCategories(flattenCategoryTree(catRes.data))
  }, [activeFilters])

  useEffect(() => { loadData(1) }, [loadData])

  function handleFilterChange(field, value) {
    setFilters(f => ({ ...f, [field]: value }))
  }

  function handleApplyFilters(e) {
    e.preventDefault()
    setActiveFilters(filters)
    loadData(1, filters, pageSize)
  }

  function handleClearFilters() {
    setFilters(EMPTY_FILTERS)
    setActiveFilters(EMPTY_FILTERS)
    loadData(1, EMPTY_FILTERS, pageSize)
  }

  function handlePageSizeChange(newSize) {
    setPageSize(newSize)
    loadData(1, activeFilters, newSize)
  }

  function checkBarcodeDebounced(barcode) {
    clearTimeout(barcodeDebounceRef.current)
    setDuplicateProduct(null)
    if (!barcode.trim()) return
    barcodeDebounceRef.current = setTimeout(async () => {
      setBarcodeChecking(true)
      const res = await window.api.getProductByBarcode({ barcode })
      setBarcodeChecking(false)
      if (res.success && res.data) { if (editingId && res.data.id === editingId) return; setDuplicateProduct(res.data) }
    }, 300)
  }

  function handleChange(field, value) { setForm(f => ({ ...f, [field]: value })); setError(null); if (field === "barcode") checkBarcodeDebounced(value) }
  
  // Task 28: Maneja la selección de imagen y convierte a base64 para preview
  function handleImageSelect(file) {
    if (!file) return
    
    // Validar tipo de archivo
    if (!file.type.startsWith('image/')) {
      setError("Por favor selecciona un archivo de imagen válido.")
      return
    }
    
    // Validar tamaño máximo (5MB)
    if (file.size > 5 * 1024 * 1024) {
      setError("La imagen no debe superar los 5MB.")
      return
    }
    
    const reader = new FileReader()
    reader.onload = (e) => {
      const base64 = e.target.result
      setImagePreview(base64)
      setForm(f => ({ ...f, imageData: base64 }))
      setError(null)
    }
    reader.onerror = () => {
      setError("Error al leer la imagen.")
    }
    reader.readAsDataURL(file)
  }

  function handleBarcodeKeyDown(e) { if (e.key === "Enter") { e.preventDefault(); if (duplicateProduct) return; nameRef.current?.focus() } }
  function handleNew() { setEditingId(null); setForm(EMPTY_FORM); setDuplicateProduct(null); setError(null); setImagePreview(""); setShowForm(true) }
  function handleEdit(product) { 
    setEditingId(product.id); 
    setForm({ 
      category_id: product.category_id, 
      barcode: product.barcode ?? "", 
      name: product.name, 
      description: product.description ?? "", 
      unit_type: product.unit_type, 
      price_usd: String(product.price_usd), 
      stock: String(product.stock), 
      min_stock: String(product.min_stock ?? 5), 
      status: product.status ?? "active", 
      is_combo: Boolean(product.is_combo), 
      is_weighable: Boolean(product.is_weighable), 
      tax_type: product.tax_type || "G", 
      components: [],
      // Task 28: Cargar nuevos campos
      image_path: product.image_path ?? "",
      imageData: "", // Base64 vacío - se mantiene la imagen existente
      use_case: product.use_case ?? "",
      warehouse_location: product.warehouse_location ?? "",
      search_tags: product.search_tags ?? ""
    }); 
    
    // Task 28: Cargar preview de imagen existente si hay ruta
    if (product.image_path) {
      console.log('[DEBUG] handleEdit - product.image_path:', product.image_path)
      // Función auxiliar para cargar la imagen
      const loadImagePreview = async () => {
        try {
          console.log('[DEBUG] Llamando getProductImage...')
          const res = await window.api.getProductImage({ imagePath: product.image_path })
          console.log('[DEBUG] getProductImage result:', res)
          
          if (res.success && res.data && res.data.dataUrl) {
            setImagePreview(res.data.dataUrl)
          } else if (res.exists === false) {
            console.error('[DEBUG] La imagen no existe en el servidor')
            setImagePreview("")
          } else {
            console.error('[DEBUG] Error al cargar imagen:', res.error)
            setImagePreview("")
          }
        } catch (err) {
          console.error('[DEBUG] Error loading image:', err)
          setImagePreview("")
        }
      }
      loadImagePreview()
    } else {
      console.log('[DEBUG] handleEdit - product.image_path está vacío')
      setImagePreview("")
    }
    setDuplicateProduct(null); 
    setError(null); 
    setShowForm(true) 
  }
  function handleEditDuplicate() { if (duplicateProduct) handleEdit(duplicateProduct) }
  function handleCancel() { setShowForm(false); setEditingId(null); setForm(EMPTY_FORM); setDuplicateProduct(null); setError(null); setImagePreview("") }
  async function handleDelete(product) { setDeleteError(null); const res = await window.api.deleteProduct({ id: product.id }); if (res.success) await loadData(meta.page); else setDeleteError(res.error) }

  async function handleSubmit(e) {
    e.preventDefault(); setError(null)
    if (duplicateProduct && !editingId) { setError("Este codigo de barras ya esta registrado."); return }
    
    // Task 28: Preparar el payload con los nuevos campos
    let imagePath = form.image_path || null
    
    // Si hay imagen nueva en base64, subirla primero
    if (form.imageData && form.imageData.startsWith('data:image/')) {
      setIsSubmitting(true)
      
      // Si es edición, usar el ID existente; si es nuevo, primero generamos el ID
      // Nota: El ID real se genera en el backend al crear el producto
      // Usamos un ID temporal que luego se reemplazará
      const tempId = editingId || `temp_${Date.now()}`
      const mimeType = form.imageData.match(/^data:([^;]+);/)?.[1] || 'image/jpeg'
      
      const uploadRes = await window.api.uploadProductImage({
        productId: tempId,
        imageData: form.imageData,
        mimeType
      })
      
      if (uploadRes.success) {
        // Extraer la ruta relativa (product-images/filename.ext)
        imagePath = uploadRes.data.imagePath
        // NOTA: La imagen se guarda con el ID temporal, pero el backend
        // necesita renombrarla después de crear el producto con su ID real
        // Por ahora, guardamos la referencia temporal
      } else {
        setIsSubmitting(false)
        setError("Error al subir la imagen: " + uploadRes.error)
        return
      }
    }
    
    const payload = { 
      ...(editingId ? { id: editingId } : {}), 
      category_id: form.category_id, 
      barcode: form.barcode || null, 
      name: form.name, 
      description: form.description || null, 
      unit_type: form.unit_type, 
      price_usd: parseFloat(form.price_usd) || 0, 
      stock: form.is_combo ? 0 : parseFloat(form.stock) || 0, 
      min_stock: parseFloat(form.min_stock) || 5, 
      status: form.status, 
      is_combo: form.is_combo, 
      is_weighable: form.is_weighable, 
      tax_type: form.tax_type, 
      components: form.is_combo ? form.components : [],
      // Task 28: Nuevos campos
      image_path: imagePath,
      use_case: form.use_case || null,
      warehouse_location: form.warehouse_location || null,
      search_tags: form.search_tags || null
    }
    
    setIsSubmitting(true)
    const res = await window.api.saveProduct(payload)
    setIsSubmitting(false)
    if (res.success) { 
      setShowForm(false); 
      setEditingId(null); 
      setForm(EMPTY_FORM); 
      setDuplicateProduct(null); 
      setImagePreview("")
      await loadData(meta.page) 
    } else { 
      setError(res.error ?? "Error al guardar.") 
    }
  }

  async function handleFileSelected(e) {
    const file = e.target.files?.[0]; if (!file) return; e.target.value = ""
    try { const rows = await parseExcelFile(file); setImportRows(rows) } catch (err) { setDeleteError(err.message) }
  }

  async function handleConfirmImport(selectedRows) {
    const res = await window.api.importExcel(selectedRows); setImportRows(null)
    if (res.success) { setImportResult("Importados: " + res.data.inserted + " - Omitidos: " + res.data.skipped); await loadData(1) } else { setDeleteError(res.error) }
  }

  async function handleWebImport(rows) {
    const res = await window.api.importExcel(rows); setShowWebCatalog(false)
    if (res.success) { setImportResult("Importados: " + res.data.inserted + " - Omitidos: " + res.data.skipped); await loadData(1) } else { setDeleteError(res.error) }
  }

  async function handleQuickStockSave(product) {
    const newStock = parseFloat(quickStockValue)
    if (isNaN(newStock) || newStock < 0) return
    setQuickStockSaving(true)
    const res = await window.api.quickUpdateStock({ productId: product.id, newStock, userId: currentUser.id, notes: "Ajuste rapido desde tabla" })
    setQuickStockSaving(false)
    if (res.success) { setQuickStockId(null); setQuickStockValue(""); await loadData(meta.page) } else { setDeleteError(res.error) }
  }

  // Navega a la sección de ofertas con el producto seleccionado
  function navigateToOffers(product) {
    setOfferProduct(product)
    setDashboardSection('offers')
  }

  const priceUsdNum = parseFloat(form.price_usd) || 0
  const priceBs = toVES(priceUsdNum, currentRate.rate)
  const lowStockCount = products.filter(p => p.is_low_stock).length
  const hasActiveFilters = Object.values(activeFilters).some(v => v !== "" && v !== false)

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-xl font-bold text-white">Productos</h2>
          {lowStockCount > 0 && <p className="text-amber-400 text-xs mt-0.5">! {lowStockCount} producto{lowStockCount > 1 ? "s" : ""} con stock bajo</p>}
        </div>
        <div className="flex gap-2 flex-wrap">
          <button onClick={handleNew} className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold transition-colors flex items-center gap-2"><span className="text-lg leading-none">+</span> Nuevo</button>
          <input ref={fileInputRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={handleFileSelected} />
          <button onClick={() => fileInputRef.current?.click()} className="px-3 py-1.5 rounded-lg border border-slate-600 text-slate-300 text-xs hover:bg-slate-700 transition-colors">Importar Excel</button>
          <button onClick={() => setShowWebCatalog(true)} className="px-3 py-1.5 rounded-lg border border-slate-600 text-slate-300 text-xs hover:bg-slate-700 transition-colors">Catalogo Web</button>
          <button onClick={downloadTemplate} className="px-3 py-1.5 rounded-lg border border-slate-600 text-slate-300 text-xs hover:bg-slate-700 transition-colors">Plantilla CSV</button>
        </div>
      </div>

      {deleteError && <div className="p-3 bg-red-900/30 border border-red-700 rounded-lg"><p className="text-sm text-red-300">{deleteError}</p></div>}
      {importResult && <div className="p-3 bg-emerald-900/30 border border-emerald-700 rounded-lg flex items-center justify-between"><p className="text-sm text-emerald-300">{importResult}</p><button onClick={() => setImportResult(null)} className="text-emerald-400 hover:text-white text-xs ml-4">x</button></div>}

      {/* Barra de filtros */}
      <form onSubmit={handleApplyFilters} className="bg-slate-800/50 border border-slate-700 rounded-xl p-4">
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-7 gap-3">
          <input type="text" value={filters.name} onChange={e => handleFilterChange("name", e.target.value)} placeholder="Nombre o barcode..." className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white text-xs placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 col-span-2 md:col-span-1" />
          <CategoryCombobox
            categories={categories}
            value={filters.category_id}
            onChange={(value) => handleFilterChange("category_id", value)}
          />
          <select value={filters.unit_type} onChange={e => handleFilterChange("unit_type", e.target.value)} className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500">
            <option value="">Todos los tipos</option>
            <option value="unit">Por Unidad</option>
            <option value="kg">Por Kilogramo (Kg)</option>
            <option value="lt">Por Litro (Lt)</option>
          </select>
          <input type="number" value={filters.price_min} onChange={e => handleFilterChange("price_min", e.target.value)} placeholder="Precio min $" className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white text-xs placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500" />
          <input type="number" value={filters.price_max} onChange={e => handleFilterChange("price_max", e.target.value)} placeholder="Precio max $" className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white text-xs placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500" />
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={filters.low_stock} onChange={e => handleFilterChange("low_stock", e.target.checked)} className="accent-amber-500 w-4 h-4" />
            <span className="text-slate-300 text-xs">Stock bajo</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={filters.has_offer} onChange={e => handleFilterChange("has_offer", e.target.checked)} className="accent-emerald-500 w-4 h-4" />
            <span className="text-slate-300 text-xs">Con oferta</span>
          </label>
          <div className="flex gap-2 col-span-2 md:col-span-1">
            <button type="submit" className="flex-1 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors">Filtrar</button>
            {hasActiveFilters && <button type="button" onClick={handleClearFilters} className="px-3 py-2 rounded-lg border border-slate-600 text-slate-400 text-xs hover:bg-slate-700 transition-colors">Limpiar</button>}
          </div>
        </div>
      </form>

      <div className={`grid gap-4 ${showForm ? "grid-cols-1 xl:grid-cols-2" : "grid-cols-1"}`}>
        <div className="bg-slate-800/50 border border-slate-700 rounded-xl overflow-hidden">
          {products.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 gap-3"><span className="text-4xl">📦</span><p className="text-slate-500 text-sm">{hasActiveFilters ? "Sin resultados para los filtros aplicados." : "Sin productos aun."}</p>{!hasActiveFilters && <button onClick={handleNew} className="text-indigo-400 hover:text-indigo-300 text-sm underline">Crear el primero</button>}</div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="text-slate-400 text-xs uppercase tracking-wider border-b border-slate-700"><th className="px-4 py-3 text-left">Producto</th><th className="px-4 py-3 text-left">Categoria</th><th className="px-4 py-3 text-right">Precio USD</th><th className="px-4 py-3 text-right">Precio Bs</th><th className="px-4 py-3 text-right">Stock</th><th className="px-4 py-3 text-center">Oferta</th><th className="px-4 py-3 text-center">Estado</th><th className="px-4 py-3" /></tr></thead>
                  <tbody>
                    {products.map(p => (
                      <tr key={p.id} className="border-t border-slate-700/50 hover:bg-slate-700/20 transition-colors">
                        <td className="px-4 py-3"><div className="flex items-center gap-2">{Boolean(p.is_combo) && <span className="text-xs px-1.5 py-0.5 rounded bg-indigo-900/50 text-indigo-300 border border-indigo-700 flex-shrink-0">Combo</span>}{Boolean(p.is_weighable) && <span className="text-xs px-1.5 py-0.5 rounded bg-amber-900/50 text-amber-300 border border-amber-700 flex-shrink-0">⚖️ kg</span>}<div><p className="text-white font-medium">{p.name}</p>{p.barcode && <p className="text-slate-500 text-xs font-mono">{p.barcode}</p>}</div></div></td>
                        <td className="px-4 py-3 text-slate-400 text-xs">{p.category_name ?? "—"}</td>
                        <td className="px-4 py-3 text-right font-mono text-white">{formatUSD(p.price_usd)}</td>
                        <td className="px-4 py-3 text-right font-mono text-slate-300 text-xs">{currentRate.rate > 0 ? formatVES(toVES(p.price_usd, currentRate.rate)) : "—"}</td>
                        <td className="px-4 py-3 text-right">
                          {/* Quick Stock: edicion inline si stock <= 0 y no es combo */}
                          {!p.is_combo && p.stock <= 0 && quickStockId === p.id ? (
                            <div className="flex items-center gap-1 justify-end">
                              <input type="number" min="0" step="1" value={quickStockValue} onChange={e => setQuickStockValue(e.target.value)} onKeyDown={e => { if (e.key === "Enter") handleQuickStockSave(p); if (e.key === "Escape") { setQuickStockId(null); setQuickStockValue("") } }} autoFocus className="w-16 bg-slate-800 border border-indigo-500 rounded px-2 py-1 text-white text-xs text-center focus:outline-none" />
                              <button onClick={() => handleQuickStockSave(p)} disabled={quickStockSaving} className="text-emerald-400 hover:text-emerald-300 text-sm disabled:opacity-50" title="Guardar">💾</button>
                              <button onClick={() => { setQuickStockId(null); setQuickStockValue("") }} className="text-slate-500 hover:text-slate-300 text-xs">x</button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1 justify-end group">
                              <StockBadge stock={p.stock} minStock={p.min_stock ?? 5} isCombo={Boolean(p.is_combo)} />
                              {!p.is_combo && p.stock <= 0 && (
                                <button onClick={() => { setQuickStockId(p.id); setQuickStockValue("") }} className="opacity-0 group-hover:opacity-100 text-indigo-400 hover:text-indigo-300 text-xs ml-1 transition-opacity" title="Editar stock rapido">✏️</button>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-center">
                          {p.has_active_offer ? (
                            <div className="flex flex-col items-center gap-0.5">
                              <span className="text-xs font-bold text-amber-400">{p.offer_label}</span>
                              <span className="text-[10px] text-slate-500">${p.final_price?.toFixed(2)}</span>
                            </div>
                          ) : (
                            <button
                              onClick={() => navigateToOffers(p)}
                              className="text-slate-500 hover:text-amber-400 text-xs transition-colors"
                              title="Crear oferta"
                            >
                              + Oferta
                            </button>
                          )}
                        </td>
                        <td className="px-4 py-3 text-center"><span className={"text-xs px-2 py-0.5 rounded-full font-medium " + (p.status === "active" ? "bg-emerald-900/40 text-emerald-400" : "bg-slate-700 text-slate-400")}>{p.status === "active" ? "Activo" : "Inactivo"}</span></td>
                        <td className="px-4 py-3"><div className="flex gap-1 justify-end"><button onClick={() => handleEdit(p)} className="px-2 py-1 text-xs text-slate-300 hover:text-white hover:bg-slate-600 rounded transition-colors">Editar</button>{!p.is_combo && <button onClick={() => setAdjustingProduct(p)} className="px-2 py-1 text-xs text-amber-400 hover:text-amber-300 hover:bg-amber-900/30 rounded transition-colors">Ajustar</button>}<button onClick={() => handleDelete(p)} className="px-2 py-1 text-xs text-red-400 hover:text-red-300 hover:bg-red-900/30 rounded transition-colors">x</button></div></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination page={meta.page} totalPages={meta.totalPages} totalCount={meta.totalCount} pageSize={meta.pageSize} onPageChange={page => loadData(page, activeFilters, pageSize)} onPageSizeChange={handlePageSizeChange} />
            </>
          )}
        </div>

        {showForm && (
          <div className="bg-slate-800/50 border border-slate-700 rounded-xl p-5 overflow-y-auto max-h-[80vh]">
            <h3 className="text-sm font-semibold text-white mb-4">{editingId ? "Editar Producto" : "Nuevo Producto"}</h3>
            <form onSubmit={handleSubmit} className="flex flex-col gap-3">
              <div className="flex items-center justify-between bg-indigo-900/20 border border-indigo-700/50 rounded-lg px-3 py-2.5"><div><p className="text-sm text-white font-medium">Es un Combo?</p><p className="text-xs text-slate-400">Agrupa varios productos con precio de oferta</p></div><button type="button" onClick={() => handleChange("is_combo", !form.is_combo)} className={"relative w-10 h-5 rounded-full transition-colors " + (form.is_combo ? "bg-indigo-500" : "bg-slate-600")} role="switch" aria-checked={form.is_combo}><span className={"absolute top-0.5 left-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform " + (form.is_combo ? "translate-x-5" : "translate-x-0")} /></button></div>
              {/* Toggle: producto pesable por balanza */}
              <div className="flex items-center justify-between bg-amber-900/20 border border-amber-700/50 rounded-lg px-3 py-2.5"><div><p className="text-sm text-white font-medium">⚖️ Se vende por peso?</p><p className="text-xs text-slate-400">El POS pedirá el peso al agregar al carrito</p></div><button type="button" onClick={() => handleChange("is_weighable", !form.is_weighable)} className={"relative w-10 h-5 rounded-full transition-colors " + (form.is_weighable ? "bg-amber-500" : "bg-slate-600")} role="switch" aria-checked={form.is_weighable}><span className={"absolute top-0.5 left-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform " + (form.is_weighable ? "translate-x-5" : "translate-x-0")} /></button></div>
              <div className="flex flex-col gap-1"><label className="text-xs font-medium text-slate-400 uppercase tracking-wider">Codigo de Barras {barcodeChecking && <span className="ml-2 text-slate-500 normal-case">verificando...</span>}</label><input type="text" tabIndex={1} autoFocus value={form.barcode} onChange={e => handleChange("barcode", e.target.value)} onKeyDown={handleBarcodeKeyDown} placeholder={form.is_combo ? "Ej: PROMO-1" : "Escanea o escribe"} className={"bg-slate-800 border rounded-lg px-3 py-2 text-white text-sm placeholder-slate-500 focus:outline-none focus:ring-2 transition-colors font-mono " + (duplicateProduct ? "border-amber-500 focus:ring-amber-500" : "border-slate-600 focus:ring-indigo-500")} />{duplicateProduct && <div className="flex items-center justify-between p-2 bg-amber-900/30 border border-amber-700 rounded-lg"><p className="text-xs text-amber-300">! Ya registrado: <span className="font-semibold">{duplicateProduct.name}</span></p><button type="button" onClick={handleEditDuplicate} className="text-xs text-amber-300 hover:text-white underline ml-2 flex-shrink-0">Editar existente</button></div>}</div>
              <div className="flex flex-col gap-1"><label className="text-xs font-medium text-slate-400 uppercase tracking-wider">Nombre *</label><input ref={nameRef} type="text" tabIndex={2} value={form.name} onChange={e => handleChange("name", e.target.value)} placeholder={form.is_combo ? "Ej: Combo Desayuno" : "Ej: Harina PAN 1kg"} className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-colors" /></div>
              <div className="flex flex-col gap-1"><label className="text-xs font-medium text-slate-400 uppercase tracking-wider">Categoria *</label><select tabIndex={3} value={form.category_id} onChange={e => handleChange("category_id", e.target.value)} className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-colors"><option value="">— Selecciona una categoria</option>{categories.map(c => (<option key={c.id} value={c.id}>{"  ".repeat(c.depth)}{c.depth > 0 ? "L " : ""}{c.name}</option>))}</select></div>
              <div className="flex flex-col gap-1"><label className="text-xs font-medium text-slate-400 uppercase tracking-wider">Tipo de Unidad *</label><select tabIndex={4} value={form.unit_type} onChange={e => handleChange("unit_type", e.target.value)} className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-colors">{UNIT_TYPES.map(u => (<option key={u.value} value={u.value}>{u.label}</option>))}</select></div>
              {/* Task 24: Selector de Alícuota de IVA */}
              <div className="flex flex-col gap-1"><label className="text-xs font-medium text-slate-400 uppercase tracking-wider">Alícuota de IVA *</label><select tabIndex={5} value={form.tax_type} onChange={e => handleChange("tax_type", e.target.value)} className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-colors">{TAX_TYPES.map(t => (<option key={t.value} value={t.value}>{t.label}</option>))}</select></div>
              <div className="flex flex-col gap-1"><label className="text-xs font-medium text-slate-400 uppercase tracking-wider">{form.is_combo ? "Precio de Oferta (USD) *" : "Precio (USD) *"}</label><input type="number" tabIndex={6} step="0.01" min="0" value={form.price_usd} onChange={e => handleChange("price_usd", e.target.value)} placeholder="0.00" className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-colors" />{currentRate.rate > 0 && priceUsdNum > 0 && <p className="text-xs text-slate-400">aprox <span className="text-emerald-400 font-mono">{formatVES(priceBs)}</span> a tasa {parseFloat(currentRate.rate).toFixed(2)} Bs/$</p>}</div>
              {!form.is_combo && (<div className="grid grid-cols-2 gap-3">
                {/* Task 30: Labels y placeholders dinámicos según unit_type */}
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                    {form.unit_type === 'unit' ? 'Stock Actual (Unidades)' : 
                     form.unit_type === 'kg' ? 'Stock Actual (Kilos - Kg)' : 
                     'Stock Actual (Litros - Lt)'}
                  </label>
                  <input 
                    type="number" 
                    tabIndex={7} 
                    step={form.unit_type === 'unit' ? '1' : '0.001'} 
                    min="0" 
                    value={form.stock} 
                    onChange={e => handleChange("stock", e.target.value)} 
                    placeholder={form.unit_type === 'unit' ? 'Ej: 12' : 
                                  form.unit_type === 'kg' ? 'Ej: 1.500 (Gramos)' : 
                                  'Ej: 0.750 (Mililitros)'} 
                    className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-colors" 
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                    {form.unit_type === 'unit' ? 'Stock Mínimo (Unidades)' : 
                     form.unit_type === 'kg' ? 'Stock Mínimo (Kilos - Kg)' : 
                     'Stock Mínimo (Litros - Lt)'}
                  </label>
                  <input 
                    ref={minStockRef} 
                    type="number" 
                    tabIndex={8} 
                    step={form.unit_type === 'unit' ? '1' : '0.001'} 
                    min="0" 
                    value={form.min_stock} 
                    onChange={e => handleChange("min_stock", e.target.value)} 
                    placeholder={form.unit_type === 'unit' ? 'Ej: 5' : 
                                  form.unit_type === 'kg' ? 'Ej: 0.100' : 
                                  'Ej: 0.250'} 
                    onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); handleSubmit(e) } }} 
                    className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-colors" 
                  />
                </div>
              </div>)}
              {form.is_combo && <div className="p-3 bg-indigo-900/20 border border-indigo-700/50 rounded-lg"><p className="text-xs text-indigo-300">El stock de un combo se calcula dinamicamente segun sus componentes.</p></div>}
              {form.is_combo && <BundleComponentSelector components={form.components} allProducts={products} onChange={comps => handleChange("components", comps)} />}
              <div className="flex items-center justify-between bg-slate-900/50 rounded-lg px-3 py-2.5 border border-slate-700"><span className="text-sm text-slate-300">Producto activo</span><button type="button" onClick={() => handleChange("status", form.status === "active" ? "inactive" : "active")} className={"relative w-10 h-5 rounded-full transition-colors " + (form.status === "active" ? "bg-indigo-500" : "bg-slate-600")} role="switch" aria-checked={form.status === "active"}><span className={"absolute top-0.5 left-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform " + (form.status === "active" ? "translate-x-5" : "translate-x-0")} /></button></div>
              <div className="flex flex-col gap-1"><label className="text-xs font-medium text-slate-400 uppercase tracking-wider">Descripcion</label><input type="text" tabIndex={8} value={form.description} onChange={e => handleChange("description", e.target.value)} placeholder="Opcional" className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-colors" /></div>
              
              {/* Task 28: Campo de imagen con preview */}
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-slate-400 uppercase tracking-wider">Imagen del Producto</label>
                <div className="flex items-start gap-3">
                  {/* Preview de imagen */}
                  <div 
                    className="flex-shrink-0 w-20 h-20 rounded-lg border-2 border-dashed border-slate-600 bg-slate-900 flex items-center justify-center overflow-hidden cursor-pointer hover:border-indigo-500 transition-colors"
                    onClick={() => imagePreview && setZoomOpen(true)}
                  >
                    {imagePreview ? (
                      <img src={imagePreview} alt="Preview" className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-slate-500 text-xs text-center p-1">Sin img</span>
                    )}
                  </div>
                  <div className="flex-1">
                    <input 
                      type="file" 
                      accept="image/*"
                      onChange={e => handleImageSelect(e.target.files?.[0])}
                      className="block w-full text-sm text-slate-400
                        file:mr-3 file:py-1.5 file:px-3
                        file:rounded-lg file:border-0
                        file:text-xs file:font-semibold
                        file:bg-indigo-600 file:text-white
                        file:cursor-pointer
                        hover:file:bg-indigo-500
                        cursor-pointer"
                    />
                    <p className="text-xs text-slate-500 mt-1">JPG, PNG, WebP o GIF (max 5MB)</p>
                  </div>
                </div>
              </div>

              {/* Task 28: Ubicación en almacén */}
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-slate-400 uppercase tracking-wider">Ubicación en Almacén</label>
                <input 
                  type="text" 
                  tabIndex={9} 
                  value={form.warehouse_location} 
                  onChange={e => handleChange("warehouse_location", e.target.value)} 
                  placeholder="Pasillo 4, Estante A-2" 
                  className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-colors" 
                />
              </div>

              {/* Task 28: Caso de uso */}
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-slate-400 uppercase tracking-wider">Caso de Uso</label>
                <input 
                  type="text" 
                  tabIndex={10} 
                  value={form.use_case} 
                  onChange={e => handleChange("use_case", e.target.value)} 
                  placeholder="para repostería, uso doméstico" 
                  className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-colors" 
                />
              </div>

              {/* Task 28: Tags de búsqueda */}
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-slate-400 uppercase tracking-wider">Tags de Búsqueda</label>
                <input 
                  type="text" 
                  tabIndex={11} 
                  value={form.search_tags} 
                  onChange={e => handleChange("search_tags", e.target.value)} 
                  placeholder="chocolate, cobertura, hornear" 
                  className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-colors" 
                />
                <p className="text-xs text-slate-500">Separados por comas para mejorar la búsqueda</p>
              </div>
              {error && <p className="text-sm text-red-400">{error}</p>}
              <div className="flex gap-3 pt-1">
                {duplicateProduct && !editingId ? (<button type="button" onClick={handleEditDuplicate} className="flex-1 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-sm font-semibold transition-colors">Editar Producto Existente</button>) : (<button type="submit" disabled={isSubmitting} className="flex-1 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold transition-colors disabled:opacity-50">{isSubmitting ? "Guardando..." : editingId ? "Actualizar" : "Crear"}</button>)}
                <button type="button" onClick={handleCancel} className="px-4 py-2 rounded-lg border border-slate-600 text-slate-300 text-sm hover:bg-slate-700 transition-colors">Cancelar</button>
              </div>
            </form>
          </div>
        )}
      </div>

      {importRows && <ImportPreviewModal rows={importRows} onConfirm={handleConfirmImport} onClose={() => setImportRows(null)} />}
      {showWebCatalog && <WebCatalogModal categories={categories} onImport={handleWebImport} onClose={() => setShowWebCatalog(false)} />}
      {adjustingProduct && <StockAdjustmentModal product={adjustingProduct} onClose={() => setAdjustingProduct(null)} onSuccess={async () => { setAdjustingProduct(null); await loadData(meta.page) }} />}

      {/* Modal de Zoom de Imagen */}
      <ImageZoom
        src={imagePreview}
        alt="Preview de imagen"
        isOpen={zoomOpen}
        onClose={() => setZoomOpen(false)}
        title={form.name || "Vista previa"}
      />
    </div>
  )
}
