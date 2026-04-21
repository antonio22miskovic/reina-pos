import { databaseManager } from '../db/databaseManager'
import { getRecordsSince, getSyncTableNames } from './syncLogic'

/**
 * Intervalo de sincronización del nodo en milisegundos.
 */
const SYNC_INTERVAL_MS = 10000

/**
 * Estado del worker de sincronización.
 */
let syncTimer       = null
let lastSyncTime    = null   // ISO timestamp de la última sincronización exitosa
let mainBaseUrl     = null   // URL base del servidor del main (ej. http://192.168.1.1:4545)
let nodeId          = null   // ID único de este nodo
let isOnline        = false  // Estado de conexión con el main
let onStatusChange  = null   // Callback cuando cambia el estado de conexión

/**
 * Inicia el worker de sincronización del nodo.
 * Ejecuta pull + push cada SYNC_INTERVAL_MS.
 *
 * @param {string} mainIp   - IP del servidor main descubierta por UDP
 * @param {number} mainPort - Puerto del servidor Express del main
 * @param {string} nId      - ID único de este nodo
 * @param {Function} onStatus - Callback({ online: boolean }) cuando cambia el estado
 */
export function startSyncWorker(mainIp, mainPort, nId, onStatus) {
  if (syncTimer) {
    console.log('[syncWorker] El worker ya está corriendo.')
    return
  }

  mainBaseUrl    = `http://${mainIp}:${mainPort}`
  nodeId         = nId
  onStatusChange = onStatus

  console.log(`[syncWorker] Iniciando sincronización con ${mainBaseUrl}`)

  // Ejecuta inmediatamente y luego cada SYNC_INTERVAL_MS
  runSync()
  syncTimer = setInterval(runSync, SYNC_INTERVAL_MS)
}

/**
 * Detiene el worker de sincronización.
 */
export function stopSyncWorker() {
  if (syncTimer) {
    clearInterval(syncTimer)
    syncTimer = null
  }
  isOnline = false
  console.log('[syncWorker] Worker de sincronización detenido.')
}

/**
 * Retorna el estado actual de conexión con el main.
 * @returns {{ online: boolean, lastSync: string|null, mainUrl: string|null }}
 */
export function getSyncStatus() {
  return {
    online: isOnline,
    lastSync: lastSyncTime,
    mainUrl: mainBaseUrl
  }
}

/**
 * Ejecuta un ciclo completo de sincronización: pull → push.
 * Si falla, marca el nodo como offline pero no interrumpe la operación local.
 */
async function runSync() {
  if (!mainBaseUrl || !nodeId) return

  try {
    // ── PULL: descarga cambios del main ──────────────────────────────────────
    const pullUrl = `${mainBaseUrl}/api/sync/pull${lastSyncTime ? `?since=${encodeURIComponent(lastSyncTime)}` : ''}`

    const pullRes = await fetch(pullUrl, {
      headers: { 'X-Node-Id': nodeId },
      signal: AbortSignal.timeout(8000)
    })

    if (!pullRes.ok) throw new Error(`Pull falló con status ${pullRes.status}`)

    const pullData = await pullRes.json()

    if (pullData.success && pullData.data) {
      const db = databaseManager.getDb()
      const { applyLWW } = await import('./syncLogic.js')

      // Aplica los cambios del main en la DB local del nodo
      for (const [table, records] of Object.entries(pullData.data)) {
        if (Array.isArray(records) && records.length > 0) {
          try {
            applyLWW(db, table, records)
          } catch (err) {
            console.error(`[syncWorker] Error aplicando pull en ${table}:`, err.message)
          }
        }
      }
    }

    // ── PUSH: envía cambios locales al main ───────────────────────────────────
    const db = databaseManager.getDb()
    const tables = getSyncTableNames()
    const pushPayload = {}

    for (const table of tables) {
      try {
        // Envía solo los registros modificados desde la última sincronización
        pushPayload[table] = getRecordsSince(db, table, lastSyncTime)
      } catch (err) {
        console.error(`[syncWorker] Error leyendo ${table} para push:`, err.message)
        pushPayload[table] = []
      }
    }

    const pushRes = await fetch(`${mainBaseUrl}/api/sync/push`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Node-Id': nodeId
      },
      body: JSON.stringify({ tables: pushPayload }),
      signal: AbortSignal.timeout(8000)
    })

    if (!pushRes.ok) throw new Error(`Push falló con status ${pushRes.status}`)

    // Sincronización exitosa: actualiza el timestamp y marca como online
    lastSyncTime = new Date().toISOString()
    setOnlineStatus(true)
  } catch (err) {
    // Error de red: el nodo sigue operando offline
    console.warn('[syncWorker] Error de sincronización (modo offline):', err.message)
    setOnlineStatus(false)
  }
}

/**
 * Actualiza el estado de conexión y notifica al renderer si cambió.
 * @param {boolean} online
 */
function setOnlineStatus(online) {
  if (isOnline !== online) {
    isOnline = online
    if (typeof onStatusChange === 'function') {
      onStatusChange({ online, lastSync: lastSyncTime, mainUrl: mainBaseUrl })
    }
  }
}
