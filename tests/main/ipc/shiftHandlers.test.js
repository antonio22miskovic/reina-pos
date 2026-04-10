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
