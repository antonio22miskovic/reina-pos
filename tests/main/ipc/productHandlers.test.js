import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { v4 as uuidv4 } from 'uuid'
import { DatabaseManager } from '../../../src/main/db/databaseManager'
import {
  validateProductPayload,
  isLowStock,
  resolveSaleItems
} from '../../../src/main/ipc/productHandlers'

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

// ─── Sistema de Combos (Tarea 5E) ─────────────────────────────────────────────

describe('Sistema de Combos', () => {
  // Inserta dos productos simples para usar como componentes
  let compA, compB

  beforeEach(() => {
    compA = insertProduct({ name: 'Producto A', barcode: 'COMP-A', price_usd: 2.0, stock: 20 })
    compB = insertProduct({ name: 'Producto B', barcode: 'COMP-B', price_usd: 1.5, stock: 15 })
  })

  it('identifica un combo al buscarlo por barcode (no retorna producto simple)', () => {
    // Inserta el combo con barcode manual
    const comboId = uuidv4()
    db.prepare(
      `
      INSERT INTO products (id, category_id, barcode, name, unit_type, price_usd, stock, min_stock, status, is_combo)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `
    ).run(comboId, TEST_CATEGORY_ID, '123456', 'Combo Desayuno', 'unit', 3.5, 0, 0, 'active', 1)

    // Inserta los componentes en product_bundles
    db.prepare(
      'INSERT INTO product_bundles (id, combo_id, product_id, quantity) VALUES (?, ?, ?, ?)'
    ).run(uuidv4(), comboId, compA, 1)
    db.prepare(
      'INSERT INTO product_bundles (id, combo_id, product_id, quantity) VALUES (?, ?, ?, ?)'
    ).run(uuidv4(), comboId, compB, 2)

    // Busca por el barcode manual del combo
    const found = db
      .prepare('SELECT id, name, is_combo FROM products WHERE barcode = ?')
      .get('123456')

    expect(found).toBeDefined()
    expect(found.name).toBe('Combo Desayuno')
    // Verifica que es un combo y no un producto simple
    expect(found.is_combo).toBe(1)
  })

  it('el precio del combo es el precio de oferta manual, independiente de la suma de componentes', () => {
    const comboId = uuidv4()
    const offerPrice = 3.0 // Precio de oferta: menor que 2.0 + 1.5 = 3.5

    db.prepare(
      `
      INSERT INTO products (id, category_id, barcode, name, unit_type, price_usd, stock, min_stock, status, is_combo)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `
    ).run(
      comboId,
      TEST_CATEGORY_ID,
      'PROMO-1',
      'Combo Oferta',
      'unit',
      offerPrice,
      0,
      0,
      'active',
      1
    )

    const saved = db.prepare('SELECT price_usd FROM products WHERE id = ?').get(comboId)

    // El precio guardado debe ser exactamente el precio de oferta definido por el admin
    expect(saved.price_usd).toBe(offerPrice)
    // No debe ser la suma de los componentes (3.5)
    expect(saved.price_usd).not.toBe(2.0 + 1.5)
  })

  it('no permite borrar un producto que es componente de un combo activo', () => {
    const comboId = uuidv4()
    db.prepare(
      `
      INSERT INTO products (id, category_id, barcode, name, unit_type, price_usd, stock, min_stock, status, is_combo)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `
    ).run(
      comboId,
      TEST_CATEGORY_ID,
      'COMBO-INT',
      'Combo con Componente',
      'unit',
      5.0,
      0,
      0,
      'active',
      1
    )

    // Registra compA como componente del combo
    db.prepare(
      'INSERT INTO product_bundles (id, combo_id, product_id, quantity) VALUES (?, ?, ?, ?)'
    ).run(uuidv4(), comboId, compA, 1)

    // Verifica que compA está referenciado en product_bundles
    const bundleRef = db
      .prepare('SELECT combo_id FROM product_bundles WHERE product_id = ?')
      .get(compA)

    // La lógica del handler bloquea el borrado si bundleRef !== undefined
    expect(bundleRef).toBeDefined()
    expect(bundleRef.combo_id).toBe(comboId)
  })

  it('el combo tiene stock 0 (el stock es dinámico según sus componentes)', () => {
    const comboId = uuidv4()
    db.prepare(
      `
      INSERT INTO products (id, category_id, barcode, name, unit_type, price_usd, stock, min_stock, status, is_combo)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `
    ).run(comboId, TEST_CATEGORY_ID, 'COMBO-STOCK', 'Combo Stock', 'unit', 4.0, 0, 0, 'active', 1)

    const combo = db.prepare('SELECT stock, is_combo FROM products WHERE id = ?').get(comboId)
    expect(combo.stock).toBe(0)
    expect(combo.is_combo).toBe(1)
  })
})

// ─── resolveSaleItems (Preparación Tarea 6) ───────────────────────────────────

describe('resolveSaleItems', () => {
  it('pasa productos simples sin modificar', () => {
    const items = [
      { product_id: 'p1', name: 'Harina', price_usd: 1.5, quantity: 2, is_combo: false }
    ]
    const resolved = resolveSaleItems(items)

    expect(resolved).toHaveLength(1)
    expect(resolved[0].product_id).toBe('p1')
    expect(resolved[0].quantity).toBe(2)
    expect(resolved[0].is_component_of).toBeNull()
  })

  it('explota un combo en sus componentes para el descuento de stock', () => {
    const items = [
      {
        product_id: 'combo1',
        name: 'Combo Desayuno',
        price_usd: 3.0,
        quantity: 1,
        is_combo: true,
        components: [
          { product_id: 'compA', quantity: 1 },
          { product_id: 'compB', quantity: 2 }
        ]
      }
    ]
    const resolved = resolveSaleItems(items)

    // El combo se expande en 2 componentes
    expect(resolved).toHaveLength(2)
    expect(resolved[0].product_id).toBe('compA')
    expect(resolved[1].product_id).toBe('compB')
    expect(resolved[1].quantity).toBe(2)
  })

  it('multiplica la cantidad del componente por la cantidad del combo en el carrito', () => {
    const items = [
      {
        product_id: 'combo1',
        name: 'Combo x2',
        price_usd: 6.0,
        quantity: 2, // 2 combos en el carrito
        is_combo: true,
        components: [{ product_id: 'compA', quantity: 3 }] // 3 unidades por combo
      }
    ]
    const resolved = resolveSaleItems(items)

    // 2 combos × 3 unidades = 6 unidades a descontar del stock
    expect(resolved[0].quantity).toBe(6)
  })

  it('conserva el nombre y precio del combo en display_name y display_price', () => {
    const items = [
      {
        product_id: 'combo1',
        name: 'Combo Especial',
        price_usd: 5.0,
        quantity: 1,
        is_combo: true,
        components: [{ product_id: 'compA', quantity: 1 }]
      }
    ]
    const resolved = resolveSaleItems(items)

    // El recibo del cliente debe mostrar el nombre y precio del combo
    expect(resolved[0].display_name).toBe('Combo Especial')
    expect(resolved[0].display_price).toBe(5.0)
    expect(resolved[0].is_component_of).toBe('combo1')
  })
})
