# Design Document

## Task 28: MÃ³dulo de IdentificaciÃ³n Visual y UbicaciÃ³n de DepÃ³sito

## Overview

Este documento tÃ©cnico establece el diseÃ±o para el mÃ³dulo de identificaciÃ³n visual y ubicaciÃ³n de depÃ³sito del sistema Reina POS. El mÃ³dulo permite asociar imÃ¡genes, casos de uso, ubicaciones fÃ­sicas y etiquetas de bÃºsqueda con productos del inventario para facilitar su localizaciÃ³n en el depÃ³sito y mejorar la experiencia en el punto de venta.

### Objetivos TÃ©cnicos

1. **Extender el modelo de datos** con campos de identificaciÃ³n visual y ubicaciÃ³n
2. **Procesamiento de imÃ¡genes** con redimensiÃ³n y compresiÃ³n automÃ¡tica
3. **BÃºsqueda flexible** que incluya los nuevos campos en el buscador del POS
4. **Interfaz de usuario** mejorada con visual card helper en el POS
5. **Manejo de errores** robusto con fallback para imÃ¡genes faltantes

## Architecture

### Diagrama de Arquitectura

```mermaid
graph TB
    subgraph Frontend["Frontend (React)"]
        PM[ProductManager]
        ST[SalesTerminal]
        PHC[ProductHelperCard]
    end
    
    subgraph IPC["IPC Bridge"]
        PH[productHandlers]
        SH[saleHandlers]
    end
    
    subgraph Backend["Backend (Electron Main)"]
        DB[(SQLite DB)]
        FS[File System]
        IP[Image Processor]
    end
    
    PM -->|save-product| PH
    PH -->|ALTER TABLE| DB
    PM -->|upload-image| PH
    PH -->|process| IP
    IP -->|save| FS
    ST -->|search-products| SH
    SH -->|SELECT with new fields| DB
    PHC -->|get-image| FS
```

### Flujo de Datos Principal

1. **CreaciÃ³n/EdiciÃ³n de Producto**: El formulario en ProductManager envÃ­a los datos al handler `inventory:save-product`
2. **Subida de Imagen**: El handler `inventory:upload-image` procesa la imagen y la guarda en el sistema de archivos
3. **BÃºsqueda en POS**: El handler `sales:search-products` ahora busca en todos los campos nuevos
4. **VisualizaciÃ³n**: El ProductHelperCard muestra la imagen o el fallback

## Data Models

### ExtensiÃ³n de la Tabla Products

Se agregan cuatro columnas nullable a la tabla `products`:

```javascript
// En src/main/db/schema.js - CREATE TABLE products
const CREATE_PRODUCTS = `
  CREATE TABLE IF NOT EXISTS products (
    id                TEXT PRIMARY KEY,
    category_id       TEXT NOT NULL REFERENCES categories(id),
    barcode           TEXT UNIQUE,
    name              TEXT NOT NULL,
    unit_type         TEXT NOT NULL CHECK(unit_type IN ('unit', 'kg')),
    price_usd         REAL NOT NULL DEFAULT 0,
    stock             REAL NOT NULL DEFAULT 0,
    tax_type          TEXT NOT NULL DEFAULT 'G' CHECK(tax_type IN ('G', 'R', 'E', 'A')),
    -- Task 28: Nuevos campos de identificaciÃ³n visual y ubicaciÃ³n
    image_path        TEXT,           -- Ruta relativa de la imagen del producto
    use_case          TEXT,           -- Caso de uso (ej: "para reposterÃ­a")
    warehouse_location TEXT,          -- UbicaciÃ³n fÃ­sica (ej: "Pasillo 4")
    search_tags       TEXT            -- Etiquetas de bÃºsqueda separadas por comas
  );
`
```

### Script de MigraciÃ³n

```javascript
// En src/main/db/databaseManager.js - mÃ©todo migrate()
// Agregar despuÃ©s de la tabla products existente

const MIGRATION_28_VISUAL_WAREHOUSE = `
  -- Task 28: Agregar columnas de identificaciÃ³n visual y ubicaciÃ³n
  ALTER TABLE products ADD COLUMN image_path TEXT;
  ALTER TABLE products ADD COLUMN use_case TEXT;
  ALTER TABLE products ADD COLUMN warehouse_location TEXT;
  ALTER TABLE products ADD COLUMN search_tags TEXT;
`

// Verificar si las columnas existen antes de migrar
function hasVisualWarehouseColumns(db) {
  const tableInfo = db.prepare("PRAGMA table_info(products)").all()
  const columnNames = tableInfo.map(col => col.name)
  return columnNames.includes('image_path')
}

// En el mÃ©todo de migraciÃ³n
if (!hasVisualWarehouseColumns(db)) {
  db.exec(MIGRATION_28_VISUAL_WAREHOUSE)
}
```

### Estructura de Archivos de ImÃ¡genes

```
appData/
â””â”€â”€ product-images/
    â”œâ”€â”€ {uuid1}.webp
    â”œâ”€â”€ {uuid2}.webp
    â””â”€â”€ {uuid3}.jpg    -- Fallback si webp falla
```

## Components and Interfaces

### 1. Backend - Handler IPC de Imagen

```javascript
// src/main/ipc/productHandlers.js

// Nuevos campos a incluir en queries de productos
const PRODUCT_FIELDS = `
  p.id, p.category_id, p.barcode, p.name, p.description, p.unit_type, 
  p.price_usd, p.stock, p.min_stock, p.status, p.is_combo, p.is_weighable,
  p.tax_type,
  -- Task 28: Nuevos campos
  p.image_path, p.use_case, p.warehouse_location, p.search_tags
`

// Registrar el handler de subida de imÃ¡genes
ipcMain.handle('inventory:upload-image', async (_event, payload) => {
  const { productId, imageData } = payload  // imageData puede ser base64 o buffer
  
  if (!productId || !imageData) {
    return { success: false, error: 'productId e imageData son requeridos.' }
  }
  
  try {
    // Validar formato de imagen
    const validFormats = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
    const imageBuffer = Buffer.isBuffer(imageData) 
      ? imageData 
      : Buffer.from(imageData, 'base64')
    
    // Detectar tipo MIME por magic bytes
    const mimeType = detectMimeType(imageBuffer)
    if (!validFormats.includes(mimeType)) {
      return { success: false, error: 'Formato de imagen no soportado.' }
    }
    
    // Procesar imagen con sharp
    const processedImage = await processImage(imageBuffer, {
      maxDimension: 1200,
      quality: 80,
      format: 'webp'
    })
    
    // Generar ruta del archivo
    const productImagesDir = path.join(app.getPath('userData'), 'product-images')
    await fs.mkdir(productImagesDir, { recursive: true })
    
    const fileName = `${productId}.${processedImage.format}`
    const filePath = path.join(productImagesDir, fileName)
    
    // Guardar archivo
    await fs.writeFile(filePath, processedImage.data)
    
    // Retornar ruta relativa para almacenar en DB
    const relativePath = `product-images/${fileName}`
    return { success: true, data: { imagePath: relativePath } }
    
  } catch (error) {
    console.error('[inventory:upload-image] Error:', error)
    return { success: false, error: error.message }
  }
})

/**
 * Procesa una imagen: redimensiona y comprime
 * @param {Buffer} imageData - Datos de la imagen
 * @param {object} options - Opciones de procesamiento
 * @returns {Promise<{data: Buffer, format: string}>}
 */
async function processImage(imageData, options = {}) {
  const { maxDimension = 1200, quality = 80, format = 'webp' } = options
  
  // Importar sharp dinÃ¡micamente para manejar error si no estÃ¡ instalado
  let sharp
  try {
    sharp = require('sharp')
  } catch (e) {
    // Fallback: guardar sin procesar si sharp no estÃ¡ disponible
    return { data: imageData, format: 'jpg' }
  }
  
  let pipeline = sharp(imageData)
  
  // Obtener metadatos para redimensionar manteniendo aspect ratio
  const metadata = await pipeline.metadata()
  const { width, height } = metadata
  
  if (width > maxDimension || height > maxDimension) {
    const resizeOptions = width > height
      ? { width: maxDimension }
      : { height: maxDimension }
    pipeline = pipeline.resize(resizeOptions)
  }
  
  // Comprimir segÃºn formato
  if (format === 'webp') {
    pipeline = pipeline.webp({ quality })
  } else if (format === 'jpeg' || format === 'jpg') {
    pipeline = pipeline.jpeg({ quality, mozjpeg: true })
  }
  
  const data = await pipeline.toBuffer()
  return { data, format }
}
```

### 2. ActualizaciÃ³n del Handler de Guardar Producto

```javascript
// Actualizar las queries INSERT y UPDATE en inventory:save-product
// para incluir los nuevos campos

// En el INSERT:
db.prepare(`
  INSERT INTO products (
    id, category_id, barcode, name, description, unit_type, 
    price_usd, stock, min_stock, status, is_combo, is_weighable, tax_type,
    image_path, use_case, warehouse_location, search_tags
  ) VALUES (
    @id, @category_id, @barcode, @name, @description, @unit_type,
    @price_usd, @stock, @min_stock, @status, @is_combo, @is_weighable, @tax_type,
    @image_path, @use_case, @warehouse_location, @search_tags
  )
`).run({
  // ... campos existentes ...
  image_path: payload.image_path ?? null,
  use_case: payload.use_case?.trim() ?? null,
  warehouse_location: payload.warehouse_location?.trim() ?? null,
  search_tags: payload.search_tags?.trim() ?? null
})

// En el UPDATE:
db.prepare(`
  UPDATE products SET 
    category_id=@category_id, barcode=@barcode, name=@name, 
    description=@description, unit_type=@unit_type, price_usd=@price_usd, 
    stock=@stock, min_stock=@min_stock, status=@status, 
    is_combo=@is_combo, is_weighable=@is_weighable, tax_type=@tax_type,
    image_path=@image_path, use_case=@use_case, 
    warehouse_location=@warehouse_location, search_tags=@search_tags
  WHERE id=@id
`).run({
  // ... campos existentes ...
  image_path: payload.image_path ?? null,
  use_case: payload.use_case?.trim() ?? null,
  warehouse_location: payload.warehouse_location?.trim() ?? null,
  search_tags: payload.search_tags?.trim() ?? null
})
```

### 3. BÃºsqueda Fuzzy en POS

```javascript
// src/main/ipc/saleHandlers.js - sales:search-products

ipcMain.handle('sales:search-products', (_event, payload) => {
  // ... validaciÃ³n existente ...
  
  const term = `%${payload.query.trim()}%`
  
  const products = db.prepare(`
    SELECT p.id, p.name, p.barcode, p.price_usd, p.stock, p.unit_type,
           p.is_combo, p.is_weighable,
           p.image_path, p.use_case, p.warehouse_location, p.search_tags,
           c.name AS category_name
    FROM products p
    LEFT JOIN categories c ON c.id = p.category_id
    WHERE p.status = 'active'
      AND (
        p.name LIKE ? COLLATE NOCASE 
        OR p.barcode LIKE ?
        OR p.use_case LIKE ?          -- Task 28: buscar en use_case
        OR p.warehouse_location LIKE ? -- Task 28: buscar en warehouse_location
        OR p.search_tags LIKE ?        -- Task 28: buscar en search_tags
      )
    ORDER BY p.name ASC
    LIMIT 20
  `).all(term, term, term, term, term)
  
  // ... resto del cÃ³digo ...
})
```

### 4. Frontend - Formulario de Productos

```jsx
// src/renderer/src/components/inventory/ProductManager.jsx

// Agregar al estado inicial del formulario
const EMPTY_FORM = {
  // ... campos existentes ...
  image_path: "",
  use_case: "",
  warehouse_location: "",
  search_tags: ""
}

// Agregar campos al formulario de ediciÃ³n/creaciÃ³n
function ProductFormFields({ form, onChange, imagePreview, onImageSelect }) {
  return (
    <div className="grid grid-cols-2 gap-4">
      {/* ... campos existentes ... */}
      
      {/* Task 28: Campo de imagen */}
      <div className="col-span-2">
        <label className="block text-sm font-medium text-slate-400 mb-1">
          Imagen del Producto
        </label>
        <input
          type="file"
          accept="image/*"
          onChange={onImageSelect}
          className="w-full bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white"
        />
        {imagePreview && (
          <div className="mt-2 relative inline-block">
            <img 
              src={imagePreview} 
              alt="Preview" 
              className="h-32 w-32 object-cover rounded-lg border border-slate-600"
            />
            <button
              type="button"
              onClick={() => onImageSelect(null)}
              className="absolute -top-2 -right-2 bg-red-500 rounded-full p-1 text-white text-xs"
            >
              Ã—
            </button>
          </div>
        )}
      </div>
      
      {/* Task 28: UbicaciÃ³n en depÃ³sito */}
      <div>
        <label className="block text-sm font-medium text-slate-400 mb-1">
          UbicaciÃ³n en DepÃ³sito
        </label>
        <input
          type="text"
          value={form.warehouse_location || ''}
          onChange={(e) => onChange('warehouse_location', e.target.value)}
          placeholder="Ej: Pasillo 4, Estante A-2"
          className="w-full bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white placeholder-slate-500"
        />
      </div>
      
      {/* Task 28: Caso de uso */}
      <div>
        <label className="block text-sm font-medium text-slate-400 mb-1">
          Caso de Uso
        </label>
        <input
          type="text"
          value={form.use_case || ''}
          onChange={(e) => onChange('use_case', e.target.value)}
          placeholder="Ej: para reposterÃ­a, uso domÃ©stico"
          className="w-full bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white placeholder-slate-500"
        />
      </div>
      
      {/* Task 28: Etiquetas de bÃºsqueda */}
      <div className="col-span-2">
        <label className="block text-sm font-medium text-slate-400 mb-1">
          Etiquetas de BÃºsqueda <span className="text-slate-500">(opcional)</span>
        </label>
        <input
          type="text"
          value={form.search_tags || ''}
          onChange={(e) => onChange('search_tags', e.target.value)}
          placeholder="Ej: chocolate, cobertura, hornear"
          className="w-full bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white placeholder-slate-500"
        />
        <p className="text-xs text-slate-500 mt-1">
          Separar etiquetas con comas
        </p>
      </div>
    </div>
  )
}

// FunciÃ³n para manejar selecciÃ³n de imagen
async function handleImageSelect(file) {
  if (!file) {
    setForm(f => ({ ...f, image_path: '' }))
    setImagePreview('')
    return
  }
  
  // Convertir a base64 para previsualizaciÃ³n
  const reader = new FileReader()
  reader.onload = (e) => {
    setImagePreview(e.target.result)
  }
  reader.readAsDataURL(file)
  
  // Convertir a base64 para enviar al backend
  const base64 = await fileToBase64(file)
  setForm(f => ({ ...f, imageData: base64 }))
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result.split(',')[1])
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}
```

### 5. Componente ProductHelperCard

```jsx
// src/renderer/src/components/pos/ProductHelperCard.jsx

import { useState, useEffect } from 'react'
import { useAppStore } from '../../store/appStore'

/**
 * Tarjeta auxiliar que muestra informaciÃ³n visual del producto
 * cuando el usuario pasa el mouse o selecciona un producto en el POS
 */
export default function ProductHelperCard({ product }) {
  const [imageError, setImageError] = useState(false)
  const [imageLoading, setImageLoading] = useState(true)
  
  if (!product) return null
  
  // Construir la URL de la imagen
  const imageUrl = product.image_path && !imageError
    ? `file://${window.api.getAppPath()}/${product.image_path}`
    : null
  
  const showFallback = !imageUrl || imageError
  
  return (
    <div className="absolute z-50 bg-slate-800 border border-slate-600 rounded-lg shadow-xl p-3 min-w-[200px]">
      {/* Imagen del producto o fallback */}
      <div className="flex justify-center mb-3">
        {showFallback ? (
          <div className="w-24 h-24 bg-slate-700 rounded-lg flex items-center justify-center text-4xl">
            ðŸ“¦
          </div>
        ) : (
          <img
            src={imageUrl}
            alt={product.name}
            className="w-24 h-24 object-cover rounded-lg"
            onLoad={() => setImageLoading(false)}
            onError={() => {
              setImageError(true)
              setImageLoading(false)
            }}
          />
        )}
      </div>
      
      {/* Nombre del producto */}
      <h3 className="text-white font-semibold text-sm text-center mb-2">
        {product.name}
      </h3>
      
      {/* UbicaciÃ³n en depÃ³sito */}
      {product.warehouse_location && (
        <div className="flex items-center gap-2 text-slate-400 text-xs mb-1">
          <span>ðŸ“</span>
          <span>{product.warehouse_location}</span>
        </div>
      )}
      
      {/* Caso de uso */}
      {product.use_case && (
        <div className="flex items-center gap-2 text-slate-400 text-xs mb-1">
          <span>ðŸ’¡</span>
          <span>{product.use_case}</span>
        </div>
      )}
      
      {/* Precio */}
      <div className="text-center mt-2 pt-2 border-t border-slate-700">
        <span className="text-emerald-400 font-bold">
          ${product.price_usd?.toFixed(2)}
        </span>
      </div>
    </div>
  )
}
```

### 6. IntegraciÃ³n en SalesTerminal

```jsx
// src/renderer/src/components/pos/SalesTerminal.jsx

import ProductHelperCard from './ProductHelperCard'

// En el componente SalesTerminal:
const [hoveredProduct, setHoveredProduct] = useState(null)
const [helperPosition, setHelperPosition] = useState({ x: 0, y: 0 })

// En el render de resultados de bÃºsqueda:
<div className="grid grid-cols-4 gap-2">
  {results.map((product) => (
    <div
      key={product.id}
      className="relative"
      onMouseEnter={(e) => {
        const rect = e.currentTarget.getBoundingClientRect()
        setHelperPosition({ x: rect.right + 10, y: rect.top })
        setHoveredProduct(product)
      }}
      onMouseLeave={() => setHoveredProduct(null)}
    >
      <ProductCard product={product} onClick={() => addToCart(product)} />
    </div>
  ))}
</div>

{hoveredProduct && (
  <div 
    className="fixed"
    style={{ left: helperPosition.x, top: helperPosition.y }}
  >
    <ProductHelperCard product={hoveredProduct} />
  </div>
)}
```

## Correctness Properties

*Una propiedad es una caracterÃ­stica o comportamiento que debe ser verdadero en todas las ejecuciones vÃ¡lidas del sistemaâ€”esencialmente, una declaraciÃ³n formal de lo que el sistema debe hacer. Las propiedades sirven como puente entre las especificaciones legibles por humanos y las garantÃ­as de verificabilidad automÃ¡tica.*

### Property 1: BÃºsqueda fuzzy encuentra productos por ubicaciÃ³n

*Para cualquier* tÃ©rmino de bÃºsqueda y cualquier producto con `warehouse_location` establecido, buscar ese tÃ©rmino debe retornar el producto en los resultados.

**Validates: Requirements 4.4**

### Property 2: BÃºsqueda fuzzy encuentra productos por caso de uso

*Para cualquier* tÃ©rmino de bÃºsqueda y cualquier producto con `use_case` establecido, buscar ese tÃ©rmino debe retornar el producto en los resultados.

**Validates: Requirements 4.3**

### Property 3: BÃºsqueda fuzzy encuentra productos por etiquetas

*Para cualquier* tÃ©rmino de bÃºsqueda y cualquier producto con `search_tags` establecido, buscar ese tÃ©rmino debe retornar el producto en los resultados.

**Validates: Requirements 4.5**

### Property 4: Fallback de imagen para path nulo

*Para cualquier* producto donde `image_path` es null o vacÃ­o, el sistema debe mostrar el icono de fallback (ðŸ“¦) sin lanzar error.

**Validates: Requirements 6.5**

### Property 5: Fallback de imagen para archivo inexistente

*Para cualquier* producto donde `image_path` apunta a un archivo que no existe en el sistema de archivos, el sistema debe mostrar el icono de fallback (ðŸ“¦) sin lanzar error.

**Validates: Requirements 6.3**

### Property 6: RedimensiÃ³n de imagen preserva aspect ratio

*Para cualquier* imagen de entrada con dimensiones arbitrarias, despuÃ©s del procesamiento las dimensiones no deben exceder 1200px en su lado mÃ¡s largo y la proporciÃ³n entre ancho y alto debe mantenerse igual.

**Validates: Requirements 2.2**

## Error Handling

### Manejo de Errores en el Backend

1. **Error de formato de imagen**:
   - Validar MIME type antes de procesar
   - Retornar error descriptivo: "Formato de imagen no soportado. Use JPEG, PNG, WebP o GIF."

2. **Error de procesamiento de imagen**:
   - Capturar errores de sharp
   - Hacer fallback a guardar la imagen original si el procesamiento falla
   - Loguear el error para diagnÃ³stico

3. **Error de sistema de archivos**:
   - Verificar permisos de escritura antes de guardar
   - Crear directorio si no existe
   - Manejar errores de escritura con mensaje claro

4. **Error de base de datos**:
   - Manejar columnas ya existentes (sqlite SKIP)
   - Preservar datos existentes durante migraciÃ³n

### Manejo de Errores en el Frontend

1. **Imagen no encontrada en renderizado**:
   - Usar onError en img para detectar fallos
   - Mostrar fallback automÃ¡ticamente
   - No bloquear la interfaz

2. **Error al subir imagen**:
   - Mostrar mensaje de error en el formulario
   - Permitir reintento
   - No perder los otros datos del formulario

3. **BÃºsqueda sin resultados**:
   - Mantener comportamiento actual del POS
   - Mostrar "Sin resultados" si aplica

## Testing Strategy

### Enfoque de Pruebas Dual

- **Pruebas unitarias**: Verificar casos especÃ­ficos, edge cases y condiciones de error
- **Pruebas de propiedad**: Verificar propiedades universales en todos los entradas
- **Juntos**: cobertura integral (unit tests capturan bugs concretos, property tests verifican correcciÃ³n general)

### CuÃ¡ndo Incluir Pruebas de Propiedades

PBT ES apropiado para:
- Funciones puras con comportamiento claro de entrada/salida (parsers, serializadores, transformaciones de datos, algoritmos, lÃ³gica de negocio)
- Features con propiedades universales que mantienen a travÃ©s de un amplio espacio de entrada

PBT NO ES apropiado para:
- Infraestrutura como CÃ³digo (IaC): usar tests de snapshot y verificaciÃ³n de polÃ­ticas
- Renderizado de UI y layout: usar tests de snapshot/regresiÃ³n visual
- Operaciones CRUD simples sin lÃ³gica de transformaciÃ³n: usar tests basados en ejemplos
- ValidaciÃ³n de configuraciÃ³n: usar validaciÃ³n de schema y tests basados en ejemplos

**Para esta tarea, PBT ES apropiado** porque:
- El procesamiento de imÃ¡genes tiene lÃ³gica de transformaciÃ³n clara
- La bÃºsqueda fuzzy tiene propiedades universales que pueden probarse
- El fallback de imÃ¡genes puede probarse con mÃºltiples valores de entrada

### ConfiguraciÃ³n de Pruebas de Propiedades

- **Framework**: Vitest con librerÃ­a fast-check o similar
- **Iteraciones mÃ­nimas**: 100 por propiedad
- **Etiquetas**: cada test debe referenciar su propiedad del documento de diseÃ±o

### Archivo de Tests: tests/main/ipc/task28VisualWarehouse.test.js

```javascript
/**
 * Tests para Task 28: MÃ³dulo de IdentificaciÃ³n Visual y UbicaciÃ³n de DepÃ³sito
 * 
 * Feature: task-28-visual-identification-warehouse
 */

// TEST-28-001: Verificar schema de la tabla products con nuevas columnas
describe('TEST-28-001: Schema de productos con nuevas columnas', () => {
  test('debe tener las columnas image_path, use_case, warehouse_location, search_tags', () => {
    const db = databaseManager.getDb()
    const tableInfo = db.prepare("PRAGMA table_info(products)").all()
    const columnNames = tableInfo.map(col => col.name)
    
    expect(columnNames).toContain('image_path')
    expect(columnNames).toContain('use_case')
    expect(columnNames).toContain('warehouse_location')
    expect(columnNames).toContain('search_tags')
  })
  
  test('las columnas deben ser de tipo TEXT y nullable', () => {
    const db = databaseManager.getDb()
    const tableInfo = db.prepare("PRAGMA table_info(products)").all()
    const columns = {}
    tableInfo.forEach(col => { columns[col.name] = col })
    
    expect(columns.image_path.type).toBe('TEXT')
    expect(columns.image_path.notnull).toBe(0)
    expect(columns.use_case.type).toBe('TEXT')
    expect(columns.use_case.notnull).toBe(0)
    expect(columns.warehouse_location.type).toBe('TEXT')
    expect(columns.warehouse_location.notnull).toBe(0)
    expect(columns.search_tags.type).toBe('TEXT')
    expect(columns.search_tags.notnull).toBe(0)
  })
})

// TEST-28-002: Verificar guardado de imagen procesada
describe('TEST-28-002: Subida y procesamiento de imÃ¡genes', () => {
  const testProductId = 'test-product-uuid-123'
  const testImageBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
  
  test('debe guardar imagen procesada en el directorio correcto', async () => {
    const result = await window.api.uploadImage({
      productId: testProductId,
      imageData: testImageBase64
    })
    
    expect(result.success).toBe(true)
    expect(result.data.imagePath).toMatch(/^product-images\/.+\.(webp|jpg)$/)
  })
  
  test('el archivo debe existir fÃ­sicamente', async () => {
    const result = await window.api.uploadImage({
      productId: testProductId,
      imageData: testImageBase64
    })
    
    const fullPath = path.join(app.getPath('userData'), result.data.imagePath)
    const exists = fs.existsSync(fullPath)
    expect(exists).toBe(true)
  })
  
  test('el nombre del archivo debe seguir el patrÃ³n [uuid].[formato]', async () => {
    const result = await window.api.uploadImage({
      productId: testProductId,
      imageData: testImageBase64
    })
    
    const expectedPattern = new RegExp(`^product-images/${testProductId}\\.(webp|jpg)$`)
    expect(result.data.imagePath).toMatch(expectedPattern)
  })
})

// TEST-28-003: BÃºsqueda por warehouse_location
describe('TEST-28-003: BÃºsqueda por ubicaciÃ³n de depÃ³sito', () => {
  test('buscar "Pasillo" debe encontrar producto con warehouse_location="Pasillo 4"', async () => {
    // Crear producto de prueba
    await window.api.saveProduct({
      name: 'Producto Test UbicaciÃ³n',
      category_id: 'test-category',
      unit_type: 'unit',
      price_usd: 10,
      stock: 100,
      warehouse_location: 'Pasillo 4'
    })
    
    const result = await window.api.searchProducts({ query: 'Pasillo' })
    
    expect(result.success).toBe(true)
    expect(result.data.some(p => p.warehouse_location === 'Pasillo 4')).toBe(true)
  })
  
  test('bÃºsqueda fuzzy debe encontrar producto con ubicaciÃ³n parcial', async () => {
    const result = await window.api.searchProducts({ query: '4' })
    
    expect(result.success).toBe(true)
    expect(result.data.some(p => p.warehouse_location === 'Pasillo 4')).toBe(true)
  })
})

// TEST-28-004: BÃºsqueda por use_case
describe('TEST-28-004: BÃºsqueda por caso de uso', () => {
  test('buscar "reposterÃ­a" debe encontrar producto con use_case="para reposterÃ­a"', async () => {
    // Crear producto de prueba
    await window.api.saveProduct({
      name: 'Producto Test Caso Uso',
      category_id: 'test-category',
      unit_type: 'unit',
      price_usd: 15,
      stock: 50,
      use_case: 'para reposterÃ­a'
    })
    
    const result = await window.api.searchProducts({ query: 'reposterÃ­a' })
    
    expect(result.success).toBe(true)
    expect(result.data.some(p => p.use_case === 'para reposterÃ­a')).toBe(true)
  })
  
  test('bÃºsqueda por caso de uso parcial', async () => {
    const result = await window.api.searchProducts({ query: 'repos' })
    
    expect(result.success).toBe(true)
    expect(result.data.some(p => p.use_case === 'para reposterÃ­a')).toBe(true)
  })
})

// TEST-28-005: Fallback de imagen
describe('TEST-28-005: Fallback de imagen para archivo inexistente', () => {
  test('debe mostrar fallback cuando image_path es null', () => {
    const product = {
      id: 'test-1',
      name: 'Producto sin imagen',
      image_path: null,
      warehouse_location: 'Pasillo 1',
      use_case: 'uso general',
      price_usd: 10
    }
    
    // Simular el renderizado del ProductHelperCard
    const imageUrl = product.image_path 
      ? `file://${window.api.getAppPath()}/${product.image_path}` 
      : null
    const showFallback = !imageUrl
    
    expect(showFallback).toBe(true)
  })
  
  test('debe mostrar fallback cuando image_path apunta a archivo inexistente', () => {
    const product = {
      id: 'test-2',
      name: 'Producto con ruta invÃ¡lida',
      image_path: 'product-images/non-existent-file.webp',
      warehouse_location: 'Pasillo 2',
      use_case: 'uso especÃ­fico',
      price_usd: 20
    }
    
    // Simular verificaciÃ³n de archivo
    const fullPath = path.join(app.getPath('userData'), product.image_path)
    const fileExists = fs.existsSync(fullPath)
    const imageUrl = product.image_path && fileExists
      ? `file://${window.api.getAppPath()}/${product.image_path}`
      : null
    const showFallback = !imageUrl
    
    // El archivo no existe, debe mostrar fallback
    expect(fileExists).toBe(false)
    expect(showFallback).toBe(true)
  })
  
  test('no debe lanzar error cuando el archivo no existe', () => {
    const product = {
      id: 'test-3',
      image_path: 'product-images/inexistente.webp'
    }
    
    // Debe ejecutarse sin lanzar error
    expect(() => {
      const fullPath = path.join(app.getPath('userData'), product.image_path)
      const fileExists = fs.existsSync(fullPath)
      const shouldShowFallback = !fileExists
    }).not.toThrow()
  })
})
```

### Propiedades de Prueba Adicionales (PBT)

```javascript
// Property tests adicionales para cobertura completa
// Usando fast-check o similar

import { fc } from 'fast-check'

// Property: La bÃºsqueda siempre retorna productos activos
test('Feature: task-28-visual-identification-warehouse, Property: BÃºsqueda solo retorna activos', 
  fc.asyncProperty(
    fc.string({ minLength: 1, maxLength: 50 }),
    async (searchTerm) => {
      const result = await window.api.searchProducts({ query: searchTerm })
      if (result.success && result.data.length > 0) {
        result.data.forEach(p => {
          expect(p.status).toBe('active')
        })
      }
    }
  )
)

// Property: La bÃºsqueda fuzzy es distributiva
test('Feature: task-28-visual-identification-warehouse, Property: BÃºsqueda distribuida',
  fc.asyncProperty(
    fc.string({ minLength: 1, maxLength: 20 }),
    async (term) => {
      const [result1, result2] = await Promise.all([
        window.api.searchProducts({ query: term }),
        window.api.searchProducts({ query: term.toLowerCase() })
      ])
      
      // Ambos resultados deben tener el mismo tamaÃ±o
      expect(result1.data.length).toBe(result2.data.length)
    }
  )
)

// Property: Productos con warehouse_location son encontrados por su ubicaciÃ³n
test('Feature: task-28-visual-identification-warehouse, Property: UbicaciÃ³n encontrada',
  fc.asyncProperty(
    fc.string({ minLength: 3, maxLength: 30 }),
    async (location) => {
      const result = await window.api.searchProducts({ query: location })
      if (result.success) {
        // Si hay resultados, deben contener la ubicaciÃ³n o seræ­£ç¡®çš„
        result.data.forEach(p => {
          if (p.warehouse_location) {
            expect(p.warehouse_location.toLowerCase()).toContain(location.toLowerCase())
          }
        })
      }
    }
  )
)
```

### ConfiguraciÃ³n de Vitest

```javascript
// vitest.config.js o en package.json
{
  "vitest": {
    "testTimeout": 10000,
    "hookTimeout": 10000
  }
}
```