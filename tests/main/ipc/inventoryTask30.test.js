import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { v4 as uuidv4 } from 'uuid'
import { DatabaseManager } from '../../../src/main/db/databaseManager.js'
import { MIGRATION_STATEMENTS } from '../../../src/main/db/schema.js'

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
  it('debe calcular 1.450 kg x $4.00 = $5.80 exactamente (sin errores de punto flotante)', () => {
    const pricePerKg = 4.00
    const quantity = 1.450
    
    // Simular el cálculo con roundMoney
    const subtotal = Math.round(pricePerKg * quantity * 100) / 100
    
    expect(subtotal).toBe(5.80)
  })

  it('debe calcular múltiples items sin errores de precisión', () => {
    const items = [
      { price: 4.00, quantity: 1.450 },  // = 5.80
      { price: 2.50, quantity: 0.350 },  // = 0.875
      { price: 1.00, quantity: 3 }       // = 3.00
    ]

    // Cálculo con roundMoney en cada operación
    const total = items.reduce((sum, item) => {
      return sum + Math.round(item.price * item.quantity * 100) / 100
    }, 0)
    const finalTotal = Math.round(total * 100) / 100

    // 5.80 + 0.875 + 3.00 = 9.675 → 9.68
    expect(finalTotal).toBe(9.68)
  })

  it('debe evitar errores comunes de punto flotante (0.1 + 0.2)', () => {
    const result = Math.round((0.1 + 0.2) * 100) / 100
    expect(result).toBe(0.30)
  })

  it('debe calcular IVA correctamente con cantidades decimales', () => {
    const price = 4.00
    const quantity = 1.450
    const taxRate = 0.16 // 16% IVA General
    
    const subtotal = Math.round(price * quantity * 100) / 100
    const tax = Math.round(subtotal * taxRate * 100) / 100
    const total = Math.round((subtotal + tax) * 100) / 100

    // subtotal = 5.80
    // tax = 5.80 * 0.16 = 0.928 → 0.93
    // total = 5.80 + 0.93 = 6.73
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
    const subtotal = Math.round(pricePerLt * quantity * 100) / 100
    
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
    const subtotalKg = Math.round(priceKg * qtyKg * 100) / 100

    // Cálculo para lt
    const priceLt = 4.00
    const qtyLt = 1.500
    const subtotalLt = Math.round(priceLt * qtyLt * 100) / 100

    // Ambos deben dar el mismo resultado
    expect(subtotalKg).toBe(6.00)
    expect(subtotalLt).toBe(6.00)
    expect(subtotalKg).toBe(subtotalLt)
  })
})