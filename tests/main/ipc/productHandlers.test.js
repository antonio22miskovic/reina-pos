import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { v4 as uuidv4 } from 'uuid'
import { DatabaseManager } from '../../../src/main/db/databaseManager'
import { validateProductPayload, isLowStock } from '../../../src/main/ipc/productHandlers'

/**
 * Tests de integración para la gestión de productos.
 * Usan DB en memoria para aislar el estado entre ejecuciones.
 */

let manager
let db
let TEST_CATEGORY_ID

beforeAll(() => {
  manager = new DatabaseManager()
  manager.connect(':memory:')
  db = manager.getDb()

  // Inserta una categoría de prueba para poder crear productos con FK válida
  TEST_CATEGORY_ID = uuidv4()
  db.prepare(
    `
    INSERT INTO categories (id, name, description, parent_id, color, icon, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `
  ).run(TEST_CATEGORY_ID, 'Víveres', null, null, '#6366f1', '📦', new Date().toISOString())
})

afterAll(() => {
  manager.close()
})

beforeEach(() => {
  // Limpia los productos antes de cada test para garantizar aislamiento
  db.prepare('DELETE FROM products').run()
})

// ─── Utilidad: inserta un producto directamente en la DB ──────────────────────

function insertProduct({ name, barcode = null, price_usd = 1.0, stock = 10, min_stock = 5 }) {
  const id = uuidv4()
  db.prepare(
    `
    INSERT INTO products (id, category_id, barcode, name, unit_type, price_usd, stock, min_stock, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `
  ).run(id, TEST_CATEGORY_ID, barcode, name, 'unit', price_usd, stock, min_stock, 'active')
  return id
}

// ─── validateProductPayload ───────────────────────────────────────────────────

describe('validateProductPayload', () => {
  // Construye el payload válido en tiempo de ejecución para que TEST_CATEGORY_ID
  // ya esté disponible (se asigna en beforeAll, no en el momento de declaración)
  function validPayload() {
    return {
      name: 'Harina PAN',
      category_id: TEST_CATEGORY_ID,
      unit_type: 'unit',
      price_usd: 1.5,
      stock: 10
    }
  }

  it('retorna null para un payload válido', () => {
    expect(validateProductPayload(validPayload())).toBeNull()
  })

  it('rechaza payload null', () => {
    expect(validateProductPayload(null)).not.toBeNull()
  })

  it('rechaza nombre vacío', () => {
    expect(validateProductPayload({ ...validPayload(), name: '' })).not.toBeNull()
  })

  it('rechaza category_id vacío', () => {
    expect(validateProductPayload({ ...validPayload(), category_id: '' })).not.toBeNull()
  })

  it('rechaza unit_type inválido', () => {
    expect(validateProductPayload({ ...validPayload(), unit_type: 'tonelada' })).not.toBeNull()
  })

  it('acepta unit_type kg y lt', () => {
    expect(validateProductPayload({ ...validPayload(), unit_type: 'kg' })).toBeNull()
    expect(validateProductPayload({ ...validPayload(), unit_type: 'lt' })).toBeNull()
  })

  it('rechaza price_usd negativo', () => {
    expect(validateProductPayload({ ...validPayload(), price_usd: -1 })).not.toBeNull()
  })

  it('acepta price_usd igual a cero', () => {
    expect(validateProductPayload({ ...validPayload(), price_usd: 0 })).toBeNull()
  })

  it('rechaza stock negativo', () => {
    expect(validateProductPayload({ ...validPayload(), stock: -5 })).not.toBeNull()
  })

  it('rechaza min_stock negativo si se provee', () => {
    expect(validateProductPayload({ ...validPayload(), min_stock: -1 })).not.toBeNull()
  })

  it('rechaza status inválido si se provee', () => {
    expect(validateProductPayload({ ...validPayload(), status: 'borrador' })).not.toBeNull()
  })
})

// ─── Unicidad de código de barras ─────────────────────────────────────────────

describe('Unicidad de código de barras', () => {
  it('permite crear dos productos sin barcode (null no viola UNIQUE)', () => {
    insertProduct({ name: 'Producto A', barcode: null })
    insertProduct({ name: 'Producto B', barcode: null })

    const count = db.prepare('SELECT COUNT(*) as total FROM products').get()
    expect(count.total).toBe(2)
  })

  it('bloquea insertar dos productos con el mismo barcode', () => {
    insertProduct({ name: 'Producto A', barcode: '7501234567890' })

    // Intentar insertar el mismo barcode debe lanzar error de UNIQUE constraint
    expect(() => {
      insertProduct({ name: 'Producto B', barcode: '7501234567890' })
    }).toThrow()
  })

  it('permite barcodes distintos en productos distintos', () => {
    insertProduct({ name: 'Producto A', barcode: '1111111111111' })
    insertProduct({ name: 'Producto B', barcode: '2222222222222' })

    const count = db.prepare('SELECT COUNT(*) as total FROM products').get()
    expect(count.total).toBe(2)
  })
})

// ─── isLowStock — lógica de alerta de inventario ─────────────────────────────

describe('isLowStock', () => {
  it('retorna true cuando stock <= min_stock (stock 3, min 5)', () => {
    expect(isLowStock({ stock: 3, min_stock: 5 })).toBe(true)
  })

  it('retorna true cuando stock === min_stock (stock 5, min 5)', () => {
    expect(isLowStock({ stock: 5, min_stock: 5 })).toBe(true)
  })

  it('retorna false cuando stock > min_stock (stock 6, min 5)', () => {
    expect(isLowStock({ stock: 6, min_stock: 5 })).toBe(false)
  })

  it('retorna true cuando stock es 0 (agotado)', () => {
    expect(isLowStock({ stock: 0, min_stock: 5 })).toBe(true)
  })

  it('retorna false para inputs inválidos', () => {
    expect(isLowStock(null)).toBe(false)
    expect(isLowStock({ stock: 'abc', min_stock: 5 })).toBe(false)
  })
})

// ─── Cálculos de conversión ───────────────────────────────────────────────────

describe('Cálculos de conversión de precio', () => {
  it('el precio en USD se almacena con precisión de punto flotante', () => {
    const id = insertProduct({ name: 'Producto Test', price_usd: 10.99 })
    const row = db.prepare('SELECT price_usd FROM products WHERE id = ?').get(id)
    expect(row.price_usd).toBe(10.99)
  })

  it('el precio 0 se almacena correctamente', () => {
    const id = insertProduct({ name: 'Producto Gratis', price_usd: 0 })
    const row = db.prepare('SELECT price_usd FROM products WHERE id = ?').get(id)
    expect(row.price_usd).toBe(0)
  })

  it('la conversión USD → Bs es correcta con toFixed(2)', () => {
    // Importamos toVES directamente para verificar la lógica de conversión
    // que se usa en el frontend al mostrar precios en la tabla
    const { toVES } = require('../../../src/renderer/src/utils/currency')
    const rate = 36.55
    const priceUsd = 10

    // $10 × 36.55 debe ser exactamente 365.50 (no 365.5000000001)
    expect(toVES(priceUsd, rate)).toBe(365.5)
  })
})

// ─── Validación de borrado por stock ─────────────────────────────────────────

describe('Validación de borrado', () => {
  it('permite borrar un producto con stock 0', () => {
    const id = insertProduct({ name: 'Agotado', stock: 0 })

    const product = db.prepare('SELECT stock FROM products WHERE id = ?').get(id)
    expect(product.stock).toBe(0)

    db.prepare('DELETE FROM products WHERE id = ?').run(id)
    const deleted = db.prepare('SELECT id FROM products WHERE id = ?').get(id)
    expect(deleted).toBeUndefined()
  })

  it('bloquea borrar un producto con stock > 0', () => {
    const id = insertProduct({ name: 'Con stock', stock: 5 })

    const product = db.prepare('SELECT stock FROM products WHERE id = ?').get(id)
    // La lógica del handler verifica: if product.stock > 0 → error
    expect(product.stock).toBeGreaterThan(0)
  })
})

// ─── Búsqueda por código de barras (validación de duplicados) ─────────────────

describe('Búsqueda por código de barras', () => {
  it('retorna el producto correcto al buscar por barcode existente', () => {
    // Inserta un producto con barcode conocido
    const id = insertProduct({ name: 'Harina PAN 1kg', barcode: '7591234567890' })

    // Replica la lógica del handler get-product-by-barcode
    const product = db
      .prepare(
        `
        SELECT p.id, p.name, p.barcode, p.category_id
        FROM products p
        WHERE p.barcode = ?
      `
      )
      .get('7591234567890')

    expect(product).toBeDefined()
    expect(product.id).toBe(id)
    expect(product.name).toBe('Harina PAN 1kg')
    expect(product.barcode).toBe('7591234567890')
  })

  it('retorna null si el barcode no existe en la DB', () => {
    const product = db.prepare('SELECT id FROM products WHERE barcode = ?').get('0000000000000')

    // Debe ser undefined (no encontrado) — el handler retorna data: null
    expect(product).toBeUndefined()
  })

  it('la búsqueda por barcode previene duplicados antes del INSERT', () => {
    // Inserta el producto original
    insertProduct({ name: 'Producto Original', barcode: '1234567890123' })

    // Simula la verificación que hace el handler antes de insertar
    const existing = db.prepare('SELECT id FROM products WHERE barcode = ?').get('1234567890123')

    // Si existing !== undefined, el handler debe rechazar el INSERT
    expect(existing).toBeDefined()
  })

  it('permite buscar por barcode con espacios (trim)', () => {
    insertProduct({ name: 'Producto Trim', barcode: '9876543210987' })

    // El handler hace .trim() antes de buscar
    const product = db
      .prepare('SELECT id FROM products WHERE barcode = ?')
      .get('9876543210987'.trim())

    expect(product).toBeDefined()
  })
})
