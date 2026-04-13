import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest'
import { v4 as uuidv4 } from 'uuid'
import { DatabaseManager } from '../../../src/main/db/databaseManager'
import { validateRatePayload, scrapeBcvRate } from '../../../src/main/ipc/settingsHandlers'

// Mockeamos axios para aislar el scraper de la red real
vi.mock('axios')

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

// ─── Tests de paginación y filtros del histórico (Tarea 5H) ──────────────────

describe('get-rate-history — paginación y filtros', () => {
  /**
   * Función auxiliar que replica la lógica del handler con paginación.
   */
  function getRateHistory(db, { page = 1, pageSize = 10, filters = {}, sort = {} } = {}) {
    const validSortFields = { created_at: 'erh.created_at', rate: 'erh.rate' }
    const sortField = validSortFields[sort.field] ?? 'erh.created_at'
    const sortDir = sort.direction === 'ASC' ? 'ASC' : 'DESC'

    const conditions = []
    const params = []
    if (filters.dateFrom) {
      conditions.push('erh.created_at >= ?')
      params.push(filters.dateFrom)
    }
    if (filters.dateTo) {
      conditions.push('erh.created_at <= ?')
      params.push(filters.dateTo)
    }
    if (typeof filters.priceMin === 'number') {
      conditions.push('erh.rate >= ?')
      params.push(filters.priceMin)
    }
    if (typeof filters.priceMax === 'number') {
      conditions.push('erh.rate <= ?')
      params.push(filters.priceMax)
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''
    const baseQuery = `FROM exchange_rates_history erh LEFT JOIN users u ON u.id = erh.user_id ${whereClause}`

    const totalCount = db.prepare(`SELECT COUNT(*) as total ${baseQuery}`).get(...params).total
    const offset = (page - 1) * pageSize

    const rows = db
      .prepare(
        `
      SELECT erh.id, erh.rate, erh.created_at AS createdAt, u.username AS updatedBy
      ${baseQuery}
      ORDER BY ${sortField} ${sortDir}
      LIMIT ? OFFSET ?
    `
      )
      .all(...params, pageSize, offset)

    return {
      data: rows,
      meta: { totalCount, page, pageSize, totalPages: Math.ceil(totalCount / pageSize) }
    }
  }

  beforeEach(() => {
    // Limpia el histórico antes de cada test de paginación
    testDb.prepare('DELETE FROM exchange_rates_history').run()
  })

  it('retorna exactamente 10 registros por defecto', () => {
    // Inserta 15 registros
    for (let i = 1; i <= 15; i++) {
      testDb
        .prepare(
          'INSERT INTO exchange_rates_history (id, rate, user_id, created_at) VALUES (?, ?, ?, ?)'
        )
        .run(uuidv4(), 30 + i, TEST_USER_ID, new Date(Date.now() + i * 1000).toISOString())
    }

    const result = getRateHistory(testDb, { pageSize: 10 })

    expect(result.data).toHaveLength(10)
    expect(result.meta.totalCount).toBe(15)
    expect(result.meta.totalPages).toBe(2)
  })

  it('la paginación retorna el subconjunto correcto en la página 2', () => {
    // Inserta 12 registros con tasas conocidas
    for (let i = 1; i <= 12; i++) {
      testDb
        .prepare(
          'INSERT INTO exchange_rates_history (id, rate, user_id, created_at) VALUES (?, ?, ?, ?)'
        )
        .run(uuidv4(), i, TEST_USER_ID, new Date(Date.now() + i * 1000).toISOString())
    }

    const page1 = getRateHistory(testDb, { page: 1, pageSize: 5 })
    const page2 = getRateHistory(testDb, { page: 2, pageSize: 5 })

    expect(page1.data).toHaveLength(5)
    expect(page2.data).toHaveLength(5)
    // Los IDs de página 1 y página 2 no deben solaparse
    const ids1 = new Set(page1.data.map((r) => r.id))
    const ids2 = new Set(page2.data.map((r) => r.id))
    expect([...ids1].some((id) => ids2.has(id))).toBe(false)
  })

  it('el filtro de fecha excluye registros fuera del rango dateFrom/dateTo', () => {
    const base = new Date('2025-01-01T00:00:00Z')
    // Inserta 3 registros en fechas distintas
    testDb
      .prepare(
        'INSERT INTO exchange_rates_history (id, rate, user_id, created_at) VALUES (?, ?, ?, ?)'
      )
      .run(uuidv4(), 30, TEST_USER_ID, '2025-01-01T10:00:00Z')
    testDb
      .prepare(
        'INSERT INTO exchange_rates_history (id, rate, user_id, created_at) VALUES (?, ?, ?, ?)'
      )
      .run(uuidv4(), 35, TEST_USER_ID, '2025-06-15T10:00:00Z')
    testDb
      .prepare(
        'INSERT INTO exchange_rates_history (id, rate, user_id, created_at) VALUES (?, ?, ?, ?)'
      )
      .run(uuidv4(), 40, TEST_USER_ID, '2025-12-31T10:00:00Z')

    // Filtra solo el rango de junio
    const result = getRateHistory(testDb, {
      filters: { dateFrom: '2025-06-01T00:00:00Z', dateTo: '2025-06-30T23:59:59Z' }
    })

    expect(result.data).toHaveLength(1)
    expect(result.data[0].rate).toBe(35)
    expect(result.meta.totalCount).toBe(1)
  })

  it('el ordenamiento por tasa DESC pone la tasa más alta primero', () => {
    testDb
      .prepare(
        'INSERT INTO exchange_rates_history (id, rate, user_id, created_at) VALUES (?, ?, ?, ?)'
      )
      .run(uuidv4(), 25, TEST_USER_ID, new Date().toISOString())
    testDb
      .prepare(
        'INSERT INTO exchange_rates_history (id, rate, user_id, created_at) VALUES (?, ?, ?, ?)'
      )
      .run(uuidv4(), 50, TEST_USER_ID, new Date().toISOString())
    testDb
      .prepare(
        'INSERT INTO exchange_rates_history (id, rate, user_id, created_at) VALUES (?, ?, ?, ?)'
      )
      .run(uuidv4(), 38, TEST_USER_ID, new Date().toISOString())

    const result = getRateHistory(testDb, { sort: { field: 'rate', direction: 'DESC' } })

    expect(result.data[0].rate).toBe(50)
    expect(result.data[1].rate).toBe(38)
    expect(result.data[2].rate).toBe(25)
  })

  it('el ordenamiento por tasa ASC pone la tasa más baja primero', () => {
    testDb
      .prepare(
        'INSERT INTO exchange_rates_history (id, rate, user_id, created_at) VALUES (?, ?, ?, ?)'
      )
      .run(uuidv4(), 45, TEST_USER_ID, new Date().toISOString())
    testDb
      .prepare(
        'INSERT INTO exchange_rates_history (id, rate, user_id, created_at) VALUES (?, ?, ?, ?)'
      )
      .run(uuidv4(), 20, TEST_USER_ID, new Date().toISOString())

    const result = getRateHistory(testDb, { sort: { field: 'rate', direction: 'ASC' } })

    expect(result.data[0].rate).toBe(20)
    expect(result.data[1].rate).toBe(45)
  })

  it('el filtro de precio excluye tasas fuera del rango priceMin/priceMax', () => {
    testDb
      .prepare(
        'INSERT INTO exchange_rates_history (id, rate, user_id, created_at) VALUES (?, ?, ?, ?)'
      )
      .run(uuidv4(), 20, TEST_USER_ID, new Date().toISOString())
    testDb
      .prepare(
        'INSERT INTO exchange_rates_history (id, rate, user_id, created_at) VALUES (?, ?, ?, ?)'
      )
      .run(uuidv4(), 35, TEST_USER_ID, new Date().toISOString())
    testDb
      .prepare(
        'INSERT INTO exchange_rates_history (id, rate, user_id, created_at) VALUES (?, ?, ?, ?)'
      )
      .run(uuidv4(), 60, TEST_USER_ID, new Date().toISOString())

    const result = getRateHistory(testDb, {
      filters: { priceMin: 30, priceMax: 50 }
    })

    expect(result.data).toHaveLength(1)
    expect(result.data[0].rate).toBe(35)
  })

  it('totalCount refleja los filtros aplicados, no el total global', () => {
    for (let i = 1; i <= 10; i++) {
      testDb
        .prepare(
          'INSERT INTO exchange_rates_history (id, rate, user_id, created_at) VALUES (?, ?, ?, ?)'
        )
        .run(uuidv4(), i * 5, TEST_USER_ID, new Date().toISOString())
    }

    // Filtra tasas entre 20 y 40 → solo 20, 25, 30, 35, 40 = 5 registros
    const result = getRateHistory(testDb, {
      pageSize: 3,
      filters: { priceMin: 20, priceMax: 40 }
    })

    expect(result.meta.totalCount).toBe(5)
    expect(result.meta.totalPages).toBe(2)
    expect(result.data).toHaveLength(3) // primera página de 3
  })
})

// ─── Tests del scraper BCV ────────────────────────────────────────────────────

describe('scrapeBcvRate', () => {
  it('extrae, limpia y retorna la tasa correcta del HTML del BCV', async () => {
    // Simula la respuesta HTML del BCV con el formato real del sitio
    const mockHtml = `
      <div id="dolar">
        <div class="centrado">
          <strong> 36,5521 </strong>
        </div>
      </div>
    `

    const axios = await import('axios')
    axios.default.get = vi.fn().mockResolvedValue({ data: mockHtml })

    const result = await scrapeBcvRate()

    expect(result.success).toBe(true)
    // Verifica que la coma fue reemplazada por punto y el valor está redondeado a 2 decimales
    // 36,5521 → 36.55 (Math.round(36.5521 * 100) / 100 = 36.55)
    expect(result.data).toBe(36.55)
  })

  it('redondea correctamente 47,1488 a 47.15', async () => {
    // Caso específico del negocio: 47,1488 debe guardarse como 47.15
    const mockHtml = `<div id="dolar"><strong> 47,1488 </strong></div>`

    const axios = await import('axios')
    axios.default.get = vi.fn().mockResolvedValue({ data: mockHtml })

    const result = await scrapeBcvRate()

    expect(result.success).toBe(true)
    expect(result.data).toBe(47.15)
    // Verifica que NO retorna 4 decimales
    expect(result.data.toString()).not.toContain('1488')
  })

  it('redondea hacia arriba correctamente (47,145 → 47.15)', async () => {
    const mockHtml = `<div id="dolar"><strong> 47,145 </strong></div>`
    const axios = await import('axios')
    axios.default.get = vi.fn().mockResolvedValue({ data: mockHtml })
    const result = await scrapeBcvRate()
    expect(result.success).toBe(true)
    expect(result.data).toBe(47.15)
  })

  it('redondea hacia abajo correctamente (47,144 → 47.14)', async () => {
    const mockHtml = `<div id="dolar"><strong> 47,144 </strong></div>`
    const axios = await import('axios')
    axios.default.get = vi.fn().mockResolvedValue({ data: mockHtml })
    const result = await scrapeBcvRate()
    expect(result.success).toBe(true)
    expect(result.data).toBe(47.14)
  })

  it('retorna error controlado cuando axios lanza un timeout', async () => {
    const axios = await import('axios')
    // Simula un error de timeout de red
    axios.default.get = vi.fn().mockRejectedValue(new Error('timeout of 10000ms exceeded'))

    const result = await scrapeBcvRate()

    expect(result.success).toBe(false)
    expect(result.error).toBe(
      'No se pudo conectar con el BCV. Por favor, ingrese la tasa manualmente.'
    )
  })

  it('retorna error controlado cuando el HTML no contiene el elemento esperado', async () => {
    // Simula un cambio en la estructura del HTML del BCV
    const axios = await import('axios')
    axios.default.get = vi.fn().mockResolvedValue({ data: '<html><body>Sin datos</body></html>' })

    const result = await scrapeBcvRate()

    expect(result.success).toBe(false)
    expect(result.error).toBe(
      'No se pudo conectar con el BCV. Por favor, ingrese la tasa manualmente.'
    )
  })

  it('retorna error si el valor extraído no es un número válido', async () => {
    // Simula HTML con texto no numérico en el elemento esperado
    const axios = await import('axios')
    axios.default.get = vi.fn().mockResolvedValue({
      data: '<div id="dolar"><strong>N/A</strong></div>'
    })

    const result = await scrapeBcvRate()

    expect(result.success).toBe(false)
  })
})
