import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { v4 as uuidv4 } from 'uuid'
import { DatabaseManager } from '../../../src/main/db/databaseManager'
import {
  validateAdjustPayload,
  VALID_MOVEMENT_TYPES
} from '../../../src/main/ipc/inventoryHandlers'

/**
 * Tests de integración para la gestión de ajustes de inventario (mermas).
 * Usan DB en memoria para aislar el estado entre ejecuciones.
 */

let manager
let db
let TEST_USER_ID
let TEST_CATEGORY_ID

beforeAll(() => {
  manager = new DatabaseManager()
  manager.connect(':memory:')
  db = manager.getDb()

  // Inserta usuario y categoría de prueba
  TEST_USER_ID = uuidv4()
  TEST_CATEGORY_ID = uuidv4()

  db.prepare('INSERT INTO users (id, username, password_hash, role) VALUES (?, ?, ?, ?)').run(
    TEST_USER_ID,
    'admin_test',
    'hash',
    'admin'
  )

  db.prepare(
    `
    INSERT INTO categories (id, name, description, parent_id, color, icon, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `
  ).run(TEST_CATEGORY_ID, 'Test', null, null, '#6366f1', '📦', new Date().toISOString())
})

afterAll(() => {
  manager.close()
})

beforeEach(() => {
  // Limpia productos y movimientos antes de cada test
  db.prepare('DELETE FROM inventory_movements').run()
  db.prepare('DELETE FROM product_bundles').run()
  db.prepare('DELETE FROM products').run()
})

// ─── Utilidad: inserta un producto de prueba ──────────────────────────────────

function insertProduct({ name = 'Producto Test', stock = 20, is_combo = 0 } = {}) {
  const id = uuidv4()
  db.prepare(
    `
    INSERT INTO products (id, category_id, name, unit_type, price_usd, stock, min_stock, status, is_combo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `
  ).run(id, TEST_CATEGORY_ID, name, 'unit', 1.0, stock, 5, 'active', is_combo)
  return id
}

/**
 * Replica la lógica del handler adjust-stock sin ipcMain.
 * Permite testear la transacción directamente sobre la DB en memoria.
 */
function adjustStock(db, { productId, userId, type, quantity, notes = null }) {
  const product = db
    .prepare('SELECT id, name, stock, is_combo FROM products WHERE id = ?')
    .get(productId)
  if (!product) return { success: false, error: 'El producto no existe.' }
  if (product.is_combo)
    return { success: false, error: 'Los combos no pueden ajustarse directamente.' }

  const user = db.prepare('SELECT id FROM users WHERE id = ?').get(userId)
  if (!user) return { success: false, error: 'El usuario no existe.' }

  const stockDelta = type === 'correction' ? -quantity : -Math.abs(quantity)
  const newStock = product.stock + stockDelta

  if (newStock < 0 && type !== 'correction') {
    return { success: false, error: `Stock insuficiente. Stock actual: ${product.stock}.` }
  }

  const now = new Date().toISOString()
  const movementId = uuidv4()

  const adjust = db.transaction(() => {
    db.prepare(
      `
      INSERT INTO inventory_movements (id, product_id, user_id, type, quantity, notes, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `
    ).run(movementId, productId, userId, type, stockDelta, notes, now)

    db.prepare('UPDATE products SET stock = ? WHERE id = ?').run(newStock, productId)
  })

  adjust()
  return {
    success: true,
    data: { movementId, previousStock: product.stock, newStock, delta: stockDelta }
  }
}

// ─── validateAdjustPayload ────────────────────────────────────────────────────

describe('validateAdjustPayload', () => {
  it('retorna null para un payload válido de merma', () => {
    expect(
      validateAdjustPayload({
        productId: uuidv4(),
        userId: TEST_USER_ID,
        type: 'damaged',
        quantity: 3
      })
    ).toBeNull()
  })

  it('retorna null para una corrección con cantidad negativa (suma stock)', () => {
    expect(
      validateAdjustPayload({
        productId: uuidv4(),
        userId: TEST_USER_ID,
        type: 'correction',
        quantity: -5
      })
    ).toBeNull()
  })

  it('rechaza payload null', () => {
    expect(validateAdjustPayload(null)).not.toBeNull()
  })

  it('rechaza productId vacío', () => {
    expect(
      validateAdjustPayload({ productId: '', userId: TEST_USER_ID, type: 'damaged', quantity: 1 })
    ).not.toBeNull()
  })

  it('rechaza userId vacío', () => {
    expect(
      validateAdjustPayload({ productId: uuidv4(), userId: '', type: 'damaged', quantity: 1 })
    ).not.toBeNull()
  })

  it('rechaza tipo inválido', () => {
    expect(
      validateAdjustPayload({
        productId: uuidv4(),
        userId: TEST_USER_ID,
        type: 'robo',
        quantity: 1
      })
    ).not.toBeNull()
  })

  it('rechaza cantidad cero en merma', () => {
    expect(
      validateAdjustPayload({
        productId: uuidv4(),
        userId: TEST_USER_ID,
        type: 'damaged',
        quantity: 0
      })
    ).not.toBeNull()
  })

  it('rechaza cantidad negativa en merma (solo correction puede ser negativa)', () => {
    expect(
      validateAdjustPayload({
        productId: uuidv4(),
        userId: TEST_USER_ID,
        type: 'expired',
        quantity: -2
      })
    ).not.toBeNull()
  })

  it('rechaza corrección con cantidad cero', () => {
    expect(
      validateAdjustPayload({
        productId: uuidv4(),
        userId: TEST_USER_ID,
        type: 'correction',
        quantity: 0
      })
    ).not.toBeNull()
  })

  it('acepta todos los tipos válidos', () => {
    for (const type of VALID_MOVEMENT_TYPES) {
      const qty = type === 'correction' ? -1 : 1
      expect(
        validateAdjustPayload({ productId: uuidv4(), userId: TEST_USER_ID, type, quantity: qty })
      ).toBeNull()
    }
  })
})

// ─── Test de Transacción: stock se descuenta y se inserta en inventory_movements ─

describe('Transacción de ajuste de stock', () => {
  it('descuenta el stock y registra el movimiento en una sola transacción', () => {
    const productId = insertProduct({ stock: 20 })

    const result = adjustStock(db, {
      productId,
      userId: TEST_USER_ID,
      type: 'damaged',
      quantity: 5
    })

    expect(result.success).toBe(true)
    expect(result.data.previousStock).toBe(20)
    expect(result.data.newStock).toBe(15)
    expect(result.data.delta).toBe(-5)

    // Verifica que el stock se actualizó en la tabla products
    const product = db.prepare('SELECT stock FROM products WHERE id = ?').get(productId)
    expect(product.stock).toBe(15)

    // Verifica que el movimiento se insertó en inventory_movements
    const movement = db
      .prepare('SELECT * FROM inventory_movements WHERE id = ?')
      .get(result.data.movementId)
    expect(movement).toBeDefined()
    expect(movement.type).toBe('damaged')
    expect(movement.quantity).toBe(-5)
    expect(movement.user_id).toBe(TEST_USER_ID)
  })

  it('guarda las notas del ajuste correctamente', () => {
    const productId = insertProduct({ stock: 10 })

    const result = adjustStock(db, {
      productId,
      userId: TEST_USER_ID,
      type: 'expired',
      quantity: 2,
      notes: 'Lote vencido enero'
    })

    const movement = db
      .prepare('SELECT notes FROM inventory_movements WHERE id = ?')
      .get(result.data.movementId)
    expect(movement.notes).toBe('Lote vencido enero')
  })

  it('bloquea el ajuste si el stock resultante sería negativo', () => {
    const productId = insertProduct({ stock: 3 })

    const result = adjustStock(db, {
      productId,
      userId: TEST_USER_ID,
      type: 'damaged',
      quantity: 5
    })

    expect(result.success).toBe(false)
    expect(result.error).toContain('Stock insuficiente')

    // Verifica que el stock NO cambió
    const product = db.prepare('SELECT stock FROM products WHERE id = ?').get(productId)
    expect(product.stock).toBe(3)

    // Verifica que NO se insertó ningún movimiento
    const count = db
      .prepare('SELECT COUNT(*) as total FROM inventory_movements WHERE product_id = ?')
      .get(productId)
    expect(count.total).toBe(0)
  })
})

// ─── Test de Restricción: no permite ajustar combos ──────────────────────────

describe('Restricción: combos no pueden ajustarse', () => {
  it('retorna error al intentar ajustar un combo', () => {
    const comboId = insertProduct({ name: 'Combo Test', stock: 0, is_combo: 1 })

    const result = adjustStock(db, {
      productId: comboId,
      userId: TEST_USER_ID,
      type: 'damaged',
      quantity: 1
    })

    expect(result.success).toBe(false)
    expect(result.error).toContain('combo')
  })

  it('no inserta ningún movimiento al intentar ajustar un combo', () => {
    const comboId = insertProduct({ name: 'Combo Test 2', stock: 0, is_combo: 1 })

    adjustStock(db, { productId: comboId, userId: TEST_USER_ID, type: 'damaged', quantity: 1 })

    const count = db
      .prepare('SELECT COUNT(*) as total FROM inventory_movements WHERE product_id = ?')
      .get(comboId)
    expect(count.total).toBe(0)
  })
})

// ─── Test de Corrección: permite sumar stock ──────────────────────────────────

describe('Corrección de stock', () => {
  it('suma stock cuando la cantidad de corrección es negativa', () => {
    const productId = insertProduct({ stock: 10 })

    // quantity = -5 en correction significa "sumar 5 al stock"
    const result = adjustStock(db, {
      productId,
      userId: TEST_USER_ID,
      type: 'correction',
      quantity: -5
    })

    expect(result.success).toBe(true)
    expect(result.data.newStock).toBe(15) // 10 + 5 = 15

    const product = db.prepare('SELECT stock FROM products WHERE id = ?').get(productId)
    expect(product.stock).toBe(15)
  })

  it('resta stock cuando la cantidad de corrección es positiva', () => {
    const productId = insertProduct({ stock: 10 })

    const result = adjustStock(db, {
      productId,
      userId: TEST_USER_ID,
      type: 'correction',
      quantity: 3
    })

    expect(result.success).toBe(true)
    expect(result.data.newStock).toBe(7) // 10 - 3 = 7
  })

  it('permite corrección que deja el stock en cero', () => {
    const productId = insertProduct({ stock: 5 })

    const result = adjustStock(db, {
      productId,
      userId: TEST_USER_ID,
      type: 'correction',
      quantity: 5
    })

    expect(result.success).toBe(true)
    expect(result.data.newStock).toBe(0)
  })

  it('permite corrección que deja el stock negativo (ajuste contable)', () => {
    const productId = insertProduct({ stock: 2 })

    // Una corrección puede dejar stock negativo (diferencia de inventario)
    const result = adjustStock(db, {
      productId,
      userId: TEST_USER_ID,
      type: 'correction',
      quantity: 10
    })

    expect(result.success).toBe(true)
    expect(result.data.newStock).toBe(-8)
  })

  it('el movimiento registra el delta correcto en el histórico', () => {
    const productId = insertProduct({ stock: 10 })

    const result = adjustStock(db, {
      productId,
      userId: TEST_USER_ID,
      type: 'correction',
      quantity: -5
    })

    const movement = db
      .prepare('SELECT quantity FROM inventory_movements WHERE id = ?')
      .get(result.data.movementId)
    // delta = -(-5) = +5 (suma al stock)
    expect(movement.quantity).toBe(5)
  })
})

// ─── Historial de movimientos ─────────────────────────────────────────────────

describe('Historial de movimientos', () => {
  it('acumula múltiples movimientos para el mismo producto', () => {
    const productId = insertProduct({ stock: 50 })

    adjustStock(db, { productId, userId: TEST_USER_ID, type: 'damaged', quantity: 5 })
    adjustStock(db, { productId, userId: TEST_USER_ID, type: 'expired', quantity: 3 })
    adjustStock(db, { productId, userId: TEST_USER_ID, type: 'donation', quantity: 2 })

    const count = db
      .prepare('SELECT COUNT(*) as total FROM inventory_movements WHERE product_id = ?')
      .get(productId)
    expect(count.total).toBe(3)

    // Stock final: 50 - 5 - 3 - 2 = 40
    const product = db.prepare('SELECT stock FROM products WHERE id = ?').get(productId)
    expect(product.stock).toBe(40)
  })
})
