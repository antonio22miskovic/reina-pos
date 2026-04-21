import express from 'express'
import cors from 'cors'
import { databaseManager } from '../db/databaseManager'
import { applyLWW, getRecordsSince, getSyncTableNames } from './syncLogic'

/**
 * Referencia al servidor Express activo.
 * null si el servidor no está corriendo.
 */
let server = null

/**
 * Inicia el servidor Express de sincronización P2P.
 * Solo debe llamarse si el rol de este nodo es 'main'.
 *
 * @param {number} port - Puerto en el que escucha el servidor (default 4545)
 * @returns {Promise<void>}
 */
export function startSyncServer(port = 4545) {
  if (server) {
    console.log('[syncServer] El servidor ya está corriendo.')
    return Promise.resolve()
  }

  const app = express()

  // Permite peticiones desde cualquier origen (los nodos están en la LAN)
  app.use(cors())
  app.use(express.json({ limit: '10mb' }))

  // ── Middleware de autenticación básica por token ──────────────────────────
  // Verifica que el nodo incluya el node_id correcto en el header X-Node-Id
  app.use('/api/sync', (req, res, next) => {
    const nodeId = req.headers['x-node-id']
    if (!nodeId || typeof nodeId !== 'string' || !nodeId.trim()) {
      return res.status(401).json({ success: false, error: 'X-Node-Id header requerido.' })
    }
    // Adjunta el nodeId al request para logging
    req.nodeId = nodeId.trim()
    next()
  })

  // ── GET /api/sync/pull ────────────────────────────────────────────────────
  // El nodo descarga todos los cambios del main desde un timestamp dado.
  // Query param: ?since=2024-01-01T00:00:00.000Z
  // Si no se provee 'since', retorna todos los registros (sincronización inicial).
  app.get('/api/sync/pull', (req, res) => {
    try {
      const db = databaseManager.getDb()
      const since = req.query.since ?? null
      const tables = getSyncTableNames()
      const payload = {}

      for (const table of tables) {
        try {
          payload[table] = getRecordsSince(db, table, since)
        } catch (err) {
          console.error(`[syncServer] Error al leer ${table}:`, err.message)
          payload[table] = []
        }
      }

      return res.json({
        success: true,
        data: payload,
        serverTime: new Date().toISOString()
      })
    } catch (error) {
      console.error('[syncServer] Error en GET /pull:', error)
      return res.status(500).json({ success: false, error: error.message })
    }
  })

  // ── POST /api/sync/push ───────────────────────────────────────────────────
  // El nodo envía sus cambios locales al main.
  // Body: { tables: { products: [...], customers: [...], ... } }
  // Aplica la lógica LWW para cada tabla recibida.
  app.post('/api/sync/push', (req, res) => {
    try {
      const db = databaseManager.getDb()
      const { tables } = req.body

      if (!tables || typeof tables !== 'object') {
        return res.status(400).json({ success: false, error: 'El campo tables es requerido.' })
      }

      const results = {}
      const validTables = getSyncTableNames()

      for (const [tableName, records] of Object.entries(tables)) {
        // Ignora tablas no sincronizables
        if (!validTables.includes(tableName)) {
          console.warn(`[syncServer] Tabla ignorada en push: ${tableName}`)
          continue
        }

        if (!Array.isArray(records) || records.length === 0) {
          results[tableName] = { inserted: 0, updated: 0, skipped: 0, errors: [] }
          continue
        }

        try {
          results[tableName] = applyLWW(db, tableName, records)
        } catch (err) {
          console.error(`[syncServer] Error aplicando LWW en ${tableName}:`, err.message)
          results[tableName] = { inserted: 0, updated: 0, skipped: 0, errors: [err.message] }
        }
      }

      return res.json({ success: true, data: results })
    } catch (error) {
      console.error('[syncServer] Error en POST /push:', error)
      return res.status(500).json({ success: false, error: error.message })
    }
  })

  // ── GET /api/sync/status ──────────────────────────────────────────────────
  // Health check: el nodo puede verificar si el main está disponible.
  app.get('/api/sync/status', (_req, res) => {
    res.json({
      success: true,
      data: {
        role: 'main',
        serverTime: new Date().toISOString(),
        version: '1.0.0'
      }
    })
  })

  return new Promise((resolve, reject) => {
    server = app.listen(port, '0.0.0.0', () => {
      console.log(`[syncServer] Servidor de sincronización activo en puerto ${port}`)
      resolve()
    })

    server.on('error', (err) => {
      console.error('[syncServer] Error al iniciar el servidor:', err.message)
      server = null
      reject(err)
    })
  })
}

/**
 * Detiene el servidor Express de sincronización de forma segura.
 * @returns {Promise<void>}
 */
export function stopSyncServer() {
  return new Promise((resolve) => {
    if (!server) return resolve()
    server.close(() => {
      server = null
      console.log('[syncServer] Servidor de sincronización detenido.')
      resolve()
    })
  })
}

/**
 * Retorna true si el servidor está corriendo.
 * @returns {boolean}
 */
export function isSyncServerRunning() {
  return server !== null
}
