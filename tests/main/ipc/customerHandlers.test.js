import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { v4 as uuidv4 } from 'uuid'
import { DatabaseManager } from '../../../src/main/db/databaseManager'
import { validateCustomerPayload } from '../../../src/main/ipc/customerHandlers'

/**
 * Tests de integración para el CRM de clientes (Task 9).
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
    TEST_USER_ID, 'cajero_test', 'hash', 'cashier'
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
  // Limpia en orden FK
  db.prepare('DELETE FROM sale_payments').run()
  db.prepare('DELETE FROM sale_items').run()
  db.prepare('DELETE FROM sales').run()
  db.prepare('DELETE FROM customers').run()
})

// ─── Utilidades ───────────────────────────────────────────────────────────────

function upsertCustomer(taxId, name, phone = null) {
  const normalized = taxId.trim().toUpperCase()
  const existing = db
    .prepare('SELECT id FROM customers WHERE tax_id = ? OR identification_number = ?')
    .get(normalized, normalized)

  if (existing) {
    db.prepare('UPDATE customers SET full_name = ?, phone = ?, tax_id = ? WHERE id = ?').run(
      name, phone, normalized, existing.id
    )
    return existing.id
  }

  const id = uuidv4()
  const now = new Date().toISOString()
  db.prepare(
    `INSERT INTO customers (id, identification_number, tax_id, full_name, phone, balance, created_at)
     VALUES (?, ?, ?, ?, ?, 0, ?)`
  ).run(id, normalized, normalized, name, phone, now)
  return id
}

function insertSaleForCustomer(customerId, totalUsd, isCredit = false, creditAmount = 0) {
  const saleId = uuidv4()
  const now = new Date().toISOString()
  db.prepare(
    `INSERT INTO sales (id, user_id, shift_id, customer_id, total_usd, exchange_rate,
                        total_bs, is_credit, credit_amount_usd, created_at, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed')`
  ).run(saleId, TEST_USER_ID, TEST_SHIFT_ID, customerId, totalUsd, 47.15,
        totalUsd * 47.15, isCredit ? 1 : 0, creditAmount, now)
  return saleId
}

// ─── validateCustomerPayload ──────────────────────────────────────────────────

describe('validateCustomerPayload', () => {
  it('acepta payload válido', () => {
    expect(validateCustomerPayload({ taxId: 'V-12345678', name: 'Juan Pérez' })).toBeNull()
  })

  it('rechaza taxId vacío', () => {
    expect(validateCustomerPayload({ taxId: '', name: 'Juan' })).not.toBeNull()
  })

  it('rechaza nombre vacío', () => {
    expect(validateCustomerPayload({ taxId: 'V-123', name: '' })).not.toBeNull()
  })

  it('rechaza payload null', () => {
    expect(validateCustomerPayload(null)).not.toBeNull()
  })

  it('rechaza email con formato inválido', () => {
    expect(validateCustomerPayload({ taxId: 'V-123', name: 'Juan', email: 'no-es-email' })).not.toBeNull()
  })

  it('acepta email con formato válido', () => {
    expect(validateCustomerPayload({ taxId: 'V-123', name: 'Juan', email: 'juan@test.com' })).toBeNull()
  })
})

// ─── Unicidad de Cédula/RIF ───────────────────────────────────────────────────

describe('Unicidad de Cédula/RIF', () => {
  it('no permite dos clientes con el mismo tax_id', () => {
    upsertCustomer('V-12345678', 'Cliente Uno')

    // Intenta insertar directamente con el mismo identification_number
    expect(() => {
      db.prepare(
        `INSERT INTO customers (id, identification_number, tax_id, full_name, balance, created_at)
         VALUES (?, ?, ?, ?, 0, ?)`
      ).run(uuidv4(), 'V-12345678', 'V-12345678', 'Cliente Dos', new Date().toISOString())
    }).toThrow()
  })

  it('upsert actualiza el cliente existente en lugar de crear uno nuevo', () => {
    const id1 = upsertCustomer('V-99999999', 'Nombre Original')
    const id2 = upsertCustomer('V-99999999', 'Nombre Actualizado')

    // Debe ser el mismo ID
    expect(id1).toBe(id2)

    const customer = db.prepare('SELECT full_name FROM customers WHERE id = ?').get(id1)
    expect(customer.full_name).toBe('Nombre Actualizado')

    // Solo debe haber un registro
    const count = db.prepare("SELECT COUNT(*) AS c FROM customers WHERE tax_id = 'V-99999999'").get()
    expect(count.c).toBe(1)
  })

  it('normaliza el tax_id a mayúsculas', () => {
    upsertCustomer('v-12345678', 'Cliente Minúscula')
    const customer = db.prepare("SELECT tax_id FROM customers WHERE tax_id = 'V-12345678'").get()
    expect(customer).toBeDefined()
    expect(customer.tax_id).toBe('V-12345678')
  })
})

// ─── Asociación de venta a cliente ───────────────────────────────────────────

describe('Asociación de venta a cliente', () => {
  it('la venta se asocia correctamente al customer_id en la DB', () => {
    const customerId = upsertCustomer('J-87654321', 'Empresa Test')
    const saleId = insertSaleForCustomer(customerId, 50)

    const sale = db.prepare('SELECT customer_id FROM sales WHERE id = ?').get(saleId)
    expect(sale.customer_id).toBe(customerId)
  })

  it('una venta a crédito aumenta el balance del cliente', () => {
    const customerId = upsertCustomer('V-11111111', 'Cliente Crédito')

    // Simula lo que hace process-sale con crédito
    const creditAmount = 15.50
    insertSaleForCustomer(customerId, 25, true, creditAmount)
    db.prepare('UPDATE customers SET balance = ROUND(balance + ?, 2) WHERE id = ?').run(
      creditAmount, customerId
    )

    const customer = db.prepare('SELECT balance FROM customers WHERE id = ?').get(customerId)
    expect(customer.balance).toBe(15.50)
  })

  it('pagar el saldo reduce el balance correctamente', () => {
    const customerId = upsertCustomer('V-22222222', 'Cliente Pago')
    db.prepare('UPDATE customers SET balance = 30.00 WHERE id = ?').run(customerId)

    // Abona $10
    db.prepare('UPDATE customers SET balance = ROUND(balance - ?, 2) WHERE id = ?').run(10, customerId)

    const customer = db.prepare('SELECT balance FROM customers WHERE id = ?').get(customerId)
    expect(customer.balance).toBe(20.00)
  })

  it('una venta sin cliente tiene customer_id NULL', () => {
    const saleId = insertSaleForCustomer(null, 10)
    const sale = db.prepare('SELECT customer_id FROM sales WHERE id = ?').get(saleId)
    expect(sale.customer_id).toBeNull()
  })
})
