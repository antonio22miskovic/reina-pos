import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest'
import { v4 as uuidv4 } from 'uuid'
import { DatabaseManager } from '../../../src/main/db/databaseManager'

/**
 * Tests de integración para la lógica de configuración de impresora térmica.
 * Usan DB en memoria para aislar el estado entre ejecuciones.
 * NO usan ipcMain — replican la lógica de los handlers directamente.
 */

let manager
let db
const TEST_SETTINGS_ID = uuidv4()

beforeAll(() => {
  manager = new DatabaseManager()
  manager.connect(':memory:')
  db = manager.getDb()

  db.prepare(
    `INSERT INTO business_settings
      (id, business_name, rif, tenant_id, license_key, license_mode, max_nodes)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(TEST_SETTINGS_ID, 'Test Business', 'J-123456780', uuidv4(), 'KEY-001', 'FLAT', 1)
})

afterAll(() => {
  manager.close()
})

beforeEach(() => {
  db.prepare(
    `UPDATE business_settings
     SET printer_enabled = 0, printer_ip = NULL, printer_port = 9100
     WHERE id = ?`
  ).run(TEST_SETTINGS_ID)
})

// ─── Función auxiliar: replica printer:get-config ──────────────────────────────

function getPrinterConfig() {
  const row = db
    .prepare(
      `SELECT printer_enabled, printer_ip, printer_port
       FROM business_settings LIMIT 1`
    )
    .get() ?? {}
  return {
    success: true,
    data: {
      enabled: Boolean(row.printer_enabled),
      ip: row.printer_ip ?? '',
      port: row.printer_port ?? 9100
    }
  }
}

// ─── Función auxiliar: replica printer:set-config ──────────────────────────────

function setPrinterConfig(payload) {
  db.prepare(
    `UPDATE business_settings
     SET printer_enabled = ?, printer_ip = ?, printer_port = ?
     WHERE id = (SELECT id FROM business_settings LIMIT 1)`
  ).run(
    payload.enabled ? 1 : 0,
    payload.ip?.trim() || null,
    parseInt(payload.port, 10) || 9100
  )
  return { success: true }
}

// ─── Función auxiliar: replica printer:print-receipt ───────────────────────────

function printReceipt(payload) {
  if (!payload || !payload.saleId) {
    return { success: false, error: 'saleId es requerido.' }
  }

  const config = db.prepare(
    'SELECT printer_enabled, printer_ip, printer_port FROM business_settings LIMIT 1'
  ).get()
  if (!config?.printer_enabled || !config?.printer_ip) {
    return { success: false, error: 'Impresora no configurada.' }
  }

  const sale = db
    .prepare(
      `SELECT s.id, s.invoice_number, s.total_usd, s.exchange_rate, s.total_bs,
              s.created_at, s.is_credit, s.credit_amount_usd,
              u.username AS cashier_name,
              c.full_name AS customer_name,
              c.tax_id AS customer_tax_id,
              c.identification_number AS customer_id_number
       FROM sales s
       JOIN users u ON u.id = s.user_id
       LEFT JOIN customers c ON c.id = s.customer_id
       WHERE s.id = ?`
    )
    .get(payload.saleId)
  if (!sale) return { success: false, error: 'Venta no encontrada.' }

  return { success: true }
}

// ─── Tests: get-config ─────────────────────────────────────────────────────────

describe('printer:get-config', () => {
  it('retorna enabled=false por defecto', () => {
    const result = getPrinterConfig()
    expect(result.success).toBe(true)
    expect(result.data.enabled).toBe(false)
  })

  it('retorna ip vacía por defecto', () => {
    const result = getPrinterConfig()
    expect(result.data.ip).toBe('')
  })

  it('retorna port=9100 por defecto', () => {
    const result = getPrinterConfig()
    expect(result.data.port).toBe(9100)
  })

  it('retorna los valores guardados después de set-config', () => {
    setPrinterConfig({ enabled: true, ip: '192.168.1.100', port: 9100 })
    const result = getPrinterConfig()
    expect(result.data.enabled).toBe(true)
    expect(result.data.ip).toBe('192.168.1.100')
    expect(result.data.port).toBe(9100)
  })

  it('retorna enabled=true después de guardar', () => {
    setPrinterConfig({ enabled: true, ip: '10.0.0.50', port: 9100 })
    const result = getPrinterConfig()
    expect(result.data.enabled).toBe(true)
  })

  it('retorna false si se deshabilita después de haber estado habilitado', () => {
    setPrinterConfig({ enabled: true, ip: '10.0.0.50', port: 9100 })
    setPrinterConfig({ enabled: false, ip: '10.0.0.50', port: 9100 })
    const result = getPrinterConfig()
    expect(result.data.enabled).toBe(false)
  })
})

// ─── Tests: set-config ─────────────────────────────────────────────────────────

describe('printer:set-config', () => {
  it('guarda enabled=1 cuando payload.enabled es true', () => {
    setPrinterConfig({ enabled: true, ip: '192.168.1.10', port: 9100 })
    const row = db.prepare('SELECT printer_enabled FROM business_settings LIMIT 1').get()
    expect(row.printer_enabled).toBe(1)
  })

  it('guarda ip correctamente', () => {
    setPrinterConfig({ enabled: true, ip: '192.168.1.10', port: 9100 })
    const row = db.prepare('SELECT printer_ip FROM business_settings LIMIT 1').get()
    expect(row.printer_ip).toBe('192.168.1.10')
  })

  it('guarda puerto correctamente', () => {
    setPrinterConfig({ enabled: true, ip: '10.0.0.1', port: 9100 })
    const row = db.prepare('SELECT printer_port FROM business_settings LIMIT 1').get()
    expect(row.printer_port).toBe(9100)
  })

  it('guarda puerto personalizado correctamente', () => {
    setPrinterConfig({ enabled: true, ip: '10.0.0.1', port: 9101 })
    const row = db.prepare('SELECT printer_port FROM business_settings LIMIT 1').get()
    expect(row.printer_port).toBe(9101)
  })

  it('usa 9100 como default si port es NaN después de parseInt', () => {
    setPrinterConfig({ enabled: true, ip: '10.0.0.1', port: 'abc' })
    const row = db.prepare('SELECT printer_port FROM business_settings LIMIT 1').get()
    expect(row.printer_port).toBe(9100)
  })

  it('trimea espacios de la IP', () => {
    setPrinterConfig({ enabled: true, ip: '  192.168.1.1  ', port: 9100 })
    const row = db.prepare('SELECT printer_ip FROM business_settings LIMIT 1').get()
    expect(row.printer_ip).toBe('192.168.1.1')
  })

  it('guarda ip como NULL si está vacía', () => {
    setPrinterConfig({ enabled: true, ip: '', port: 9100 })
    const row = db.prepare('SELECT printer_ip FROM business_settings LIMIT 1').get()
    expect(row.printer_ip).toBeNull()
  })
})

// ─── Tests: print-receipt ──────────────────────────────────────────────────────

describe('printer:print-receipt', () => {
  it('retorna error si falta saleId', () => {
    const result = printReceipt(null)
    expect(result.success).toBe(false)
    expect(result.error).toBe('saleId es requerido.')
  })

  it('retorna error si saleId es undefined', () => {
    const result = printReceipt({})
    expect(result.success).toBe(false)
    expect(result.error).toBe('saleId es requerido.')
  })

  it('retorna error si impresora no está configurada', () => {
    const result = printReceipt({ saleId: 'some-id' })
    expect(result.success).toBe(false)
    expect(result.error).toBe('Impresora no configurada.')
  })

  it('retorna error si impresora está deshabilitada aunque tenga IP', () => {
    setPrinterConfig({ enabled: false, ip: '192.168.1.100', port: 9100 })
    const result = printReceipt({ saleId: 'some-id' })
    expect(result.success).toBe(false)
    expect(result.error).toBe('Impresora no configurada.')
  })

  it('retorna error si impresora habilitada pero sin IP', () => {
    setPrinterConfig({ enabled: true, ip: '', port: 9100 })
    const result = printReceipt({ saleId: 'some-id' })
    expect(result.success).toBe(false)
    expect(result.error).toBe('Impresora no configurada.')
  })

  it('retorna error si la venta no existe', () => {
    setPrinterConfig({ enabled: true, ip: '192.168.1.100', port: 9100 })
    const result = printReceipt({ saleId: 'non-existent-id' })
    expect(result.success).toBe(false)
    expect(result.error).toBe('Venta no encontrada.')
  })

  it('retorna success si la venta existe y la impresora está configurada', () => {
    const userId = uuidv4()
    const customerId = uuidv4()
    const saleId = uuidv4()

    db.prepare('INSERT INTO users (id, username, password_hash, role) VALUES (?, ?, ?, ?)').run(
      userId, 'cajero', 'hash', 'cashier'
    )
    db.prepare('INSERT INTO customers (id, identification_number, full_name, tax_id, phone, email, blocked) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
      customerId, 'V-12345678', 'Juan Pérez', 'V12345678', '0412-1112233', 'juan@mail.com', 0
    )
    const shiftId = uuidv4()
    const productId = uuidv4()
    const categoryId = uuidv4()

    db.prepare(
      `INSERT INTO cash_shifts (id, user_id, opening_time, status)
       VALUES (?, ?, ?, ?)`
    ).run(shiftId, userId, new Date().toISOString(), 'open')

    db.prepare(
      `INSERT INTO categories (id, name, updated_at)
       VALUES (?, ?, ?)`
    ).run(categoryId, 'Test Category', new Date().toISOString())

    db.prepare(
      `INSERT INTO products (id, category_id, barcode, name, unit_type, price_usd, stock, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(productId, categoryId, '123456789', 'Test Product', 'unit', 10, 100, new Date().toISOString())

    db.prepare(
      `INSERT INTO sales (id, user_id, customer_id, shift_id, total_usd, exchange_rate, total_bs, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(saleId, userId, customerId, shiftId, 100, 46.8, 4680, new Date().toISOString())

    db.prepare(
      `INSERT INTO sale_items (id, sale_id, product_id, quantity, price_usd, total_usd)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(uuidv4(), saleId, productId, 2, 50, 100)

    setPrinterConfig({ enabled: true, ip: '192.168.1.100', port: 9100 })

    const result = printReceipt({ saleId })
    expect(result.success).toBe(true)
  })
})
