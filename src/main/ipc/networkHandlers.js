import { ipcMain } from 'electron'
import { databaseManager } from '../db/databaseManager'
import { startSyncServer, stopSyncServer, isSyncServerRunning } from '../network/syncServer'
import { startMainDiscovery, startNodeDiscovery, stopDiscovery, getDiscoveredMainIp } from '../network/discoveryService'
import { startSyncWorker, stopSyncWorker, getSyncStatus } from '../network/syncWorker'
import { startCloudWorker, stopCloudWorker, forceCloudSync, getQueueStats } from '../network/cloudWorker'

/**
 * Referencia a la ventana principal para emitir eventos de red al renderer.
 */
let mainWindowRef = null

/**
 * Registra todos los handlers IPC para la gestión de red P2P.
 * Debe llamarse una sola vez desde el proceso principal.
 *
 * @param {import('electron').BrowserWindow} mainWindow
 */
export function registerNetworkHandlers(mainWindow) {
  mainWindowRef = mainWindow

  // -------------------------------------------------------------------------
  // network:get-config
  // Retorna la configuración de red actual (rol, puerto, node_id).
  // -------------------------------------------------------------------------
  ipcMain.handle('network:get-config', () => {
    try {
      const db = databaseManager.getDb()
      const config = db
        .prepare(
          `SELECT network_role, sync_port, node_id
           FROM business_settings LIMIT 1`
        )
        .get()

      return {
        success: true,
        data: config ?? { network_role: 'main', sync_port: 4545, node_id: null }
      }
    } catch (error) {
      console.error('[network:get-config] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // network:set-config
  // Actualiza el rol de red y el puerto de sincronización.
  // Reinicia los servicios de red con la nueva configuración.
  // -------------------------------------------------------------------------
  ipcMain.handle('network:set-config', async (_event, payload) => {
    const { role, port } = payload ?? {}

    if (!['main', 'node'].includes(role)) {
      return { success: false, error: 'El rol debe ser "main" o "node".' }
    }
    if (typeof port !== 'number' || port < 1024 || port > 65535) {
      return { success: false, error: 'El puerto debe estar entre 1024 y 65535.' }
    }

    try {
      const db = databaseManager.getDb()
      db.prepare(
        `UPDATE business_settings
         SET network_role = ?, sync_port = ?
         WHERE id = (SELECT id FROM business_settings LIMIT 1)`
      ).run(role, port)

      // Reinicia los servicios con la nueva configuración
      await restartNetworkServices(db, mainWindow)

      return { success: true }
    } catch (error) {
      console.error('[network:set-config] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // network:get-status
  // Retorna el estado actual de la red (servidor activo, conexión, última sync).
  // -------------------------------------------------------------------------
  ipcMain.handle('network:get-status', () => {
    try {
      const db = databaseManager.getDb()
      const config = db
        .prepare('SELECT network_role, sync_port FROM business_settings LIMIT 1')
        .get()

      const role = config?.network_role ?? 'main'

      if (role === 'main') {
        return {
          success: true,
          data: {
            role: 'main',
            serverRunning: isSyncServerRunning(),
            port: config?.sync_port ?? 4545
          }
        }
      } else {
        const syncStatus = getSyncStatus()
        return {
          success: true,
          data: {
            role: 'node',
            ...syncStatus
          }
        }
      }
    } catch (error) {
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // cloud:get-config
  // Retorna la configuración de sincronización cloud.
  // -------------------------------------------------------------------------
  ipcMain.handle('cloud:get-config', () => {
    try {
      const db = databaseManager.getDb()
      const config = db
        .prepare(
          `SELECT cloud_sync_enabled, cloud_endpoint_url, cloud_api_key, rif AS business_id
           FROM business_settings LIMIT 1`
        )
        .get()
      return { success: true, data: config ?? {} }
    } catch (error) {
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // cloud:set-config
  // Actualiza la configuración de sincronización cloud y reinicia el worker.
  // -------------------------------------------------------------------------
  ipcMain.handle('cloud:set-config', (_event, payload) => {
    try {
      const db = databaseManager.getDb()
      db.prepare(
        `UPDATE business_settings
         SET cloud_sync_enabled   = ?,
             cloud_endpoint_url   = ?,
             cloud_api_key        = ?
         WHERE id = (SELECT id FROM business_settings LIMIT 1)`
      ).run(
        payload.enabled ? 1 : 0,
        payload.endpointUrl?.trim() ?? null,
        payload.apiKey?.trim() ?? null
      )

      // Reinicia el worker según el nuevo estado
      stopCloudWorker()
      if (payload.enabled) startCloudWorker()

      return { success: true }
    } catch (error) {
      console.error('[cloud:set-config] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // cloud:get-queue-stats
  // Retorna el conteo de registros en la cola por estado.
  // -------------------------------------------------------------------------
  ipcMain.handle('cloud:get-queue-stats', () => {
    return { success: true, data: getQueueStats() }
  })

  // -------------------------------------------------------------------------
  // cloud:force-sync
  // Fuerza una sincronización inmediata sin esperar el intervalo.
  // -------------------------------------------------------------------------
  ipcMain.handle('cloud:force-sync', async () => {
    try {
      const stats = await forceCloudSync()
      return { success: true, data: stats }
    } catch (error) {
      return { success: false, error: error.message }
    }
  })
}

/**
 * Inicia los servicios de red según el rol configurado en la DB.
 * Debe llamarse al arrancar la aplicación y al cambiar la configuración.
 *
 * @param {import('better-sqlite3').Database} db
 * @param {import('electron').BrowserWindow} mainWindow
 */
export async function initNetworkServices(db, mainWindow) {
  mainWindowRef = mainWindow

  try {
    const config = db
      .prepare('SELECT network_role, sync_port, node_id FROM business_settings LIMIT 1')
      .get()

    if (!config) return // Sin configuración inicial, no hace nada

    const role     = config.network_role ?? 'main'
    const syncPort = config.sync_port    ?? 4545
    const nodeId   = config.node_id      ?? 'node-1'

    if (role === 'main') {
      // Inicia el servidor Express de sincronización
      await startSyncServer(syncPort)
      // Inicia el broadcast UDP para que los nodos puedan descubrirlo
      startMainDiscovery(syncPort)
      console.log(`[network] Modo MAIN activo en puerto ${syncPort}`)

      // Inicia el cloud worker si está habilitado (Task 15)
      if (config.cloud_sync_enabled) {
        startCloudWorker()
        console.log('[network] Cloud sync worker iniciado.')
      }
    } else {
      // Inicia el listener UDP para descubrir al main
      startNodeDiscovery(({ ip, port }) => {
        // Cuando se descubre el main, inicia el worker de sincronización
        startSyncWorker(ip, port, nodeId, (status) => {
          // Notifica al renderer cuando cambia el estado de conexión
          if (mainWindowRef && !mainWindowRef.isDestroyed()) {
            mainWindowRef.webContents.send('network:status-change', status)
          }
        })
      })
      console.log('[network] Modo NODE activo, buscando main...')
    }
  } catch (error) {
    console.error('[network] Error al iniciar servicios de red:', error.message)
  }
}

/**
 * Detiene todos los servicios de red activos.
 * Debe llamarse en el evento 'before-quit' de Electron.
 */
export async function stopNetworkServices() {
  stopSyncWorker()
  stopDiscovery()
  stopCloudWorker()
  await stopSyncServer()
  console.log('[network] Servicios de red detenidos.')
}

/**
 * Reinicia los servicios de red con la configuración actual de la DB.
 * @param {import('better-sqlite3').Database} db
 * @param {import('electron').BrowserWindow} mainWindow
 */
async function restartNetworkServices(db, mainWindow) {
  await stopNetworkServices()
  await initNetworkServices(db, mainWindow)
}
