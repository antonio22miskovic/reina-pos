import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest'

vi.mock('electron', () => ({
  ipcMain: { handle: vi.fn() }
}))

import { v4 as uuidv4 } from 'uuid'
import { DatabaseManager } from '../../../src/main/db/databaseManager'
import { validateSalePayload } from '../../../src/main/ipc/saleHandlers'
import { calculateIGTF } from '../../../src/main/services/ProductService'

/**
 * Tests del motor de ventas (Tarea 6A).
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
    TEST_USER_ID,
    'cajero_test',
    'hash',
    'cashier'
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
  // Limpia ventas y movimientos antes de cada test
  db.prepare('DELETE FROM inventory_movements').run()
  db.prepare('DELETE FROM sale_items').run()
  db.prepare('DELETE FROM sale_payments').run()
  db.prepare('DELETE FROM sales').run()
  db.prepare('DELETE FROM product_bundles').run()
  db.prepare('DELETE FROM products').run()
})

// ─── Utilidades ───────────────────────────────────────────────────────────────

function insertProduct({ name, price_usd = 1.0, stock = 20, is_combo = 0 } = {}) {
  const id = uuidv4()
  db.prepare(
    `INSERT INTO products (id, category_id, name, unit_type, price_usd, stock, min_stock, status, is_combo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, TEST_CATEGORY_ID, name, 'unit', price_usd, stock, 5, 'active', is_combo)
  return id
}

/**
 * Replica la lógica del handler sales:process-sale sin ipcMain.
 */
function processSale(db, payload) {
  const validationError = validateSalePayload(payload)
  if (validationError) return { success: false, error: validationError }

  const shift = db
    .prepare("SELECT id FROM cash_shifts WHERE id = ? AND status = 'open'")
    .get(payload.shiftId)
  if (!shift) return { success: false, error: 'El turno no existe o ya fue cerrado.' }

  const saleId = uuidv4()
  const now = new Date().toISOString()

  try {
    const processTx = db.transaction(() => {
      db.prepare(
        `INSERT INTO sales (id, user_id, shift_id, customer_id, total_usd, exchange_rate, total_bs, is_credit, credit_amount_usd, created_at)
        VALUES (@id, @user_id, @shift_id, @customer_id, @total_usd, @exchange_rate, @total_bs, @is_credit, @credit_amount_usd, @created_at)`
      ).run({
        id: saleId,
        user_id: payload.userId,
        shift_id: payload.shiftId,
        customer_id: payload.customerId ?? null,
        total_usd: payload.totalUsd,
        exchange_rate: payload.exchangeRate,
        total_bs: payload.totalVes,
        is_credit: payload.isCredit ? 1 : 0,
        credit_amount_usd: payload.creditAmountUsd ?? 0,
        created_at: now
      })

      if (payload.isCredit && payload.customerId && payload.creditAmountUsd > 0) {
        const creditRounded = Math.round(payload.creditAmountUsd * 100) / 100
        db.prepare(
          'UPDATE customers SET balance = ROUND(balance + ?, 2) WHERE id = ?'
        ).run(creditRounded, payload.customerId)
      }

      for (const payment of payload.payments) {
        const igtfAmount = payment.method === 'CASH_USD'
          ? calculateIGTF(payment.amountUsd || 0)
          : 0

        db.prepare(
          `INSERT INTO sale_payments (id, sale_id, method, amount_usd, amount_bs, exchange_rate, reference_code, igtf_amount, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          uuidv4(),
          saleId,
          payment.method,
          payment.amountUsd ?? 0,
          payment.amountVes ?? 0,
          payload.exchangeRate,
          payment.referenceCode ?? null,
          igtfAmount,
          now
        )
      }

      for (const item of payload.items) {
        const product = db
          .prepare('SELECT id, name, stock, is_combo FROM products WHERE id = ?')
          .get(item.productId)
        if (!product) throw new Error(`Producto no encontrado: ${item.productId}`)

        db.prepare(
          `INSERT INTO sale_items (id, sale_id, product_id, quantity, price_usd, total_usd)
          VALUES (?, ?, ?, ?, ?, ?)`
        ).run(
          uuidv4(),
          saleId,
          item.productId,
          item.quantity,
          item.priceUsd,
          Math.round(item.priceUsd * item.quantity * 100) / 100
        )

        if (product.is_combo) {
          const components = db
            .prepare(
              `SELECT pb.product_id, pb.quantity AS component_qty, p.stock AS component_stock, p.name AS component_name
            FROM product_bundles pb JOIN products p ON p.id = pb.product_id WHERE pb.combo_id = ?`
            )
            .all(item.productId)

          for (const comp of components) {
            const totalQty = comp.component_qty * item.quantity
            const newStock = comp.component_stock - totalQty
            if (newStock < 0) throw new Error(`Stock insuficiente para "${comp.component_name}"`)
            db.prepare('UPDATE products SET stock = ? WHERE id = ?').run(newStock, comp.product_id)
            db.prepare(
              `INSERT INTO inventory_movements (id, product_id, user_id, type, quantity, notes, created_at)
              VALUES (?, ?, ?, 'sale', ?, ?, ?)`
            ).run(
              uuidv4(),
              comp.product_id,
              payload.userId,
              -totalQty,
              `Venta #${saleId} (combo)`,
              now
            )
          }
        } else {
          const newStock = product.stock - item.quantity
          if (newStock < 0) throw new Error(`Stock insuficiente para "${product.name}"`)
          db.prepare('UPDATE products SET stock = ? WHERE id = ?').run(newStock, item.productId)
          db.prepare(
            `INSERT INTO inventory_movements (id, product_id, user_id, type, quantity, notes, created_at)
            VALUES (?, ?, ?, 'sale', ?, ?, ?)`
          ).run(uuidv4(), item.productId, payload.userId, -item.quantity, `Venta #${saleId}`, now)
        }
      }
    })

    processTx()
    return { success: true, data: { saleId } }
  } catch (error) {
    return { success: false, error: error.message }
  }
}

// ─── validateSalePayload ──────────────────────────────────────────────────────

describe('validateSalePayload', () => {
  it('acepta un payload válido', () => {
    expect(
      validateSalePayload({
        shiftId: TEST_SHIFT_ID,
        userId: TEST_USER_ID,
        items: [{ productId: uuidv4(), quantity: 1, priceUsd: 1.5 }],
        payments: [{ method: 'CASH_USD', amountUsd: 1.5 }],
        totalUsd: 1.5,
        totalVes: 55,
        exchangeRate: 36.55
      })
    ).toBeNull()
  })

  it('rechaza shiftId nulo o vacío', () => {
    expect(
      validateSalePayload({
        shiftId: null,
        userId: TEST_USER_ID,
        items: [{}],
        payments: [{}],
        totalUsd: 1,
        exchangeRate: 1
      })
    ).not.toBeNull()
    expect(
      validateSalePayload({
        shiftId: '',
        userId: TEST_USER_ID,
        items: [{}],
        payments: [{}],
        totalUsd: 1,
        exchangeRate: 1
      })
    ).not.toBeNull()
  })

  it('rechaza carrito vacío', () => {
    expect(
      validateSalePayload({
        shiftId: TEST_SHIFT_ID,
        userId: TEST_USER_ID,
        items: [],
        payments: [{}],
        totalUsd: 0,
        exchangeRate: 1
      })
    ).not.toBeNull()
  })

  it('rechaza método de pago inválido', () => {
    expect(
      validateSalePayload({
        shiftId: TEST_SHIFT_ID,
        userId: TEST_USER_ID,
        items: [{ productId: uuidv4(), quantity: 1, priceUsd: 1 }],
        payments: [{ method: 'BITCOIN' }],
        totalUsd: 1,
        exchangeRate: 1
      })
    ).not.toBeNull()
  })

  it('rechaza exchangeRate <= 0', () => {
    expect(
      validateSalePayload({
        shiftId: TEST_SHIFT_ID,
        userId: TEST_USER_ID,
        items: [{ productId: uuidv4(), quantity: 1, priceUsd: 1 }],
        payments: [{ method: 'CASH_USD' }],
        totalUsd: 1,
        exchangeRate: 0
      })
    ).not.toBeNull()
  })
})

// ─── Test de Snapshot de tasa ─────────────────────────────────────────────────

describe('Snapshot de tasa de cambio', () => {
  it('guarda el exchange_rate provisto en la venta (no la tasa actual)', () => {
    const productId = insertProduct({ name: 'Producto Test', price_usd: 10, stock: 5 })
    const snapshotRate = 47.15 // Tasa en el momento de la venta

    const result = processSale(db, {
      shiftId: TEST_SHIFT_ID,
      userId: TEST_USER_ID,
      items: [{ productId, quantity: 1, priceUsd: 10 }],
      payments: [{ method: 'CASH_USD', amountUsd: 10 }],
      totalUsd: 10,
      totalVes: 471.5,
      exchangeRate: snapshotRate
    })

    expect(result.success).toBe(true)

    const sale = db.prepare('SELECT exchange_rate FROM sales WHERE id = ?').get(result.data.saleId)
    // El snapshot debe ser exactamente la tasa provista, no otra
    expect(sale.exchange_rate).toBe(snapshotRate)
  })
})

// ─── Test de Explosión de Combo ───────────────────────────────────────────────

describe('Explosión de combo al vender', () => {
  it('vender un combo descuenta el stock de sus componentes base', () => {
    const compA = insertProduct({ name: 'Componente A', stock: 20 })
    const compB = insertProduct({ name: 'Componente B', stock: 15 })
    const comboId = insertProduct({ name: 'Combo Test', stock: 0, is_combo: 1 })

    // Registra los componentes del combo
    db.prepare(
      'INSERT INTO product_bundles (id, combo_id, product_id, quantity) VALUES (?, ?, ?, ?)'
    ).run(uuidv4(), comboId, compA, 2) // 2 unidades de A por combo
    db.prepare(
      'INSERT INTO product_bundles (id, combo_id, product_id, quantity) VALUES (?, ?, ?, ?)'
    ).run(uuidv4(), comboId, compB, 1) // 1 unidad de B por combo

    // Vende 1 combo
    const result = processSale(db, {
      shiftId: TEST_SHIFT_ID,
      userId: TEST_USER_ID,
      items: [{ productId: comboId, quantity: 1, priceUsd: 5 }],
      payments: [{ method: 'CASH_USD', amountUsd: 5 }],
      totalUsd: 5,
      totalVes: 235.75,
      exchangeRate: 47.15
    })

    expect(result.success).toBe(true)

    // Verifica que el stock de los componentes se descontó correctamente
    const stockA = db.prepare('SELECT stock FROM products WHERE id = ?').get(compA)
    const stockB = db.prepare('SELECT stock FROM products WHERE id = ?').get(compB)
    expect(stockA.stock).toBe(18) // 20 - 2
    expect(stockB.stock).toBe(14) // 15 - 1

    // Verifica que se generaron movimientos de inventario tipo 'sale'
    const movements = db.prepare("SELECT * FROM inventory_movements WHERE type = 'sale'").all()
    expect(movements).toHaveLength(2)
    expect(movements.every((m) => m.quantity < 0)).toBe(true)
  })

  it('vender 2 combos descuenta el doble del stock de componentes', () => {
    const compC = insertProduct({ name: 'Componente C', stock: 30 })
    const combo2 = insertProduct({ name: 'Combo x2', stock: 0, is_combo: 1 })
    db.prepare(
      'INSERT INTO product_bundles (id, combo_id, product_id, quantity) VALUES (?, ?, ?, ?)'
    ).run(uuidv4(), combo2, compC, 3) // 3 unidades de C por combo

    const result = processSale(db, {
      shiftId: TEST_SHIFT_ID,
      userId: TEST_USER_ID,
      items: [{ productId: combo2, quantity: 2, priceUsd: 8 }], // 2 combos
      payments: [{ method: 'CASH_USD', amountUsd: 16 }],
      totalUsd: 16,
      totalVes: 754.4,
      exchangeRate: 47.15
    })

    expect(result.success).toBe(true)
    const stockC = db.prepare('SELECT stock FROM products WHERE id = ?').get(compC)
    expect(stockC.stock).toBe(24) // 30 - (3 × 2) = 24
  })
})

// ─── Test de Seguridad: shiftId inválido ──────────────────────────────────────

describe('Seguridad: validación de turno', () => {
  it('rechaza la transacción si el shiftId no existe', () => {
    const productId = insertProduct({ name: 'Producto Seg', stock: 10 })

    const result = processSale(db, {
      shiftId: uuidv4(), // ID que no existe en la DB
      userId: TEST_USER_ID,
      items: [{ productId, quantity: 1, priceUsd: 1 }],
      payments: [{ method: 'CASH_USD', amountUsd: 1 }],
      totalUsd: 1,
      totalVes: 47.15,
      exchangeRate: 47.15
    })

    expect(result.success).toBe(false)
    expect(typeof result.error).toBe('string')
    expect(result.error.length).toBeGreaterThan(0)
  })

  it('rechaza la transacción si el shiftId es nulo (validación de payload)', () => {
    const result = processSale(db, {
      shiftId: null,
      userId: TEST_USER_ID,
      items: [{ productId: uuidv4(), quantity: 1, priceUsd: 1 }],
      payments: [{ method: 'CASH_USD' }],
      totalUsd: 1,
      exchangeRate: 1
    })

    expect(result.success).toBe(false)
  })

  it('no modifica el stock si la transacción falla', () => {
    const productId = insertProduct({ name: 'Stock Intacto', stock: 5 })

    // Intenta vender con turno inválido
    processSale(db, {
      shiftId: uuidv4(), // turno inexistente
      userId: TEST_USER_ID,
      items: [{ productId, quantity: 3, priceUsd: 1 }],
      payments: [{ method: 'CASH_USD', amountUsd: 3 }],
      totalUsd: 3,
      totalVes: 141.45,
      exchangeRate: 47.15
    })

    // El stock debe seguir siendo 5 (la transacción se revirtió)
    const product = db.prepare('SELECT stock FROM products WHERE id = ?').get(productId)
    expect(product.stock).toBe(5)
  })
})

// ─── sales:get-sale-details ───────────────────────────────────────────────────

/**
 * Replica la lógica del handler sales:get-sale-details sin ipcMain.
 */
function getSaleDetails(db, saleId) {
  if (!saleId || typeof saleId !== 'string' || !saleId.trim()) {
    return { success: false, error: 'El saleId es requerido.' }
  }

  try {
    // Cabecera de la venta con nombre del cajero
    const sale = db
      .prepare(
        `SELECT s.id, s.total_usd, s.exchange_rate, s.total_bs, s.created_at,
                u.username AS cashier_name
         FROM sales s
         JOIN users u ON u.id = s.user_id
         WHERE s.id = ?`
      )
      .get(saleId)

    if (!sale) return { success: false, error: 'Venta no encontrada.' }

    // Ítems con nombre del producto
    const items = db
      .prepare(
        `SELECT si.quantity, si.price_usd, si.total_usd,
                p.name AS product_name
         FROM sale_items si
         JOIN products p ON p.id = si.product_id
         WHERE si.sale_id = ?
         ORDER BY p.name ASC`
      )
      .all(saleId)

    // Pagos de la venta
    const payments = db
      .prepare(
        `SELECT method, amount_usd, amount_bs, reference_code
         FROM sale_payments
         WHERE sale_id = ?
         ORDER BY method ASC`
      )
      .all(saleId)

    return { success: true, data: { sale, items, payments } }
  } catch (error) {
    return { success: false, error: error.message }
  }
}

describe('sales:get-sale-details', () => {
  it('retorna la venta con sus ítems y pagos correctamente', () => {
    const productId = insertProduct({ name: 'Agua Mineral', price_usd: 1.5, stock: 50 })

    // Inserta una venta de prueba
    const saleResult = processSale(db, {
      shiftId: TEST_SHIFT_ID,
      userId: TEST_USER_ID,
      items: [{ productId, quantity: 2, priceUsd: 1.5 }],
      payments: [{ method: 'CASH_USD', amountUsd: 3.0 }],
      totalUsd: 3.0,
      totalVes: 141.45,
      exchangeRate: 47.15
    })

    expect(saleResult.success).toBe(true)

    const result = getSaleDetails(db, saleResult.data.saleId)

    expect(result.success).toBe(true)

    // Verifica la cabecera
    expect(result.data.sale.total_usd).toBe(3.0)
    expect(result.data.sale.exchange_rate).toBe(47.15)
    expect(result.data.sale.cashier_name).toBe('cajero_test')

    // Verifica los ítems
    expect(result.data.items).toHaveLength(1)
    expect(result.data.items[0].product_name).toBe('Agua Mineral')
    expect(result.data.items[0].quantity).toBe(2)
    expect(result.data.items[0].price_usd).toBe(1.5)
    expect(result.data.items[0].total_usd).toBe(3.0)

    // Verifica los pagos
    expect(result.data.payments).toHaveLength(1)
    expect(result.data.payments[0].method).toBe('CASH_USD')
    expect(result.data.payments[0].amount_usd).toBe(3.0)
  })

  it('retorna los pagos mixtos correctamente', () => {
    const productId = insertProduct({ name: 'Refresco', price_usd: 2.0, stock: 30 })

    const saleResult = processSale(db, {
      shiftId: TEST_SHIFT_ID,
      userId: TEST_USER_ID,
      items: [{ productId, quantity: 1, priceUsd: 2.0 }],
      payments: [
        { method: 'CASH_USD', amountUsd: 1.0, amountVes: 0 },
        { method: 'PAGO_MOVIL', amountUsd: 1.0, amountVes: 47.15, referenceCode: 'REF-001' }
      ],
      totalUsd: 2.0,
      totalVes: 94.3,
      exchangeRate: 47.15
    })

    expect(saleResult.success).toBe(true)

    const result = getSaleDetails(db, saleResult.data.saleId)

    expect(result.success).toBe(true)
    expect(result.data.payments).toHaveLength(2)

    // Verifica que el referenceCode se guardó
    const pagoMovil = result.data.payments.find((p) => p.method === 'PAGO_MOVIL')
    expect(pagoMovil).toBeDefined()
    expect(pagoMovil.reference_code).toBe('REF-001')
  })

  it('retorna error si el saleId no existe', () => {
    const result = getSaleDetails(db, uuidv4())

    expect(result.success).toBe(false)
    expect(typeof result.error).toBe('string')
    expect(result.error.length).toBeGreaterThan(0)
  })

  it('retorna error si el saleId es nulo o vacío', () => {
    expect(getSaleDetails(db, null).success).toBe(false)
    expect(getSaleDetails(db, '').success).toBe(false)
    expect(getSaleDetails(db, '   ').success).toBe(false)
  })
})

// ─── sales:annul-sale ─────────────────────────────────────────────────────────

/**
 * Replica la lógica del handler sales:annul-sale sin ipcMain.
 */
function annulSale(db, saleId, userId) {
  if (!saleId || typeof saleId !== 'string' || !saleId.trim()) {
    return { success: false, error: 'El saleId es requerido.' }
  }
  if (!userId || typeof userId !== 'string' || !userId.trim()) {
    return { success: false, error: 'El userId es requerido.' }
  }

  try {
    const sale = db.prepare('SELECT id, status FROM sales WHERE id = ?').get(saleId)
    if (!sale) return { success: false, error: 'Venta no encontrada.' }
    if (sale.status === 'annulled') {
      return { success: false, error: 'La venta ya fue anulada anteriormente.' }
    }

    const now = new Date().toISOString()

    const annulTx = db.transaction(() => {
      db.prepare(
        "UPDATE sales SET status = 'annulled', annulled_by = ?, annulled_at = ? WHERE id = ?"
      ).run(userId, now, saleId)

      const items = db
        .prepare(
          `SELECT si.product_id, si.quantity, p.is_combo, p.stock
           FROM sale_items si
           JOIN products p ON p.id = si.product_id
           WHERE si.sale_id = ?`
        )
        .all(saleId)

      for (const item of items) {
        if (item.is_combo) {
          const components = db
            .prepare(
              `SELECT pb.product_id, pb.quantity AS component_qty
               FROM product_bundles pb WHERE pb.combo_id = ?`
            )
            .all(item.product_id)

          for (const comp of components) {
            const restoreQty = comp.component_qty * item.quantity
            db.prepare('UPDATE products SET stock = stock + ? WHERE id = ?').run(
              restoreQty, comp.product_id
            )
            db.prepare(
              `INSERT INTO inventory_movements
                 (id, product_id, user_id, type, quantity, notes, created_at)
               VALUES (?, ?, ?, 'correction', ?, ?, ?)`
            ).run(uuidv4(), comp.product_id, userId, restoreQty, `Anulacion #${saleId}`, now)
          }
        } else {
          db.prepare('UPDATE products SET stock = stock + ? WHERE id = ?').run(
            item.quantity, item.product_id
          )
          db.prepare(
            `INSERT INTO inventory_movements
               (id, product_id, user_id, type, quantity, notes, created_at)
             VALUES (?, ?, ?, 'correction', ?, ?, ?)`
          ).run(uuidv4(), item.product_id, userId, item.quantity, `Anulacion #${saleId}`, now)
        }
      }
    })

    annulTx()
    return { success: true, data: { saleId, annulledAt: now } }
  } catch (error) {
    return { success: false, error: error.message }
  }
}

describe('sales:annul-sale', () => {
  it('anular una venta de 5 unidades devuelve el stock al producto', () => {
    const productId = insertProduct({ name: 'Producto Anulable', price_usd: 2, stock: 10 })

    // Inserta la venta con su ítem directamente en la DB
    const saleId = uuidv4()
    const now = new Date().toISOString()
    db.prepare(
      `INSERT INTO sales (id, user_id, shift_id, total_usd, exchange_rate, total_bs, created_at, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'completed')`
    ).run(saleId, TEST_USER_ID, TEST_SHIFT_ID, 10, 47.15, 471.5, now)

    db.prepare(
      `INSERT INTO sale_items (id, sale_id, product_id, quantity, price_usd, total_usd)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(uuidv4(), saleId, productId, 5, 2, 10)

    // Descuenta el stock manualmente (simula lo que hace process-sale)
    db.prepare('UPDATE products SET stock = stock - 5 WHERE id = ?').run(productId)

    const stockBefore = db.prepare('SELECT stock FROM products WHERE id = ?').get(productId).stock
    expect(stockBefore).toBe(5) // 10 - 5

    // Anula la venta
    const result = annulSale(db, saleId, TEST_USER_ID)
    expect(result.success).toBe(true)

    // El stock debe haberse restaurado a 10
    const stockAfter = db.prepare('SELECT stock FROM products WHERE id = ?').get(productId).stock
    expect(stockAfter).toBe(10)
  })

  it('genera un movimiento de inventario tipo correction al anular', () => {
    const productId = insertProduct({ name: 'Producto Mov', price_usd: 1, stock: 20 })
    const saleId = uuidv4()
    const now = new Date().toISOString()

    db.prepare(
      `INSERT INTO sales (id, user_id, shift_id, total_usd, exchange_rate, total_bs, created_at, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'completed')`
    ).run(saleId, TEST_USER_ID, TEST_SHIFT_ID, 3, 47.15, 141.45, now)
    db.prepare(
      `INSERT INTO sale_items (id, sale_id, product_id, quantity, price_usd, total_usd)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(uuidv4(), saleId, productId, 3, 1, 3)

    annulSale(db, saleId, TEST_USER_ID)

    const movements = db
      .prepare("SELECT * FROM inventory_movements WHERE product_id = ? AND type = 'correction'")
      .all(productId)

    expect(movements).toHaveLength(1)
    expect(movements[0].quantity).toBe(3)
    expect(movements[0].notes).toContain('Anulacion')
  })

  it('no permite anular una venta ya anulada', () => {
    const productId = insertProduct({ name: 'Producto Doble', price_usd: 1, stock: 10 })
    const saleId = uuidv4()
    const now = new Date().toISOString()

    db.prepare(
      `INSERT INTO sales (id, user_id, shift_id, total_usd, exchange_rate, total_bs, created_at, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'annulled')`
    ).run(saleId, TEST_USER_ID, TEST_SHIFT_ID, 5, 47.15, 235.75, now)

    const result = annulSale(db, saleId, TEST_USER_ID)
    expect(result.success).toBe(false)
    expect(typeof result.error).toBe('string')
    expect(result.error.length).toBeGreaterThan(0)
  })

  it('retorna error si el saleId no existe', () => {
    const result = annulSale(db, uuidv4(), TEST_USER_ID)
    expect(result.success).toBe(false)
    expect(typeof result.error).toBe('string')
    expect(result.error.length).toBeGreaterThan(0)
  })
})

// ─── get-summary ignora ventas anuladas ───────────────────────────────────────

describe('shifts:get-summary ignora ventas anuladas', () => {
  it('una venta anulada no aparece en los totales del turno', () => {
    // Inserta una venta completada y una anulada en el mismo turno
    const now = new Date().toISOString()

    const sale1 = uuidv4()
    db.prepare(
      `INSERT INTO sales (id, user_id, shift_id, total_usd, exchange_rate, total_bs, created_at, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'completed')`
    ).run(sale1, TEST_USER_ID, TEST_SHIFT_ID, 10, 47.15, 471.5, now)
    db.prepare(
      `INSERT INTO sale_payments (id, sale_id, method, amount_usd, amount_bs, exchange_rate, created_at)
       VALUES (?, ?, 'CASH_USD', ?, ?, ?, ?)`
    ).run(uuidv4(), sale1, 10, 0, 47.15, now)

    const sale2 = uuidv4()
    db.prepare(
      `INSERT INTO sales (id, user_id, shift_id, total_usd, exchange_rate, total_bs, created_at, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'annulled')`
    ).run(sale2, TEST_USER_ID, TEST_SHIFT_ID, 20, 47.15, 943.0, now)
    db.prepare(
      `INSERT INTO sale_payments (id, sale_id, method, amount_usd, amount_bs, exchange_rate, created_at)
       VALUES (?, ?, 'CASH_USD', ?, ?, ?, ?)`
    ).run(uuidv4(), sale2, 20, 0, 47.15, now)

    // Importa la función de resumen del turno
    const { getShiftSummary } = (() => {
      function getShiftSummary(db, shiftId) {
        const shift = db.prepare(
          `SELECT cs.id, cs.opening_time, cs.status, u.username AS cashier_name
           FROM cash_shifts cs JOIN users u ON u.id = cs.user_id WHERE cs.id = ?`
        ).get(shiftId)
        if (!shift) return { success: false, error: 'El turno no existe.' }

        const totals = db.prepare(
          `SELECT ROUND(COALESCE(SUM(total_usd), 0), 2) AS total_sales_usd,
                  COUNT(*) AS total_transactions
           FROM sales WHERE shift_id = ? AND status = 'completed'`
        ).get(shiftId)

        return { success: true, data: { totalSalesUsd: totals.total_sales_usd, totalTransactions: totals.total_transactions } }
      }
      return { getShiftSummary }
    })()

    const result = getShiftSummary(db, TEST_SHIFT_ID)

    expect(result.success).toBe(true)
    // Solo la venta completada ($10) debe sumarse, la anulada ($20) se ignora
    expect(result.data.totalSalesUsd).toBe(10)
    expect(result.data.totalTransactions).toBe(1)
  })
})

// ─── Hold & Resume Sales (Task 19) ───────────────────────────────────────────

/**
 * Replica la lógica de sales:hold sin ipcMain.
 */
function holdSale(db, referenceName, cartPayload) {
  if (!referenceName || typeof referenceName !== 'string' || !referenceName.trim()) {
    return { success: false, error: 'El nombre de referencia es requerido.' }
  }
  try {
    const id  = uuidv4()
    const now = new Date().toISOString()
    const cartJson = typeof cartPayload === 'string'
      ? cartPayload
      : JSON.stringify(cartPayload)

    db.prepare(
      `INSERT INTO held_sales (id, reference_name, cart_payload, created_at)
       VALUES (?, ?, ?, ?)`
    ).run(id, referenceName.trim(), cartJson, now)

    return { success: true, data: { id, referenceName: referenceName.trim(), createdAt: now } }
  } catch (error) {
    return { success: false, error: error.message }
  }
}

/**
 * Replica la lógica de sales:resume sin ipcMain.
 */
function resumeSale(db, id) {
  if (!id || typeof id !== 'string' || !id.trim()) {
    return { success: false, error: 'El id es requerido.' }
  }
  try {
    const held = db
      .prepare('SELECT id, reference_name, cart_payload, created_at FROM held_sales WHERE id = ?')
      .get(id)

    if (!held) return { success: false, error: 'Venta pausada no encontrada.' }

    db.prepare('DELETE FROM held_sales WHERE id = ?').run(id)

    let cartData = null
    try { cartData = JSON.parse(held.cart_payload) } catch { cartData = null }

    return { success: true, data: { ...held, cart_payload: cartData } }
  } catch (error) {
    return { success: false, error: error.message }
  }
}

describe('Hold & Resume Sales', () => {
  beforeEach(() => {
    // Limpia la tabla de ventas pausadas antes de cada test
    db.prepare('DELETE FROM held_sales').run()
  })

  it('should insert a held sale into the database', () => {
    const cartPayload = {
      items: [
        { id: uuidv4(), name: 'Harina PAN', price_usd: 2.5, quantity: 3 }
      ],
      customer: null
    }

    const result = holdSale(db, 'Cliente Mesa 1', cartPayload)

    expect(result.success).toBe(true)
    expect(result.data.id).toBeDefined()
    expect(result.data.referenceName).toBe('Cliente Mesa 1')

    // Verifica que el registro existe en la DB
    const saved = db.prepare('SELECT * FROM held_sales WHERE id = ?').get(result.data.id)
    expect(saved).toBeDefined()
    expect(saved.reference_name).toBe('Cliente Mesa 1')

    // Verifica que el cart_payload se guardó como JSON válido
    const parsed = JSON.parse(saved.cart_payload)
    expect(parsed.items).toHaveLength(1)
    expect(parsed.items[0].name).toBe('Harina PAN')
  })

  it('should retrieve a held sale and delete it from database on resume', () => {
    const cartPayload = {
      items: [
        { id: uuidv4(), name: 'Refresco', price_usd: 1.0, quantity: 2 }
      ],
      customer: { id: uuidv4(), name: 'Juan Pérez', tax_id: 'V-12345678' }
    }

    // Guarda la venta
    const holdResult = holdSale(db, 'Juan Pérez', cartPayload)
    expect(holdResult.success).toBe(true)
    const heldId = holdResult.data.id

    // Verifica que existe antes de retomar
    const beforeResume = db.prepare('SELECT id FROM held_sales WHERE id = ?').get(heldId)
    expect(beforeResume).toBeDefined()

    // Retoma la venta
    const resumeResult = resumeSale(db, heldId)
    expect(resumeResult.success).toBe(true)
    expect(resumeResult.data.reference_name).toBe('Juan Pérez')
    expect(resumeResult.data.cart_payload.items).toHaveLength(1)
    expect(resumeResult.data.cart_payload.customer.name).toBe('Juan Pérez')

    // Verifica que fue eliminada de la DB
    const afterResume = db.prepare('SELECT id FROM held_sales WHERE id = ?').get(heldId)
    expect(afterResume).toBeUndefined()
  })

  it('should return error when resuming a non-existent held sale', () => {
    const result = resumeSale(db, uuidv4())
    expect(result.success).toBe(false)
    expect(typeof result.error).toBe('string')
    expect(result.error.length).toBeGreaterThan(0)
  })

  it('should return error when holding a sale without reference name', () => {
    const result = holdSale(db, '', { items: [] })
    expect(result.success).toBe(false)
    expect(typeof result.error).toBe('string')
    expect(result.error.length).toBeGreaterThan(0)
  })

  it('should store multiple held sales independently', () => {
    holdSale(db, 'Venta A', { items: [{ id: '1', name: 'Prod A', quantity: 1 }] })
    holdSale(db, 'Venta B', { items: [{ id: '2', name: 'Prod B', quantity: 2 }] })
    holdSale(db, 'Venta C', { items: [{ id: '3', name: 'Prod C', quantity: 3 }] })

    const all = db.prepare('SELECT * FROM held_sales ORDER BY created_at DESC').all()
    expect(all).toHaveLength(3)
  })
})
