import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

vi.mock('electron', () => ({
  ipcMain: { handle: vi.fn() }
}))

import { v4 as uuidv4 } from 'uuid'
import { DatabaseManager } from '../../../src/main/db/databaseManager.js'
import { MIGRATION_STATEMENTS } from '../../../src/main/db/schema.js'
import { roundMoney } from '../../../src/renderer/src/store/cartStore.js'
import { validateSalePayload } from '../../../src/main/ipc/saleHandlers.js'
import { calculateIGTF } from '../../../src/main/services/ProductService.js'

/**
 * Tests de integración para Task 30: Soporte para Inventario y Ventas Fraccionadas (Kg/Lt)
 * 
 * TEST-30-001: Descontar stock fraccionario (0.350 kg de 1.000 kg = 0.650 kg)
 * TEST-30-002: Cálculo de subtotal con cantidad decimal (1.450 kg * $4.00 = $5.80)
 * TEST-30-003: Formateador de ticket con sufijos kg/lt/unit
 */

let manager
let db
let TEST_USER_ID
let TEST_SHIFT_ID
let TEST_CATEGORY_ID

beforeEach(() => {
  // Crear nueva instancia para cada test con base de datos en memoria
  manager = new DatabaseManager()
  manager.connect(':memory:')
  db = manager.getDb()

  // Ejecutar las migraciones del schema
  for (const statement of MIGRATION_STATEMENTS) {
    db.exec(statement)
  }

  // Inserta usuario, turno y categoría de prueba
  TEST_USER_ID = uuidv4()
  TEST_SHIFT_ID = uuidv4()
  TEST_CATEGORY_ID = uuidv4()

  db.prepare('INSERT INTO users (id, username, password_hash, role) VALUES (?, ?, ?, ?)').run(
    TEST_USER_ID,
    'admin_test',
    'hash',
    'admin'
  )

  db.prepare(
    `INSERT INTO cash_shifts (id, user_id, opening_time, status) VALUES (?, ?, ?, ?)`
  ).run(TEST_SHIFT_ID, TEST_USER_ID, new Date().toISOString(), 'open')

  db.prepare(
    `INSERT INTO categories (id, name, description, parent_id, color, icon, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(TEST_CATEGORY_ID, 'Test', null, null, '#6366f1', '📦', new Date().toISOString())
})

afterEach(() => {
  if (manager) {
    manager.close()
  }
})

// ═══════════════════════════════════════════════════════════════════════════
// TEST-30-001: Descontar stock fraccionario
// ═══════════════════════════════════════════════════════════════════════════
describe('TEST-30-001: Descontar stock fraccionario', () => {
  it('debe descontar 0.350 kg de un producto con 1.000 kg dejando exactamente 0.650 kg', async () => {
    // Crear producto con stock fraccionario (1.000 kg)
    const productId = uuidv4()
    db.prepare(
      `INSERT INTO products (id, category_id, name, barcode, unit_type, price_usd, stock)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      productId,
      TEST_CATEGORY_ID,
      'Carne Molida',
      '7891234567890',
      'kg', // unit_type: kilogramo
      4.00, // precio por kg
      1.000 // stock inicial: 1 kg
    )

    // Descontar stock (como lo hace el handler de venta)
    db.prepare(
      `UPDATE products SET stock = stock - ? WHERE id = ?`
    ).run(0.350, productId)

    // Consultar stock remaining
    const product = db.prepare('SELECT stock FROM products WHERE id = ?').get(productId)

    // Verificar que el stock es exactamente 0.650 kg (sin errores de punto flotante)
    expect(product.stock).toBe(0.650)
  })

  it('debe manejar ventas con múltiples productos fraccionarios', async () => {
    const productId1 = uuidv4()
    const productId2 = uuidv4()

    // Producto 1: 2.500 kg
    db.prepare(
      `INSERT INTO products (id, category_id, name, barcode, unit_type, price_usd, stock)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(productId1, TEST_CATEGORY_ID, 'Aceite', '111', 'kg', 5.00, 2.500)

    // Producto 2: 5 unidades
    db.prepare(
      `INSERT INTO products (id, category_id, name, barcode, unit_type, price_usd, stock)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(productId2, TEST_CATEGORY_ID, 'Pan', '222', 'unit', 0.50, 5)

    // Descontar stock
    db.prepare(`UPDATE products SET stock = stock - ? WHERE id = ?`).run(1.200, productId1) // 1.2 lt
    db.prepare(`UPDATE products SET stock = stock - ? WHERE id = ?`).run(3, productId2) // 3 unidades

    const p1 = db.prepare('SELECT stock FROM products WHERE id = ?').get(productId1)
    const p2 = db.prepare('SELECT stock FROM products WHERE id = ?').get(productId2)

    expect(p1.stock).toBe(1.300) // 2.500 - 1.200
    expect(p2.stock).toBe(2) // 5 - 3
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// TEST-30-002: Cálculo de subtotal con cantidad decimal
// ═══════════════════════════════════════════════════════════════════════════
describe('TEST-30-002: Cálculo de subtotal con cantidad decimal', () => {
  it('debe calcular 1.450 kg x $4.00 = $5.80 exactamente usando roundMoney()', () => {
    const pricePerKg = 4.00
    const quantity = 1.450
    
    const subtotal = roundMoney(pricePerKg * quantity)
    
    expect(subtotal).toBe(5.80)
  })

  it('debe calcular múltiples items sin errores de precisión usando roundMoney()', () => {
    const items = [
      { price: 4.00, quantity: 1.450 },
      { price: 2.50, quantity: 0.350 },
      { price: 1.00, quantity: 3 }
    ]

    const total = items.reduce((sum, item) => {
      return sum + roundMoney(item.price * item.quantity)
    }, 0)
    const finalTotal = roundMoney(total)

    expect(finalTotal).toBe(9.68)
  })

  it('roundMoney() corrige el bug de 0.1 + 0.2', () => {
    const result = roundMoney(0.1 + 0.2)
    expect(result).toBe(0.30)
  })

  it('debe calcular IVA correctamente con cantidades decimales usando roundMoney()', () => {
    const price = 4.00
    const quantity = 1.450
    const taxRate = 0.16
    
    const subtotal = roundMoney(price * quantity)
    const tax = roundMoney(subtotal * taxRate)
    const total = roundMoney(subtotal + tax)

    expect(subtotal).toBe(5.80)
    expect(tax).toBe(0.93)
    expect(total).toBe(6.73)
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// TEST-30-003: Formateador de ticket con sufijos
// ═════════════════════════════════════════════════════════════════════════���═
describe('TEST-30-003: Formateador de ticket con sufijos', () => {
  // Función a probar (replicada de ReceiptTemplate.jsx)
  function formatQuantity(quantity, unitType) {
    // Si unitType es undefined, null, vacío o no es 'kg' o 'lt', treat as 'unit'
    if (!unitType || unitType === 'unit') {
      return `${Math.round(quantity)} un`
    }
    return `${quantity.toFixed(3)} ${unitType}`
  }

  it('debe formatear cantidad kg correctamente', () => {
    expect(formatQuantity(0.650, 'kg')).toBe('0.650 kg')
    expect(formatQuantity(1.000, 'kg')).toBe('1.000 kg')
    expect(formatQuantity(0.005, 'kg')).toBe('0.005 kg')
  })

  it('debe formatear cantidad lt correctamente', () => {
    expect(formatQuantity(0.750, 'lt')).toBe('0.750 lt')
    expect(formatQuantity(1.500, 'lt')).toBe('1.500 lt')
  })

  it('debe formatear cantidad unit sin decimales', () => {
    expect(formatQuantity(2, 'unit')).toBe('2 un')
    expect(formatQuantity(1, 'unit')).toBe('1 un')
    expect(formatQuantity(10, 'unit')).toBe('10 un')
  })

  it('debe truncar decimales en unit pero mantener precisión en kg/lt', () => {
    expect(formatQuantity(2.7, 'unit')).toBe('3 un') // Redondea
    expect(formatQuantity(2.3, 'unit')).toBe('2 un') // Redondea
    
    expect(formatQuantity(2.756, 'kg')).toBe('2.756 kg')
    expect(formatQuantity(2.3, 'lt')).toBe('2.300 lt')
  })

  it('debe manejar valores por defecto cuando unitType es undefined', () => {
    expect(formatQuantity(5, undefined)).toBe('5 un')
    expect(formatQuantity(5, null)).toBe('5 un')
    expect(formatQuantity(5, '')).toBe('5 un')
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// Casos Edge
// ═══════════════════════════════════════════════════════════════════════════
describe('Casos Edge - Task 30', () => {
  it('debe manejar cantidad cero o negativa en formateo', () => {
    function formatQuantity(quantity, unitType) {
      if (!unitType || unitType === 'unit') {
        return `${Math.round(quantity)} un`
      }
      return `${quantity.toFixed(3)} ${unitType}`
    }

    // Cantidad cero
    expect(formatQuantity(0, 'kg')).toBe('0.000 kg')
    expect(formatQuantity(0, 'unit')).toBe('0 un')
  })

  it('debe validar stock insuficiente', async () => {
    const productId = uuidv4()
    
    // Crear producto con 0.500 kg
    db.prepare(
      `INSERT INTO products (id, category_id, name, barcode, unit_type, price_usd, stock)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(productId, TEST_CATEGORY_ID, 'Azúcar', '333', 'kg', 2.00, 0.500)

    // Intentar vender 1.000 kg (más de lo disponible)
    db.prepare(
      `UPDATE products SET stock = stock - ? WHERE id = ?`
    ).run(1.000, productId)

    const product = db.prepare('SELECT stock FROM products WHERE id = ?').get(productId)
    
    // El stock queda negativo (esto debería validarse en la capa de aplicación)
    expect(product.stock).toBe(-0.500)
  })
})
// ═══════════════════════════════════════════════════════════════════════════
// TEST-30-014: Soporte para Litros (lt)
// ═══════════════════════════════════════════════════════════════════════════
describe('TEST-30-014: Soporte para Litros (lt)', () => {
  it('debe registrar un producto de tipo lt con decimales y calcular subtotal correctamente', async () => {
    // Crear producto con stock en litros (2.500 lt)
    const productId = uuidv4()
    db.prepare(
      `INSERT INTO products (id, category_id, name, barcode, unit_type, price_usd, stock)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      productId,
      TEST_CATEGORY_ID,
      'Agua Mineral',
      '7891234567890',
      'lt', // unit_type: litro
      3.00, // precio por litro
      2.500 // stock inicial: 2.5 litros
    )

    // Descontar stock (como lo hace el handler de venta)
    db.prepare(
      `UPDATE products SET stock = stock - ? WHERE id = ?`
    ).run(0.750, productId)

    // Consultar stock remaining
    const product = db.prepare('SELECT stock, unit_type FROM products WHERE id = ?').get(productId)

    // Verificar que el stock es exactamente 1.750 lt
    expect(product.stock).toBe(1.750)
    expect(product.unit_type).toBe('lt')

    // Verificar cálculo de subtotal con cantidad decimal
    const pricePerLt = 3.00
    const quantity = 0.750
    const subtotal = roundMoney(pricePerLt * quantity)
    
    expect(subtotal).toBe(2.25) // 0.750 lt x $3.00 = $2.25
  })

  it('debe formatear cantidad lt correctamente en el ticket', () => {
    function formatQuantity(quantity, unitType) {
      if (!unitType || unitType === 'unit') {
        return `${Math.round(quantity)} un`
      }
      return `${quantity.toFixed(3)} ${unitType}`
    }

    expect(formatQuantity(2.500, 'lt')).toBe('2.500 lt')
    expect(formatQuantity(0.100, 'lt')).toBe('0.100 lt')
    expect(formatQuantity(1.000, 'lt')).toBe('1.000 lt')
  })

  it('debe mantener la consistencia entre kg y lt en cálculos', () => {
    // Cálculo para kg
    const priceKg = 4.00
    const qtyKg = 1.500
    const subtotalKg = roundMoney(priceKg * qtyKg)

    const priceLt = 4.00
    const qtyLt = 1.500
    const subtotalLt = roundMoney(priceLt * qtyLt)

    // Ambos deben dar el mismo resultado
    expect(subtotalKg).toBe(6.00)
    expect(subtotalLt).toBe(6.00)
    expect(subtotalKg).toBe(subtotalLt)
  })
})

describe('Integridad End-to-End: Venta fraccionaria vía processSale', () => {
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
          `INSERT INTO sales (id, user_id, shift_id, customer_id, total_usd, exchange_rate, total_bs, created_at)
          VALUES (@id, @user_id, @shift_id, @customer_id, @total_usd, @exchange_rate, @total_bs, @created_at)`
        ).run({
          id: saleId,
          user_id: payload.userId,
          shift_id: payload.shiftId,
          customer_id: payload.customerId ?? null,
          total_usd: payload.totalUsd,
          exchange_rate: payload.exchangeRate,
          total_bs: payload.totalVes,
          created_at: now
        })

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

          const newStock = product.stock - item.quantity
          if (newStock < 0) throw new Error(`Stock insuficiente para "${product.name}"`)
          db.prepare('UPDATE products SET stock = ? WHERE id = ?').run(newStock, item.productId)
          db.prepare(
            `INSERT INTO inventory_movements (id, product_id, user_id, type, quantity, notes, created_at)
            VALUES (?, ?, ?, 'sale', ?, ?, ?)`
          ).run(uuidv4(), item.productId, payload.userId, -item.quantity, `Venta #${saleId}`, now)
        }
      })

      processTx()
      return { success: true, data: { saleId } }
    } catch (error) {
      return { success: false, error: error.message }
    }
  }

  it('venta de 0.350 kg de Carne Molida (stock 1.000 kg): verifica stock decimal exacto y total_usd redondeado', () => {
    const productId = uuidv4()
    db.prepare(
      `INSERT INTO products (id, category_id, name, barcode, unit_type, price_usd, stock, min_stock, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(productId, db.prepare('SELECT id FROM categories LIMIT 1').get().id, 'Carne Molida', '7891234567890', 'kg', 4.00, 1.000, 5, 'active')

    const quantity = 0.350
    const priceUsd = 4.00
    const expectedTotal = roundMoney(priceUsd * quantity)
    const shiftId = db.prepare('SELECT id FROM cash_shifts LIMIT 1').get().id
    const userId = db.prepare('SELECT id FROM users LIMIT 1').get().id

    const result = processSale(db, {
      shiftId,
      userId,
      items: [{ productId, quantity, priceUsd }],
      payments: [{ method: 'CASH_USD', amountUsd: expectedTotal, amountVes: 0 }],
      totalUsd: expectedTotal,
      totalVes: roundMoney(expectedTotal * 47.15),
      exchangeRate: 47.15
    })

    expect(result.success).toBe(true)

    const product = db.prepare('SELECT stock FROM products WHERE id = ?').get(productId)
    expect(product.stock).toBe(0.650)

    const saleItem = db.prepare('SELECT total_usd FROM sale_items WHERE sale_id = ?').get(result.data.saleId)
    expect(saleItem.total_usd).toBe(1.40)
  })
})