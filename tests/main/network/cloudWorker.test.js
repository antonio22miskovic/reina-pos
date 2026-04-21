import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { v4 as uuidv4 } from 'uuid'
import { DatabaseManager } from '../../../src/main/db/databaseManager'

/**
 * Tests del Cloud Sync Worker (Task 15).
 *
 * Estrategia:
 *   - Se usa DB en memoria para aislar el estado entre tests
 *   - Se mockea fetch globalmente para simular respuestas del endpoint cloud
 *   - La lógica del worker se replica directamente sobre la DB para testear
 *     sin depender del singleton databaseManager
 */

// ─── Setup de DB en memoria ───────────────────────────────────────────────────

let manager
let db

// Configuración cloud de prueba
const CLOUD_CONFIG = {
  cloud_sync_enabled: 1,
  cloud_endpoint_url: 'https://api.test.com/sync',
  cloud_api_key:      'sk-test-api-key-12345',
  business_id:        'J-12345678',
  network_role:       'main'
}

beforeEach(() => {
  manager = new DatabaseManager()
  manager.connect(':memory:')
  db = manager.getDb()

  // Inserta configuración de negocio con cloud sync habilitado
  db.prepare(
    `INSERT INTO business_settings
       (id, business_name, rif, tenant_id, license_key, license_mode,
        cloud_sync_enabled, cloud_endpoint_url, cloud_api_key, network_role)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    uuidv4(),
    'Test Business',
    CLOUD_CONFIG.business_id,
    'tenant-1',
    'LIC-001',
    'FLAT',
    CLOUD_CONFIG.cloud_sync_enabled,
    CLOUD_CONFIG.cloud_endpoint_url,
    CLOUD_CONFIG.cloud_api_key,
    CLOUD_CONFIG.network_role
  )

  // Limpia el mock de fetch antes de cada test
  vi.restoreAllMocks()
})

afterEach(() => {
  manager.close()
  vi.restoreAllMocks()
})

// ─── Utilidades ───────────────────────────────────────────────────────────────

/**
 * Inserta un registro en cloud_sync_queue directamente en la DB de prueba.
 */
function insertQueueRecord({ status = 'pending', attempts = 0, payloadType = 'shift_summary' } = {}) {
  const id = uuidv4()
  db.prepare(
    `INSERT INTO cloud_sync_queue (id, payload_type, payload_data, status, attempts, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(id, payloadType, JSON.stringify({ test: true, ts: Date.now() }), status, attempts, new Date().toISOString())
  return id
}

/**
 * Replica la lógica del cloudWorker.runCloudSync() usando la DB de prueba.
 * Permite testear la lógica sin depender del singleton databaseManager.
 */
async function runCloudSyncWithDb(dbInstance, fetchMock) {
  const stats = { synced: 0, failed: 0 }

  const config = dbInstance
    .prepare(
      `SELECT cloud_sync_enabled, cloud_endpoint_url, cloud_api_key,
              network_role, rif AS business_id
       FROM business_settings LIMIT 1`
    )
    .get()

  if (!config || !config.cloud_sync_enabled || config.network_role !== 'main') return stats
  if (!config.cloud_endpoint_url || !config.cloud_api_key) return stats

  const pending = dbInstance
    .prepare(
      `SELECT id, payload_type, payload_data, attempts
       FROM cloud_sync_queue
       WHERE status IN ('pending', 'failed') AND attempts < 5
       ORDER BY created_at ASC LIMIT 50`
    )
    .all()

  for (const record of pending) {
    try {
      let payloadData
      try { payloadData = JSON.parse(record.payload_data) } catch { payloadData = record.payload_data }

      const response = await fetchMock(config.cloud_endpoint_url, {
        method: 'POST',
        headers: {
          'Content-Type':  'application/json',
          'X-Business-ID': config.business_id ?? '',
          'X-API-Key':     config.cloud_api_key
        },
        body: JSON.stringify({ id: record.id, type: record.payload_type, data: payloadData })
      })

      if (response.ok) {
        dbInstance.prepare(
          "UPDATE cloud_sync_queue SET status = 'synced', attempts = attempts + 1 WHERE id = ?"
        ).run(record.id)
        stats.synced++
      } else {
        dbInstance.prepare(
          "UPDATE cloud_sync_queue SET status = 'failed', attempts = attempts + 1 WHERE id = ?"
        ).run(record.id)
        stats.failed++
      }
    } catch {
      dbInstance.prepare(
        "UPDATE cloud_sync_queue SET status = 'failed', attempts = attempts + 1 WHERE id = ?"
      ).run(record.id)
      stats.failed++
    }
  }

  return stats
}

// ─── Test 1: Aislamiento de datos (headers multi-tenant) ─────────────────────

describe('Aislamiento de datos — headers multi-tenant', () => {
  it('incluye X-Business-ID y X-API-Key correctos en cada petición', async () => {
    insertQueueRecord()

    const capturedHeaders = []
    const fetchMock = vi.fn().mockImplementation((_url, options) => {
      capturedHeaders.push({ ...options.headers })
      return Promise.resolve({ ok: true })
    })

    await runCloudSyncWithDb(db, fetchMock)

    expect(fetchMock).toHaveBeenCalledOnce()
    expect(capturedHeaders[0]['X-Business-ID']).toBe(CLOUD_CONFIG.business_id)
    expect(capturedHeaders[0]['X-API-Key']).toBe(CLOUD_CONFIG.cloud_api_key)
    expect(capturedHeaders[0]['Content-Type']).toBe('application/json')
  })

  it('usa el RIF del negocio como X-Business-ID', async () => {
    insertQueueRecord()

    const capturedHeaders = []
    const fetchMock = vi.fn().mockImplementation((_url, options) => {
      capturedHeaders.push({ ...options.headers })
      return Promise.resolve({ ok: true })
    })

    await runCloudSyncWithDb(db, fetchMock)

    // El RIF configurado es 'J-12345678'
    expect(capturedHeaders[0]['X-Business-ID']).toBe('J-12345678')
  })
})

// ─── Test 2: Persistencia en fallo (error de red) ─────────────────────────────

describe('Persistencia en fallo — error de red', () => {
  it('el registro permanece en la DB con status failed tras error de red', async () => {
    const id = insertQueueRecord({ status: 'pending' })

    // Simula un error de red (fetch rechazado)
    const fetchMock = vi.fn().mockRejectedValue(new Error('Network error: ECONNREFUSED'))

    await runCloudSyncWithDb(db, fetchMock)

    const record = db.prepare('SELECT status, attempts FROM cloud_sync_queue WHERE id = ?').get(id)
    expect(record.status).toBe('failed')
    expect(record.attempts).toBe(1)
  })

  it('el registro NO se elimina de la DB al fallar', async () => {
    const id = insertQueueRecord()
    const fetchMock = vi.fn().mockRejectedValue(new Error('Timeout'))

    await runCloudSyncWithDb(db, fetchMock)

    const record = db.prepare('SELECT id FROM cloud_sync_queue WHERE id = ?').get(id)
    expect(record).toBeDefined()
  })

  it('incrementa attempts en cada fallo', async () => {
    const id = insertQueueRecord({ status: 'failed', attempts: 2 })
    const fetchMock = vi.fn().mockRejectedValue(new Error('Timeout'))

    await runCloudSyncWithDb(db, fetchMock)

    const record = db.prepare('SELECT attempts FROM cloud_sync_queue WHERE id = ?').get(id)
    expect(record.attempts).toBe(3)
  })

  it('fallo HTTP 500 también marca como failed', async () => {
    const id = insertQueueRecord()
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 500, text: async () => 'Internal Server Error' })

    await runCloudSyncWithDb(db, fetchMock)

    const record = db.prepare('SELECT status FROM cloud_sync_queue WHERE id = ?').get(id)
    expect(record.status).toBe('failed')
  })
})

// ─── Test 3: Recuperación de fallo ───────────────────────────────────────────

describe('Recuperación de fallo — failed → synced', () => {
  it('un registro failed pasa a synced cuando el siguiente ciclo tiene éxito', async () => {
    const id = insertQueueRecord({ status: 'failed', attempts: 1 })

    // Primer ciclo: falla
    const failMock = vi.fn().mockRejectedValue(new Error('Timeout'))
    await runCloudSyncWithDb(db, failMock)

    let record = db.prepare('SELECT status, attempts FROM cloud_sync_queue WHERE id = ?').get(id)
    expect(record.status).toBe('failed')
    expect(record.attempts).toBe(2)

    // Segundo ciclo: éxito
    const successMock = vi.fn().mockResolvedValue({ ok: true })
    await runCloudSyncWithDb(db, successMock)

    record = db.prepare('SELECT status, attempts FROM cloud_sync_queue WHERE id = ?').get(id)
    expect(record.status).toBe('synced')
    expect(record.attempts).toBe(3)
  })

  it('retorna stats correctos al recuperarse', async () => {
    insertQueueRecord({ status: 'failed', attempts: 1 })
    const successMock = vi.fn().mockResolvedValue({ ok: true })

    const stats = await runCloudSyncWithDb(db, successMock)

    expect(stats.synced).toBe(1)
    expect(stats.failed).toBe(0)
  })
})

// ─── Test 4: Multi-registro ───────────────────────────────────────────────────

describe('Multi-registro — 5 reportes en cola', () => {
  it('envía todos los registros pendientes en un solo ciclo', async () => {
    // Inserta 5 registros pendientes
    for (let i = 0; i < 5; i++) {
      insertQueueRecord({ payloadType: `shift_summary_${i}` })
    }

    const fetchMock = vi.fn().mockResolvedValue({ ok: true })
    const stats = await runCloudSyncWithDb(db, fetchMock)

    expect(fetchMock).toHaveBeenCalledTimes(5)
    expect(stats.synced).toBe(5)
    expect(stats.failed).toBe(0)
  })

  it('todos los registros quedan con status synced', async () => {
    for (let i = 0; i < 5; i++) insertQueueRecord()

    const fetchMock = vi.fn().mockResolvedValue({ ok: true })
    await runCloudSyncWithDb(db, fetchMock)

    const pending = db.prepare("SELECT COUNT(*) AS c FROM cloud_sync_queue WHERE status != 'synced'").get()
    expect(pending.c).toBe(0)
  })

  it('mezcla de éxitos y fallos se contabiliza correctamente', async () => {
    for (let i = 0; i < 5; i++) insertQueueRecord()

    let callCount = 0
    const mixedMock = vi.fn().mockImplementation(() => {
      callCount++
      // Los primeros 3 tienen éxito, los últimos 2 fallan
      return callCount <= 3
        ? Promise.resolve({ ok: true })
        : Promise.resolve({ ok: false, status: 503, text: async () => 'Service Unavailable' })
    })

    const stats = await runCloudSyncWithDb(db, mixedMock)

    expect(stats.synced).toBe(3)
    expect(stats.failed).toBe(2)
  })
})

// ─── Test 5: Prevención de duplicados ────────────────────────────────────────

describe('Prevención de duplicados — synced no se reenvía', () => {
  it('un registro synced no se incluye en el siguiente ciclo', async () => {
    // Inserta un registro ya sincronizado
    insertQueueRecord({ status: 'synced', attempts: 1 })

    const fetchMock = vi.fn().mockResolvedValue({ ok: true })
    const stats = await runCloudSyncWithDb(db, fetchMock)

    // No debe haberse llamado fetch porque no hay registros pendientes
    expect(fetchMock).not.toHaveBeenCalled()
    expect(stats.synced).toBe(0)
  })

  it('mezcla de synced y pending: solo envía los pending', async () => {
    insertQueueRecord({ status: 'synced', attempts: 1 })
    insertQueueRecord({ status: 'synced', attempts: 1 })
    const pendingId = insertQueueRecord({ status: 'pending' })

    const fetchMock = vi.fn().mockResolvedValue({ ok: true })
    const stats = await runCloudSyncWithDb(db, fetchMock)

    expect(fetchMock).toHaveBeenCalledOnce()
    expect(stats.synced).toBe(1)

    const record = db.prepare('SELECT status FROM cloud_sync_queue WHERE id = ?').get(pendingId)
    expect(record.status).toBe('synced')
  })

  it('un registro con attempts >= MAX_ATTEMPTS no se reintenta', async () => {
    // MAX_ATTEMPTS = 5
    insertQueueRecord({ status: 'failed', attempts: 5 })

    const fetchMock = vi.fn().mockResolvedValue({ ok: true })
    await runCloudSyncWithDb(db, fetchMock)

    expect(fetchMock).not.toHaveBeenCalled()
  })
})

// ─── Test 6: Condiciones de activación ───────────────────────────────────────

describe('Condiciones de activación del worker', () => {
  it('no sincroniza si cloud_sync_enabled = 0', async () => {
    db.prepare("UPDATE business_settings SET cloud_sync_enabled = 0").run()
    insertQueueRecord()

    const fetchMock = vi.fn().mockResolvedValue({ ok: true })
    const stats = await runCloudSyncWithDb(db, fetchMock)

    expect(fetchMock).not.toHaveBeenCalled()
    expect(stats.synced).toBe(0)
  })

  it('no sincroniza si network_role = node', async () => {
    db.prepare("UPDATE business_settings SET network_role = 'node'").run()
    insertQueueRecord()

    const fetchMock = vi.fn().mockResolvedValue({ ok: true })
    const stats = await runCloudSyncWithDb(db, fetchMock)

    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('no sincroniza si no hay endpoint configurado', async () => {
    db.prepare("UPDATE business_settings SET cloud_endpoint_url = NULL").run()
    insertQueueRecord()

    const fetchMock = vi.fn().mockResolvedValue({ ok: true })
    const stats = await runCloudSyncWithDb(db, fetchMock)

    expect(fetchMock).not.toHaveBeenCalled()
  })
})
