import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { v4 as uuidv4 } from 'uuid'
import { DatabaseManager } from '../../../src/main/db/databaseManager'

/**
 * Tests de integración para los handlers de analíticas (Tarea 9).
 * Usan DB en memoria para aislar el estado entre ejecuciones.
 */

let manager
let db
let TEST_USER_ID
let TEST_SHIFT_ID
let TEST_CATEGORY_ID

beforeAll(() => {
  manager = new DatabaseManager()
  manager.connect(':memory:')
  db = manager.getDb()

  TEST_USER_ID = uuidv4()
  TEST_SHIFT_ID = uuidv4()
  TEST_CATEGORY_ID = uuidv4()

  db.prepare('INSERT INTO users (id, username, password_hash, role) VALUES (?, ?, ?, ?)').run(
    TEST_USER_ID, 'admin_test', 'hash', 'admin'
  )
  db.prepare(
    `INSERT INTO categories (id, name, description, parent_id, color, icon, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(TEST_CATEGORY_ID, 'Test', null, null, '#6366f1', '📦', new Date().toISOString())
  db.prepare(
    `INSERT INTO cash_shifts (id, user_id, opening_time, opening_balance, status)
     VALUES (?, ?, ?, ?, 'open')`
  ).run(TEST_SHIFT_ID, TEST_USER_ID, new Date().toISOString(), 0)
})

afterAll(() => {
  manager.close()
})

beforeEach(() => {
  // Limpia en orden FK antes de cada test
  db.prepare('DELETE FROM sale_payments').run()
  db.prepare('DELETE FROM sale_items').run()
  db.prepare('DELETE FROM sales').run()
  db.prepare('DELETE FROM inventory_movements').run()
  db.prepare('DELETE FROM product_bundles').run()
  db.prepare('DELETE FROM products').run()
})

// ─── Utilidades ───────────────────────────────────────────────────────────────

function insertProduct({ name, price = 5, stock = 50, minStock = 5 } = {}) {
  const id = uuidv4()
  db.prepare(
    `INSERT INTO products (id, category_id, name, unit_type, price_usd, stock, min_stock, status, is_combo)
     VALUES (?, ?, ?, 'unit', ?, ?, ?, 'active', 0)`
  ).run(id, TEST_CATEGORY_ID, name, price, stock, minStock)
  return id
}

function insertSaleWithItems(items, daysAgo = 0, status = 'completed') {
  const saleId = uuidv4()
  const date = new Date()
  date.setDate(date.getDate() - daysAgo)
  const now = date.toISOString()

  const totalUsd = items.reduce((s, i) => s + i.price * i.qty, 0)

  db.prepare(
    `INSERT INTO sales (id, user_id, shift_id, total_usd, exchange_rate, total_bs, created_at, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(saleId, TEST_USER_ID, TEST_SHIFT_ID, totalUsd, 47.15, totalUsd * 47.15, now, status)

  for (const item of items) {
    db.prepare(
      `INSERT INTO sale_items (id, sale_id, product_id, quantity, price_usd, total_usd)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(uuidv4(), saleId, item.productId, item.qty, item.price, item.price * item.qty)
  }

  db.prepare(
    `INSERT INTO sale_payments (id, sale_id, method, amount_usd, amount_bs, exchange_rate, created_at)
     VALUES (?, ?, 'CASH_USD', ?, ?, ?, ?)`
  ).run(uuidv4(), saleId, totalUsd, 0, 47.15, now)

  return saleId
}

// ─── Replica de getDashboardData ──────────────────────────────────────────────

function getDashboardData(db) {
  const todayStart = new Date()
  todayStart.setHours(0, 0, 0, 0)
  const todayISO = todayStart.toISOString()

  const yesterdayStart = new Date(todayStart)
  yesterdayStart.setDate(yesterdayStart.getDate() - 1)
  const yesterdayISO = yesterdayStart.toISOString()

  const thirtyDaysAgo = new Date()
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30)
  const thirtyDaysISO = thirtyDaysAgo.toISOString()

  const todaySales = db.prepare(
    `SELECT ROUND(COALESCE(SUM(total_usd), 0), 2) AS total_usd, COUNT(*) AS transactions
     FROM sales WHERE status = 'completed' AND created_at >= ?`
  ).get(todayISO)

  const topProducts = db.prepare(
    `SELECT p.id, p.name,
            ROUND(SUM(si.quantity), 2) AS total_qty,
            ROUND(SUM(si.total_usd), 2) AS total_usd
     FROM sale_items si
     JOIN products p ON p.id = si.product_id
     JOIN sales s ON s.id = si.sale_id
     WHERE s.status = 'completed' AND s.created_at >= ?
     GROUP BY p.id
     ORDER BY total_qty DESC
     LIMIT 5`
  ).all(thirtyDaysISO)

  return { success: true, data: { today: todaySales, topProducts } }
}

// ─── Replica de getLowStock ───────────────────────────────────────────────────

function getLowStock(db) {
  const products = db.prepare(
    `SELECT p.id, p.name, p.stock, p.min_stock, c.name AS category_name
     FROM products p
     LEFT JOIN categories c ON c.id = p.category_id
     WHERE p.status = 'active' AND p.is_combo = 0
       AND p.stock <= COALESCE(p.min_stock, 5)
     ORDER BY p.stock ASC, p.name ASC`
  ).all()
  return { success: true, data: products }
}

// ─── Tests: Top 5 productos ───────────────────────────────────────────────────

describe('analytics:get-dashboard-data — top products', () => {
  it('retorna array vacío si no hay ventas', () => {
    const result = getDashboardData(db)
    expect(result.success).toBe(true)
    expect(result.data.topProducts).toHaveLength(0)
    expect(result.data.today.total_usd).toBe(0)
    expect(result.data.today.transactions).toBe(0)
  })

  it('identifica correctamente el producto más vendido', () => {
    const prodA = insertProduct({ name: 'Producto A', price: 2, stock: 100 })
    const prodB = insertProduct({ name: 'Producto B', price: 3, stock: 100 })

    // Producto A: 10 unidades en total
    insertSaleWithItems([{ productId: prodA, qty: 6, price: 2 }])
    insertSaleWithItems([{ productId: prodA, qty: 4, price: 2 }])
    // Producto B: 3 unidades
    insertSaleWithItems([{ productId: prodB, qty: 3, price: 3 }])

    const result = getDashboardData(db)
    expect(result.data.topProducts[0].name).toBe('Producto A')
    expect(result.data.topProducts[0].total_qty).toBe(10)
    expect(result.data.topProducts[1].name).toBe('Producto B')
    expect(result.data.topProducts[1].total_qty).toBe(3)
  })

  it('retorna máximo 5 productos aunque haya más', () => {
    for (let i = 1; i <= 7; i++) {
      const id = insertProduct({ name: `Prod ${i}`, price: 1, stock: 100 })
      insertSaleWithItems([{ productId: id, qty: i, price: 1 }])
    }

    const result = getDashboardData(db)
    expect(result.data.topProducts).toHaveLength(5)
  })

  it('ignora ventas anuladas en el top de productos', () => {
    const prodA = insertProduct({ name: 'Prod Anulado', price: 5, stock: 100 })
    const prodB = insertProduct({ name: 'Prod Valido', price: 5, stock: 100 })

    // Venta anulada con 20 uds de A
    insertSaleWithItems([{ productId: prodA, qty: 20, price: 5 }], 0, 'annulled')
    // Venta completada con 3 uds de B
    insertSaleWithItems([{ productId: prodB, qty: 3, price: 5 }], 0, 'completed')

    const result = getDashboardData(db)
    // Solo debe aparecer el producto B (la venta de A está anulada)
    expect(result.data.topProducts).toHaveLength(1)
    expect(result.data.topProducts[0].name).toBe('Prod Valido')
  })

  it('acumula correctamente ventas del mismo producto en múltiples transacciones', () => {
    const prod = insertProduct({ name: 'Prod Acumulado', price: 1, stock: 200 })

    insertSaleWithItems([{ productId: prod, qty: 5, price: 1 }])
    insertSaleWithItems([{ productId: prod, qty: 8, price: 1 }])
    insertSaleWithItems([{ productId: prod, qty: 3, price: 1 }])

    const result = getDashboardData(db)
    expect(result.data.topProducts[0].total_qty).toBe(16) // 5 + 8 + 3
  })
})

// ─── Tests: Low stock alerts ──────────────────────────────────────────────────

describe('analytics:get-low-stock', () => {
  it('detecta un producto con stock 0 (agotado)', () => {
    insertProduct({ name: 'Producto Agotado', stock: 0, minStock: 5 })

    const result = getLowStock(db)
    expect(result.success).toBe(true)
    expect(result.data).toHaveLength(1)
    expect(result.data[0].name).toBe('Producto Agotado')
    expect(result.data[0].stock).toBe(0)
  })

  it('detecta producto con stock igual al mínimo', () => {
    insertProduct({ name: 'Prod En Minimo', stock: 5, minStock: 5 })

    const result = getLowStock(db)
    expect(result.data.some((p) => p.name === 'Prod En Minimo')).toBe(true)
  })

  it('no incluye productos con stock por encima del mínimo', () => {
    insertProduct({ name: 'Prod OK', stock: 20, minStock: 5 })

    const result = getLowStock(db)
    expect(result.data.some((p) => p.name === 'Prod OK')).toBe(false)
  })

  it('ordena los productos por stock ascendente (agotados primero)', () => {
    insertProduct({ name: 'Prod Stock 3', stock: 3, minStock: 5 })
    insertProduct({ name: 'Prod Stock 0', stock: 0, minStock: 5 })
    insertProduct({ name: 'Prod Stock 1', stock: 1, minStock: 5 })

    const result = getLowStock(db)
    expect(result.data[0].stock).toBe(0)
    expect(result.data[1].stock).toBe(1)
    expect(result.data[2].stock).toBe(3)
  })

  it('retorna array vacío si todos los productos tienen stock suficiente', () => {
    insertProduct({ name: 'Prod Suficiente', stock: 100, minStock: 5 })

    const result = getLowStock(db)
    expect(result.data).toHaveLength(0)
  })

  it('no incluye combos en las alertas de stock', () => {
    // Inserta un combo directamente
    const comboId = uuidv4()
    db.prepare(
      `INSERT INTO products (id, category_id, name, unit_type, price_usd, stock, min_stock, status, is_combo)
       VALUES (?, ?, 'Combo Test', 'unit', 10, 0, 5, 'active', 1)`
    ).run(comboId, TEST_CATEGORY_ID)

    const result = getLowStock(db)
    // El combo no debe aparecer aunque tenga stock 0
    expect(result.data.some((p) => p.name === 'Combo Test')).toBe(false)
  })
})
