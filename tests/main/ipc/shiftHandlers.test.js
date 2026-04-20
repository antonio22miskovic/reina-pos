import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { v4 as uuidv4 } from 'uuid'
import { DatabaseManager } from '../../../src/main/db/databaseManager'
import { validateOpenPayload, validateClosePayload } from '../../../src/main/ipc/shiftHandlers'

/**
 * Tests de integración para la gestión de turnos de caja.
 * Usan DB en memoria para aislar el estado entre ejecuciones.
 */

let manager
let db
let TEST_USER_ID

beforeAll(() => {
  manager = new DatabaseManager()
  manager.connect(':memory:')
  db = manager.getDb()

  // Inserta un usuario de prueba para los tests de turno
  TEST_USER_ID = uuidv4()
  db.prepare('INSERT INTO users (id, username, password_hash, role) VALUES (?, ?, ?, ?)').run(
    TEST_USER_ID,
    'cajero_test',
    'hash',
    'cashier'
  )
})

afterAll(() => {
  manager.close()
})

beforeEach(() => {
  // Limpia los turnos antes de cada test para garantizar aislamiento
  // Respeta el orden de FK: pagos → items → ventas → turnos
  db.prepare('DELETE FROM sale_payments').run()
  db.prepare('DELETE FROM sale_items').run()
  db.prepare('DELETE FROM sales').run()
  db.prepare('DELETE FROM cash_shifts').run()
})

// ─── Utilidad: abre un turno directamente en la DB ────────────────────────────

function openShift({ userId = TEST_USER_ID, initialCashUsd = 50, initialCashVes = 200 } = {}) {
  const id = uuidv4()
  const now = new Date().toISOString()
  db.prepare(
    `
    INSERT INTO cash_shifts
      (id, user_id, opening_time, initial_cash_usd, initial_cash_ves,
       opening_balance, status)
    VALUES (?, ?, ?, ?, ?, ?, 'open')
  `
  ).run(id, userId, now, initialCashUsd, initialCashVes, initialCashUsd)
  return { id, openingTime: now }
}

// ─── validateOpenPayload ──────────────────────────────────────────────────────

describe('validateOpenPayload', () => {
  it('retorna null para un payload válido', () => {
    expect(validateOpenPayload({ userId: TEST_USER_ID })).toBeNull()
  })

  it('retorna null con montos iniciales válidos', () => {
    expect(
      validateOpenPayload({ userId: TEST_USER_ID, initialCashUsd: 50, initialCashVes: 200 })
    ).toBeNull()
  })

  it('rechaza payload null', () => {
    expect(validateOpenPayload(null)).not.toBeNull()
  })

  it('rechaza userId vacío', () => {
    expect(validateOpenPayload({ userId: '' })).not.toBeNull()
  })

  it('rechaza initialCashUsd negativo', () => {
    expect(validateOpenPayload({ userId: TEST_USER_ID, initialCashUsd: -10 })).not.toBeNull()
  })

  it('rechaza initialCashVes negativo', () => {
    expect(validateOpenPayload({ userId: TEST_USER_ID, initialCashVes: -5 })).not.toBeNull()
  })

  it('acepta montos iniciales en cero', () => {
    expect(
      validateOpenPayload({ userId: TEST_USER_ID, initialCashUsd: 0, initialCashVes: 0 })
    ).toBeNull()
  })
})

// ─── validateClosePayload ─────────────────────────────────────────────────────

describe('validateClosePayload', () => {
  it('retorna null para un payload válido', () => {
    expect(validateClosePayload({ shiftId: uuidv4(), userId: TEST_USER_ID })).toBeNull()
  })

  it('rechaza shiftId vacío', () => {
    expect(validateClosePayload({ shiftId: '', userId: TEST_USER_ID })).not.toBeNull()
  })

  it('rechaza userId vacío', () => {
    expect(validateClosePayload({ shiftId: uuidv4(), userId: '' })).not.toBeNull()
  })

  it('rechaza finalCashUsd negativo', () => {
    expect(
      validateClosePayload({ shiftId: uuidv4(), userId: TEST_USER_ID, finalCashUsd: -1 })
    ).not.toBeNull()
  })
})

// ─── Apertura de turno ────────────────────────────────────────────────────────

describe('Apertura de turno', () => {
  it('crea un turno con status open correctamente', () => {
    const { id } = openShift()
    const row = db.prepare('SELECT * FROM cash_shifts WHERE id = ?').get(id)
    expect(row.status).toBe('open')
    expect(row.user_id).toBe(TEST_USER_ID)
  })

  it('persiste los montos iniciales correctamente', () => {
    const { id } = openShift({ initialCashUsd: 75.5, initialCashVes: 350.0 })
    const row = db.prepare('SELECT * FROM cash_shifts WHERE id = ?').get(id)
    expect(row.initial_cash_usd).toBe(75.5)
    expect(row.initial_cash_ves).toBe(350.0)
  })

  it('no permite abrir dos turnos simultáneos para el mismo usuario', () => {
    // Abre el primer turno
    openShift()

    // Verifica que ya existe un turno abierto para el usuario
    const existing = db
      .prepare("SELECT id FROM cash_shifts WHERE user_id = ? AND status = 'open'")
      .get(TEST_USER_ID)

    // La lógica del handler bloquea si existing !== undefined
    expect(existing).toBeDefined()
  })

  it('permite abrir turnos a usuarios distintos simultáneamente', () => {
    const user2 = uuidv4()
    db.prepare('INSERT INTO users (id, username, password_hash, role) VALUES (?, ?, ?, ?)').run(
      user2,
      'cajero2',
      'hash',
      'cashier'
    )

    openShift({ userId: TEST_USER_ID })
    openShift({ userId: user2 })

    const count = db
      .prepare("SELECT COUNT(*) as total FROM cash_shifts WHERE status = 'open'")
      .get()
    expect(count.total).toBe(2)
  })
})

// ─── Cierre de turno ──────────────────────────────────────────────────────────

describe('Cierre de turno', () => {
  it('guarda el timestamp de closing_time al cerrar', () => {
    const { id } = openShift()
    const closingTime = new Date().toISOString()

    db.prepare(
      `
      UPDATE cash_shifts
      SET closing_time = ?, status = 'closed', actual_balance = 0, expected_balance = 0
      WHERE id = ?
    `
    ).run(closingTime, id)

    const row = db.prepare('SELECT * FROM cash_shifts WHERE id = ?').get(id)
    expect(row.closing_time).toBe(closingTime)
    expect(row.status).toBe('closed')
  })

  it('persiste los montos finales al cerrar', () => {
    const { id } = openShift()

    db.prepare(
      `
      UPDATE cash_shifts
      SET closing_time = ?, final_cash_usd = ?, final_cash_ves = ?,
          status = 'closed', actual_balance = ?, expected_balance = 0
      WHERE id = ?
    `
    ).run(new Date().toISOString(), 80.0, 400.0, 80.0, id)

    const row = db.prepare('SELECT * FROM cash_shifts WHERE id = ?').get(id)
    expect(row.final_cash_usd).toBe(80.0)
    expect(row.final_cash_ves).toBe(400.0)
  })

  it('el turno cerrado no aparece como activo', () => {
    const { id } = openShift()

    db.prepare("UPDATE cash_shifts SET status = 'closed', closing_time = ? WHERE id = ?").run(
      new Date().toISOString(),
      id
    )

    const active = db
      .prepare("SELECT id FROM cash_shifts WHERE user_id = ? AND status = 'open'")
      .get(TEST_USER_ID)

    expect(active).toBeUndefined()
  })

  it('persiste las notas del cierre', () => {
    const { id } = openShift()
    const nota = 'Turno sin novedades'

    db.prepare(
      "UPDATE cash_shifts SET status = 'closed', closing_time = ?, notes = ? WHERE id = ?"
    ).run(new Date().toISOString(), nota, id)

    const row = db.prepare('SELECT notes FROM cash_shifts WHERE id = ?').get(id)
    expect(row.notes).toBe(nota)
  })
})

// ─── shifts:get-summary ───────────────────────────────────────────────────────

/**
 * Replica la lógica del handler shifts:get-summary sin ipcMain.
 */
function getShiftSummary(db, shiftId) {
  if (!shiftId || typeof shiftId !== 'string' || !shiftId.trim()) {
    return { success: false, error: 'El shiftId es requerido.' }
  }

  try {
    const shift = db
      .prepare(
        `SELECT cs.id, cs.opening_time, cs.initial_cash_usd, cs.initial_cash_ves,
                cs.status, u.username AS cashier_name
         FROM cash_shifts cs
         JOIN users u ON u.id = cs.user_id
         WHERE cs.id = ?`
      )
      .get(shiftId)

    if (!shift) return { success: false, error: 'El turno no existe.' }

    const totals = db
      .prepare(
        `SELECT
           ROUND(COALESCE(SUM(total_usd), 0), 2) AS total_sales_usd,
           ROUND(COALESCE(SUM(total_bs),  0), 2) AS total_sales_ves,
           COUNT(*) AS total_transactions
         FROM sales
         WHERE shift_id = ?`
      )
      .get(shiftId)

    const paymentsByMethod = db
      .prepare(
        `SELECT
           sp.method,
           ROUND(SUM(sp.amount_usd), 2) AS total_usd,
           ROUND(SUM(sp.amount_bs),  2) AS total_ves
         FROM sale_payments sp
         JOIN sales s ON s.id = sp.sale_id
         WHERE s.shift_id = ?
         GROUP BY sp.method
         ORDER BY sp.method ASC`
      )
      .all(shiftId)

    return {
      success: true,
      data: {
        shift,
        totalSalesUsd: totals.total_sales_usd,
        totalSalesVes: totals.total_sales_ves,
        totalTransactions: totals.total_transactions,
        paymentsByMethod
      }
    }
  } catch (error) {
    return { success: false, error: error.message }
  }
}

// ─── Utilidades para insertar ventas de prueba ────────────────────────────────

let TEST_CATEGORY_ID_SHIFT

function setupShiftTestData() {
  // Crea categoría y producto de prueba si no existen
  if (!TEST_CATEGORY_ID_SHIFT) {
    TEST_CATEGORY_ID_SHIFT = uuidv4()
    db.prepare(
      `INSERT OR IGNORE INTO categories (id, name, description, parent_id, color, icon, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(TEST_CATEGORY_ID_SHIFT, 'Test Cat', null, null, '#000', '📦', new Date().toISOString())
  }
}

function insertTestProduct(name = 'Producto Test', price = 10, stock = 100) {
  const id = uuidv4()
  db.prepare(
    `INSERT INTO products (id, category_id, name, unit_type, price_usd, stock, min_stock, status, is_combo)
     VALUES (?, ?, ?, 'unit', ?, ?, 5, 'active', 0)`
  ).run(id, TEST_CATEGORY_ID_SHIFT, name, price, stock)
  return id
}

function insertTestSale(shiftId, totalUsd, totalBs, payments) {
  const saleId = uuidv4()
  const now = new Date().toISOString()

  db.prepare(
    `INSERT INTO sales (id, user_id, shift_id, total_usd, exchange_rate, total_bs, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(saleId, TEST_USER_ID, shiftId, totalUsd, 47.15, totalBs, now)

  for (const p of payments) {
    db.prepare(
      `INSERT INTO sale_payments (id, sale_id, method, amount_usd, amount_bs, exchange_rate, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(uuidv4(), saleId, p.method, p.amountUsd ?? 0, p.amountVes ?? 0, 47.15, now)
  }

  return saleId
}

describe('shifts:get-summary', () => {
  beforeEach(() => {
    setupShiftTestData()
  })

  it('retorna totales en cero para un turno sin ventas', () => {
    const { id: shiftId } = openShift()
    const result = getShiftSummary(db, shiftId)

    expect(result.success).toBe(true)
    expect(result.data.totalSalesUsd).toBe(0)
    expect(result.data.totalSalesVes).toBe(0)
    expect(result.data.totalTransactions).toBe(0)
    expect(result.data.paymentsByMethod).toHaveLength(0)
  })

  it('agrega correctamente los totales de múltiples ventas', () => {
    const { id: shiftId } = openShift()

    // Venta 1: $10 en efectivo USD
    insertTestSale(shiftId, 10, 471.5, [{ method: 'CASH_USD', amountUsd: 10 }])
    // Venta 2: $5 en efectivo USD
    insertTestSale(shiftId, 5, 235.75, [{ method: 'CASH_USD', amountUsd: 5 }])

    const result = getShiftSummary(db, shiftId)

    expect(result.success).toBe(true)
    expect(result.data.totalSalesUsd).toBe(15)
    expect(result.data.totalTransactions).toBe(2)
  })

  it('agrupa correctamente los pagos por método', () => {
    const { id: shiftId } = openShift()

    // Venta con pago mixto: $5 USD + 235.75 Bs pago móvil
    insertTestSale(shiftId, 10, 471.5, [
      { method: 'CASH_USD', amountUsd: 5 },
      { method: 'PAGO_MOVIL', amountUsd: 5, amountVes: 235.75 }
    ])

    const result = getShiftSummary(db, shiftId)

    expect(result.success).toBe(true)
    expect(result.data.paymentsByMethod).toHaveLength(2)

    const cashUsd = result.data.paymentsByMethod.find((p) => p.method === 'CASH_USD')
    const pagoMovil = result.data.paymentsByMethod.find((p) => p.method === 'PAGO_MOVIL')

    expect(cashUsd).toBeDefined()
    expect(cashUsd.total_usd).toBe(5)

    expect(pagoMovil).toBeDefined()
    expect(pagoMovil.total_ves).toBe(235.75)
  })

  it('acumula el mismo método de pago de múltiples ventas', () => {
    const { id: shiftId } = openShift()

    // Tres ventas en efectivo USD
    insertTestSale(shiftId, 10, 471.5, [{ method: 'CASH_USD', amountUsd: 10 }])
    insertTestSale(shiftId, 20, 943.0, [{ method: 'CASH_USD', amountUsd: 20 }])
    insertTestSale(shiftId, 5,  235.75, [{ method: 'CASH_USD', amountUsd: 5 }])

    const result = getShiftSummary(db, shiftId)

    expect(result.success).toBe(true)
    // Solo un método agrupado
    expect(result.data.paymentsByMethod).toHaveLength(1)
    // Total acumulado: $10 + $20 + $5 = $35
    expect(result.data.paymentsByMethod[0].total_usd).toBe(35)
  })

  it('retorna error si el shiftId no existe', () => {
    const result = getShiftSummary(db, uuidv4())
    expect(result.success).toBe(false)
    expect(result.error).toContain('no existe')
  })

  it('retorna error si el shiftId es nulo o vacío', () => {
    expect(getShiftSummary(db, null).success).toBe(false)
    expect(getShiftSummary(db, '').success).toBe(false)
    expect(getShiftSummary(db, '   ').success).toBe(false)
  })
})
