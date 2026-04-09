import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { v4 as uuidv4 } from 'uuid'
import { DatabaseManager } from '../../../src/main/db/databaseManager'
import { validateRatePayload } from '../../../src/main/ipc/settingsHandlers'

/**
 * Tests de integración para la lógica de tasa de cambio.
 * Usan DB en memoria para aislar el estado entre ejecuciones.
 */

let manager
let testDb
const TEST_USER_ID = uuidv4()
const TEST_SETTINGS_ID = uuidv4()

beforeAll(() => {
  // Inicializa la DB en memoria con el schema completo
  manager = new DatabaseManager()
  manager.connect(':memory:')
  testDb = manager.getDb()

  // Inserta un usuario y una configuración de negocio de prueba
  testDb
    .prepare('INSERT INTO users (id, username, password_hash, role) VALUES (?, ?, ?, ?)')
    .run(TEST_USER_ID, 'testadmin', 'hash', 'admin')

  testDb
    .prepare(
      `INSERT INTO business_settings
        (id, business_name, rif, tenant_id, license_key, license_mode, max_nodes)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(TEST_SETTINGS_ID, 'Test Business', 'J-12345678-0', uuidv4(), 'KEY-001', 'FLAT', 1)
})

afterAll(() => {
  manager.close()
})

// ─── Función auxiliar que replica la lógica del handler sin ipcMain ───────────

function insertRate(db, rate, userId) {
  const id = uuidv4()
  const now = new Date().toISOString()

  const updateRate = db.transaction(() => {
    db.prepare(
      'INSERT INTO exchange_rates_history (id, rate, user_id, created_at) VALUES (?, ?, ?, ?)'
    ).run(id, rate, userId, now)

    db.prepare('UPDATE business_settings SET last_rate = ? WHERE id = ?').run(
      rate,
      TEST_SETTINGS_ID
    )
  })

  updateRate()
  return { id, rate, createdAt: now }
}

// ─── Tests de validateRatePayload ─────────────────────────────────────────────

describe('validateRatePayload', () => {
  it('retorna null para un payload válido', () => {
    expect(validateRatePayload({ rate: 36.55, userId: TEST_USER_ID })).toBeNull()
  })

  it('rechaza tasa igual a cero', () => {
    expect(validateRatePayload({ rate: 0, userId: TEST_USER_ID })).not.toBeNull()
  })

  it('rechaza tasa negativa', () => {
    expect(validateRatePayload({ rate: -10, userId: TEST_USER_ID })).not.toBeNull()
  })

  it('rechaza tasa no numérica (string)', () => {
    expect(validateRatePayload({ rate: '36.55', userId: TEST_USER_ID })).not.toBeNull()
  })

  it('rechaza tasa Infinity', () => {
    expect(validateRatePayload({ rate: Infinity, userId: TEST_USER_ID })).not.toBeNull()
  })

  it('rechaza tasa NaN', () => {
    expect(validateRatePayload({ rate: NaN, userId: TEST_USER_ID })).not.toBeNull()
  })

  it('rechaza userId vacío', () => {
    expect(validateRatePayload({ rate: 36.55, userId: '' })).not.toBeNull()
  })

  it('rechaza payload null', () => {
    expect(validateRatePayload(null)).not.toBeNull()
  })
})

// ─── Tests de auditoría: el histórico guarda el user_id correctamente ─────────

describe('exchange_rates_history — auditoría', () => {
  it('guarda el user_id correcto en el registro de auditoría', () => {
    const { id } = insertRate(testDb, 36.55, TEST_USER_ID)

    const row = testDb.prepare('SELECT * FROM exchange_rates_history WHERE id = ?').get(id)

    expect(row.user_id).toBe(TEST_USER_ID)
  })

  it('guarda la tasa correcta en el registro', () => {
    const { id } = insertRate(testDb, 40.25, TEST_USER_ID)

    const row = testDb.prepare('SELECT * FROM exchange_rates_history WHERE id = ?').get(id)

    expect(row.rate).toBe(40.25)
  })

  it('actualiza last_rate en business_settings al insertar nueva tasa', () => {
    insertRate(testDb, 38.1, TEST_USER_ID)

    const settings = testDb
      .prepare('SELECT last_rate FROM business_settings WHERE id = ?')
      .get(TEST_SETTINGS_ID)

    expect(settings.last_rate).toBe(38.1)
  })

  it('el histórico acumula múltiples registros correctamente', () => {
    // Limpia registros anteriores para este test
    testDb.prepare('DELETE FROM exchange_rates_history').run()

    insertRate(testDb, 35.0, TEST_USER_ID)
    insertRate(testDb, 36.0, TEST_USER_ID)
    insertRate(testDb, 37.0, TEST_USER_ID)

    const count = testDb.prepare('SELECT COUNT(*) as total FROM exchange_rates_history').get()

    expect(count.total).toBe(3)
  })
})
