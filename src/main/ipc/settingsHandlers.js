import { ipcMain } from 'electron'
import { v4 as uuidv4 } from 'uuid'
import { databaseManager } from '../db/databaseManager'

/**
 * Registra todos los handlers IPC relacionados con configuración del sistema:
 * tasa de cambio BCV y ajustes del negocio.
 * Debe llamarse una sola vez desde el proceso principal.
 */
export function registerSettingsHandlers() {
  // -------------------------------------------------------------------------
  // settings:update-exchange-rate
  // Recibe { rate, userId } desde el renderer.
  // Valida que la tasa sea un número positivo, inserta en el histórico
  // y actualiza el caché last_rate en business_settings.
  // -------------------------------------------------------------------------
  ipcMain.handle('settings:update-exchange-rate', (_event, payload) => {
    // Validación estricta del payload antes de cualquier operación
    const validationError = validateRatePayload(payload)
    if (validationError) {
      return { success: false, error: validationError }
    }

    try {
      const db = databaseManager.getDb()
      const now = new Date().toISOString()
      const entryId = uuidv4()

      // Inserta el nuevo registro en el histórico y actualiza el caché en una transacción
      const updateRate = db.transaction(() => {
        // Registra la nueva tasa en el histórico de auditoría
        db.prepare(
          `
          INSERT INTO exchange_rates_history (id, rate, user_id, created_at)
          VALUES (@id, @rate, @user_id, @created_at)
        `
        ).run({
          id: entryId,
          rate: payload.rate,
          user_id: payload.userId,
          created_at: now
        })

        // Actualiza el caché last_rate en business_settings para consultas rápidas
        db.prepare(
          'UPDATE business_settings SET last_rate = ? WHERE id = (SELECT id FROM business_settings LIMIT 1)'
        ).run(payload.rate)
      })

      updateRate()

      return {
        success: true,
        data: { id: entryId, rate: payload.rate, createdAt: now }
      }
    } catch (error) {
      console.error('[settings:update-exchange-rate] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // settings:get-current-rate
  // Retorna el registro más reciente del histórico de tasas.
  // Incluye el timestamp y el username del usuario que la registró.
  // -------------------------------------------------------------------------
  ipcMain.handle('settings:get-current-rate', () => {
    try {
      const db = databaseManager.getDb()

      // Obtiene la tasa más reciente junto con el username del usuario que la registró
      const row = db
        .prepare(
          `
          SELECT
            erh.id,
            erh.rate,
            erh.created_at AS createdAt,
            u.username     AS updatedBy
          FROM exchange_rates_history erh
          LEFT JOIN users u ON u.id = erh.user_id
          ORDER BY erh.created_at DESC
          LIMIT 1
        `
        )
        .get()

      // Si no hay registros aún, retorna tasa 0 como estado inicial
      if (!row) {
        return { success: true, data: { rate: 0, createdAt: null, updatedBy: null } }
      }

      return { success: true, data: row }
    } catch (error) {
      console.error('[settings:get-current-rate] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // settings:get-rate-history
  // Retorna los últimos N registros del histórico para la tabla de auditoría.
  // -------------------------------------------------------------------------
  ipcMain.handle('settings:get-rate-history', (_event, limit = 5) => {
    // Valida que el límite sea un entero positivo razonable
    const safeLimit = Number.isInteger(limit) && limit > 0 && limit <= 100 ? limit : 5

    try {
      const db = databaseManager.getDb()

      const rows = db
        .prepare(
          `
          SELECT
            erh.id,
            erh.rate,
            erh.created_at AS createdAt,
            u.username     AS updatedBy
          FROM exchange_rates_history erh
          LEFT JOIN users u ON u.id = erh.user_id
          ORDER BY erh.created_at DESC
          LIMIT ?
        `
        )
        .all(safeLimit)

      return { success: true, data: rows }
    } catch (error) {
      console.error('[settings:get-rate-history] Error:', error)
      return { success: false, error: error.message }
    }
  })
}

/**
 * Valida el payload recibido por settings:update-exchange-rate.
 * @param {unknown} payload
 * @returns {string|null} Mensaje de error o null si es válido.
 */
export function validateRatePayload(payload) {
  if (!payload || typeof payload !== 'object') {
    return 'El payload es inválido.'
  }

  const { rate, userId } = payload

  // La tasa debe ser un número finito estrictamente mayor que cero
  if (typeof rate !== 'number' || !isFinite(rate) || rate <= 0) {
    return 'La tasa de cambio debe ser un número mayor que cero.'
  }

  // El userId es requerido para el registro de auditoría
  if (typeof userId !== 'string' || userId.trim().length === 0) {
    return 'El userId es requerido para registrar la auditoría.'
  }

  return null
}
