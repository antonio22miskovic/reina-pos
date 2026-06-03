import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest'

vi.mock('electron', () => ({
  ipcMain: { handle: vi.fn() }
}))

import { v4 as uuidv4 } from 'uuid'
import { DatabaseManager } from '../../../src/main/db/databaseManager'
import { validateSalePayload } from '../../../src/main/ipc/saleHandlers'
import { calculateIGTF } from '../../../src/main/services/ProductService'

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
    'cajero_integracion',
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
  db.prepare('DELETE FROM inventory_movements').run()
  db.prepare('DELETE FROM sale_items').run()
  db.prepare('DELETE FROM sale_payments').run()
  db.prepare('DELETE FROM sales').run()
  db.prepare('DELETE FROM products').run()
})

function insertProduct({ name, price_usd = 1.0, stock = 20, unit_type = 'unit', is_combo = 0 } = {}) {
  const id = uuidv4()
  db.prepare(
    `INSERT INTO products (id, category_id, name, unit_type, price_usd, stock, min_stock, status, is_combo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, TEST_CATEGORY_ID, name, unit_type, price_usd, stock, 5, 'active', is_combo)
  return id
}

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

describe('Integración End-to-End: Scan → Carrito → Pago → DB', () => {
  describe('Flujo completo con productos fraccionarios', () => {
    it('venta de 1.500 kg a $4.00/kg: total_usd redondeado, stock decimal exacto, IGTF calculado', () => {
      const productId = insertProduct({
        name: 'Carne Molida',
        price_usd: 4.00,
        stock: 10.000,
        unit_type: 'kg'
      })

      const quantity = 1.500
      const priceUsd = 4.00
      const expectedTotal = 6.00
      const exchangeRate = 47.15
      const totalVes = Math.round(expectedTotal * exchangeRate * 100) / 100

      const result = processSale(db, {
        shiftId: TEST_SHIFT_ID,
        userId: TEST_USER_ID,
        items: [{ productId, quantity, priceUsd }],
        payments: [{ method: 'CASH_USD', amountUsd: expectedTotal, amountVes: 0 }],
        totalUsd: expectedTotal,
        totalVes,
        exchangeRate
      })

      expect(result.success).toBe(true)

      const saleItem = db.prepare(
        'SELECT quantity, price_usd, total_usd FROM sale_items WHERE sale_id = ?'
      ).get(result.data.saleId)

      expect(saleItem.quantity).toBe(1.500)
      expect(saleItem.price_usd).toBe(4.00)
      expect(saleItem.total_usd).toBe(6.00)

      const product = db.prepare('SELECT stock FROM products WHERE id = ?').get(productId)
      expect(product.stock).toBe(8.500)

      const payment = db.prepare(
        'SELECT method, amount_usd, igtf_amount FROM sale_payments WHERE sale_id = ?'
      ).get(result.data.saleId)

      expect(payment.method).toBe('CASH_USD')
      expect(payment.amount_usd).toBe(6.00)
      expect(payment.igtf_amount).toBe(0.18)
    })

    it('venta múltiple fraccionaria: integridad SUM(sale_items.total_usd) === sales.total_usd', () => {
      const prod1 = insertProduct({ name: 'Queso', price_usd: 8.50, stock: 5.000, unit_type: 'kg' })
      const prod2 = insertProduct({ name: 'Aceite', price_usd: 3.25, stock: 10.000, unit_type: 'lt' })

      const items = [
        { productId: prod1, quantity: 0.750, priceUsd: 8.50 },
        { productId: prod2, quantity: 1.250, priceUsd: 3.25 }
      ]

      const totalUsd = items.reduce((sum, item) => {
        return sum + Math.round(item.priceUsd * item.quantity * 100) / 100
      }, 0)
      const totalUsdRounded = Math.round(totalUsd * 100) / 100

      const exchangeRate = 47.15
      const totalVes = Math.round(totalUsdRounded * exchangeRate * 100) / 100

      const result = processSale(db, {
        shiftId: TEST_SHIFT_ID,
        userId: TEST_USER_ID,
        items,
        payments: [{ method: 'CASH_USD', amountUsd: totalUsdRounded, amountVes: 0 }],
        totalUsd: totalUsdRounded,
        totalVes,
        exchangeRate
      })

      expect(result.success).toBe(true)

      const sale = db.prepare('SELECT total_usd FROM sales WHERE id = ?').get(result.data.saleId)
      const saleItems = db.prepare('SELECT total_usd FROM sale_items WHERE sale_id = ?').all(result.data.saleId)
      const sumItems = saleItems.reduce((sum, item) => sum + item.total_usd, 0)
      const sumItemsRounded = Math.round(sumItems * 100) / 100

      expect(sale.total_usd).toBe(sumItemsRounded)

      const stock1 = db.prepare('SELECT stock FROM products WHERE id = ?').get(prod1)
      const stock2 = db.prepare('SELECT stock FROM products WHERE id = ?').get(prod2)
      expect(stock1.stock).toBe(4.250)
      expect(stock2.stock).toBe(8.750)
    })
  })

  describe('IGTF almacenado en sale_payments', () => {
    it('pago CASH_USD genera igtf_amount = 3% en la DB', () => {
      const productId = insertProduct({ name: 'Producto IGTF', price_usd: 100, stock: 10 })

      const result = processSale(db, {
        shiftId: TEST_SHIFT_ID,
        userId: TEST_USER_ID,
        items: [{ productId, quantity: 1, priceUsd: 100 }],
        payments: [{ method: 'CASH_USD', amountUsd: 100, amountVes: 0 }],
        totalUsd: 100,
        totalVes: 4715,
        exchangeRate: 47.15
      })

      expect(result.success).toBe(true)

      const payment = db.prepare(
        'SELECT igtf_amount FROM sale_payments WHERE sale_id = ?'
      ).get(result.data.saleId)

      expect(payment.igtf_amount).toBe(3.00)
    })

    it('pago ZELLE no genera IGTF (igtf_amount = 0)', () => {
      const productId = insertProduct({ name: 'Producto Zelle', price_usd: 50, stock: 10 })

      const result = processSale(db, {
        shiftId: TEST_SHIFT_ID,
        userId: TEST_USER_ID,
        items: [{ productId, quantity: 1, priceUsd: 50 }],
        payments: [{ method: 'ZELLE', amountUsd: 50, amountVes: 0 }],
        totalUsd: 50,
        totalVes: 2357.50,
        exchangeRate: 47.15
      })

      expect(result.success).toBe(true)

      const payment = db.prepare(
        'SELECT igtf_amount FROM sale_payments WHERE sale_id = ?'
      ).get(result.data.saleId)

      expect(payment.igtf_amount).toBe(0)
    })
  })

  describe('Redondeo IEEE 754 en sale_items.total_usd', () => {
    it('1.450 kg × $4.00 = $5.80 exactamente (no 5.800000000000001)', () => {
      const productId = insertProduct({ name: 'Test IEEE', price_usd: 4.00, stock: 5, unit_type: 'kg' })

      const result = processSale(db, {
        shiftId: TEST_SHIFT_ID,
        userId: TEST_USER_ID,
        items: [{ productId, quantity: 1.450, priceUsd: 4.00 }],
        payments: [{ method: 'CASH_USD', amountUsd: 5.80, amountVes: 0 }],
        totalUsd: 5.80,
        totalVes: 273.47,
        exchangeRate: 47.15
      })

      expect(result.success).toBe(true)

      const saleItem = db.prepare('SELECT total_usd FROM sale_items WHERE sale_id = ?').get(result.data.saleId)
      
      expect(saleItem.total_usd).toBe(5.80)
      expect(saleItem.total_usd.toString()).toBe('5.8')
    })

    it('0.333 kg × $3.33 = $1.11 (redondeo correcto)', () => {
      const productId = insertProduct({ name: 'Test Decimal', price_usd: 3.33, stock: 2, unit_type: 'kg' })

      const result = processSale(db, {
        shiftId: TEST_SHIFT_ID,
        userId: TEST_USER_ID,
        items: [{ productId, quantity: 0.333, priceUsd: 3.33 }],
        payments: [{ method: 'CASH_USD', amountUsd: 1.11, amountVes: 0 }],
        totalUsd: 1.11,
        totalVes: 52.34,
        exchangeRate: 47.15
      })

      expect(result.success).toBe(true)

      const saleItem = db.prepare('SELECT total_usd FROM sale_items WHERE sale_id = ?').get(result.data.saleId)
      expect(saleItem.total_usd).toBe(1.11)
    })
  })

  describe('Task 31: ROUND en descuento de stock decimal', () => {
    it('descuenta 0.350 kg de 1.000 kg dejando exactamente 0.650 kg (sin ruido IEEE 754)', () => {
      const productId = insertProduct({ name: 'Carne Molida', price_usd: 4.00, stock: 1.000, unit_type: 'kg' })

      const result = processSale(db, {
        shiftId: TEST_SHIFT_ID,
        userId: TEST_USER_ID,
        items: [{ productId, quantity: 0.350, priceUsd: 4.00 }],
        payments: [{ method: 'CASH_USD', amountUsd: 1.40, amountVes: 0 }],
        totalUsd: 1.40,
        totalVes: 66.01,
        exchangeRate: 47.15
      })

      expect(result.success).toBe(true)

      const product = db.prepare('SELECT stock FROM products WHERE id = ?').get(productId)
      expect(product.stock).toBe(0.650)
      expect(product.stock.toString()).not.toContain('0.6499999')
      expect(product.stock.toString()).not.toContain('0.6500001')
    })

    it('descuenta 0.750 lt de 2.500 lt dejando exactamente 1.750 lt', () => {
      const productId = insertProduct({ name: 'Aceite', price_usd: 3.00, stock: 2.500, unit_type: 'lt' })

      const result = processSale(db, {
        shiftId: TEST_SHIFT_ID,
        userId: TEST_USER_ID,
        items: [{ productId, quantity: 0.750, priceUsd: 3.00 }],
        payments: [{ method: 'CASH_USD', amountUsd: 2.25, amountVes: 0 }],
        totalUsd: 2.25,
        totalVes: 106.09,
        exchangeRate: 47.15
      })

      expect(result.success).toBe(true)

      const product = db.prepare('SELECT stock FROM products WHERE id = ?').get(productId)
      expect(product.stock).toBe(1.750)
    })

    it('múltiples ventas fraccionarias mantienen precisión acumulada', () => {
      const productId = insertProduct({ name: 'Queso', price_usd: 8.50, stock: 5.000, unit_type: 'kg' })

      const sale1 = processSale(db, {
        shiftId: TEST_SHIFT_ID,
        userId: TEST_USER_ID,
        items: [{ productId, quantity: 0.333, priceUsd: 8.50 }],
        payments: [{ method: 'CASH_USD', amountUsd: 2.83, amountVes: 0 }],
        totalUsd: 2.83,
        totalVes: 133.43,
        exchangeRate: 47.15
      })
      expect(sale1.success).toBe(true)

      const sale2 = processSale(db, {
        shiftId: TEST_SHIFT_ID,
        userId: TEST_USER_ID,
        items: [{ productId, quantity: 0.667, priceUsd: 8.50 }],
        payments: [{ method: 'CASH_USD', amountUsd: 5.67, amountVes: 0 }],
        totalUsd: 5.67,
        totalVes: 267.34,
        exchangeRate: 47.15
      })
      expect(sale2.success).toBe(true)

      const product = db.prepare('SELECT stock FROM products WHERE id = ?').get(productId)
      expect(product.stock).toBe(4.000)
    })
  })
})
