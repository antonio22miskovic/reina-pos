import { ipcMain } from 'electron'
import { v4 as uuidv4 } from 'uuid'
import { databaseManager } from '../db/databaseManager'

export function registerSupervisorHandlers() {
  // -------------------------------------------------------------------------
  // void:log-item
  // Registra en void_log la anulación de un item del carrito autorizada
  // por un supervisor.
  // -------------------------------------------------------------------------
  ipcMain.handle('void:log-item', (_event, payload) => {
    if (!payload || typeof payload.productId !== 'string' || !payload.productId.trim()) {
      return { success: false, error: 'productId es requerido.' }
    }
    if (typeof payload.voidedBy !== 'string' || !payload.voidedBy.trim()) {
      return { success: false, error: 'voidedBy es requerido.' }
    }

    try {
      const db = databaseManager.getDb()
      const id = uuidv4()

      db.prepare(
        `INSERT INTO void_log (id, product_id, product_name, quantity, voided_by, voided_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        payload.productId,
        payload.productName ?? '',
        payload.quantity ?? 0,
        payload.voidedBy,
        new Date().toISOString()
      )

      return { success: true, data: { id } }
    } catch (error) {
      console.error('[void:log-item] Error:', error)
      return { success: false, error: error.message }
    }
  })
}
