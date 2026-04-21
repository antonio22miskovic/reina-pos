import { v4 as uuidv4 } from 'uuid'
import { databaseManager } from '../db/databaseManager'

/**
 * Intervalo de sincronización cloud en milisegundos (15 minutos).
 */
const CLOUD_SYNC_INTERVAL_MS = 15 * 60 * 1000

/**
 * Número máximo de reintentos antes de marcar un registro como abandonado.
 * El registro permanece en la DB con status 'failed' para auditoría.
 */
const MAX_ATTEMPTS = 5

/**
 * Timeout máximo para cada petición HTTP al endpoint cloud.
 */
const REQUEST_TIMEOUT_MS = 30000

/**
 * Estado del worker de sincronización cloud.
 */
let cloudTimer = null

/**
 * Inicia el worker de sincronización cloud.
 * Solo se activa si network_role = 'main' y cloud_sync_enabled = 1.
 * Ejecuta un ciclo cada CLOUD_SYNC_INTERVAL_MS.
 */
export function startCloudWorker() {
  if (cloudTimer) {
    console.log('[cloudWorker] El worker ya está corriendo.')
    return
  }

  // Ejecuta inmediatamente y luego cada intervalo
  runCloudSync()
  cloudTimer = setInterval(runCloudSync, CLOUD_SYNC_INTERVAL_MS)
  console.log(`[cloudWorker] Worker iniciado. Intervalo: ${CLOUD_SYNC_INTERVAL_MS / 60000} min`)
}

/**
 * Detiene el worker de sincronización cloud.
 */
export function stopCloudWorker() {
  if (cloudTimer) {
    clearInterval(cloudTimer)
    cloudTimer = null
    console.log('[cloudWorker] Worker detenido.')
  }
}

/**
 * Fuerza una sincronización inmediata sin esperar el intervalo.
 * Expuesto via IPC para el botón "Forzar Sincronización" en la UI.
 * @returns {Promise<{ synced: number, failed: number }>}
 */
export async function forceCloudSync() {
  return runCloudSync()
}

/**
 * Encola un nuevo registro en cloud_sync_queue.
 * Debe llamarse después de operaciones locales importantes (cierre de turno, etc.).
 *
 * @param {string} payloadType - Tipo de payload (ej. 'shift_summary', 'sale', 'product')
 * @param {object} payloadData - Datos a sincronizar (se serializa a JSON)
 */
export function enqueueCloudSync(payloadType, payloadData) {
  try {
    const db = databaseManager.getDb()
    db.prepare(
      `INSERT INTO cloud_sync_queue (id, payload_type, payload_data, status, attempts, created_at)
       VALUES (?, ?, ?, 'pending', 0, ?)`
    ).run(uuidv4(), payloadType, JSON.stringify(payloadData), new Date().toISOString())
  } catch (error) {
    console.error('[cloudWorker] Error al encolar registro:', error.message)
  }
}

/**
 * Ejecuta un ciclo completo de sincronización cloud.
 * Lee registros 'pending' o 'failed' (con attempts < MAX_ATTEMPTS),
 * los envía al endpoint cloud y actualiza su status.
 *
 * @returns {Promise<{ synced: number, failed: number }>}
 */
async function runCloudSync() {
  const stats = { synced: 0, failed: 0 }

  try {
    const db = databaseManager.getDb()

    // Verifica que el cloud sync esté habilitado y que sea el nodo principal
    const config = db
      .prepare(
        `SELECT cloud_sync_enabled, cloud_endpoint_url, cloud_api_key,
                network_role, rif AS business_id
         FROM business_settings LIMIT 1`
      )
      .get()

    if (!config) return stats
    if (config.network_role !== 'main') return stats
    if (!config.cloud_sync_enabled) return stats
    if (!config.cloud_endpoint_url || !config.cloud_api_key) {
      console.warn('[cloudWorker] Endpoint o API key no configurados. Omitiendo sync.')
      return stats
    }

    // Lee registros pendientes o fallidos con intentos restantes
    const pending = db
      .prepare(
        `SELECT id, payload_type, payload_data, attempts
         FROM cloud_sync_queue
         WHERE status IN ('pending', 'failed')
           AND attempts < ?
         ORDER BY created_at ASC
         LIMIT 50`
      )
      .all(MAX_ATTEMPTS)

    if (pending.length === 0) return stats

    console.log(`[cloudWorker] Sincronizando ${pending.length} registros...`)

    for (const record of pending) {
      try {
        let payloadData
        try {
          payloadData = JSON.parse(record.payload_data)
        } catch {
          payloadData = record.payload_data
        }

        // Envía el registro al endpoint cloud con los headers de seguridad multi-tenant
        const response = await fetch(config.cloud_endpoint_url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            // Headers obligatorios de aislamiento multi-tenant
            'X-Business-ID': config.business_id ?? '',
            'X-API-Key':     config.cloud_api_key
          },
          body: JSON.stringify({
            id:          record.id,
            type:        record.payload_type,
            data:        payloadData,
            sentAt:      new Date().toISOString()
          }),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
        })

        if (response.ok) {
          // Éxito: marca como sincronizado
          db.prepare(
            "UPDATE cloud_sync_queue SET status = 'synced', attempts = attempts + 1 WHERE id = ?"
          ).run(record.id)
          stats.synced++
        } else {
          // Error HTTP (4xx/5xx): incrementa intentos y marca como fallido
          const errText = await response.text().catch(() => `HTTP ${response.status}`)
          console.error(`[cloudWorker] Error HTTP ${response.status} para ${record.id}: ${errText}`)
          db.prepare(
            "UPDATE cloud_sync_queue SET status = 'failed', attempts = attempts + 1 WHERE id = ?"
          ).run(record.id)
          stats.failed++
        }
      } catch (fetchError) {
        // Error de red (timeout, sin conexión): incrementa intentos y marca como fallido
        // El registro permanece en la DB para reintentarlo en el siguiente ciclo
        console.warn(`[cloudWorker] Error de red para ${record.id}: ${fetchError.message}`)
        db.prepare(
          "UPDATE cloud_sync_queue SET status = 'failed', attempts = attempts + 1 WHERE id = ?"
        ).run(record.id)
        stats.failed++
      }
    }

    console.log(`[cloudWorker] Ciclo completado. Sincronizados: ${stats.synced}, Fallidos: ${stats.failed}`)
  } catch (error) {
    console.error('[cloudWorker] Error en el ciclo de sync:', error.message)
  }

  return stats
}

/**
 * Retorna el conteo de registros pendientes en la cola.
 * Usado por la UI para mostrar el indicador de pendientes.
 * @returns {{ pending: number, failed: number, synced: number }}
 */
export function getQueueStats() {
  try {
    const db = databaseManager.getDb()
    const rows = db
      .prepare(
        `SELECT status, COUNT(*) AS count
         FROM cloud_sync_queue
         GROUP BY status`
      )
      .all()

    const stats = { pending: 0, failed: 0, synced: 0 }
    for (const row of rows) {
      if (row.status in stats) stats[row.status] = row.count
    }
    return stats
  } catch {
    return { pending: 0, failed: 0, synced: 0 }
  }
}
