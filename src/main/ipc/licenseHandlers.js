import { ipcMain } from 'electron'
import { getHardwareFingerprint } from '../utils/hardware'
import { licenseService } from '../services/LicenseService'
import { databaseManager } from '../db/databaseManager'

/**
 * Registra todos los handlers IPC relacionados con el sistema de licenciamiento RSA.
 * Debe llamarse una sola vez desde el proceso principal.
 */
export function registerLicenseHandlers() {
  // -------------------------------------------------------------------------
  // license:get-machine-id
  // Retorna el hash SHA-256 del hardware de esta máquina.
  // El cajero lo copia y se lo envía al desarrollador para generar la licencia.
  // -------------------------------------------------------------------------
  ipcMain.handle('license:get-machine-id', async () => {
    try {
      const machineId = await getHardwareFingerprint()
      return { success: true, data: machineId }
    } catch (error) {
      console.error('[license:get-machine-id] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // license:verify-and-save
  // Verifica el token JWT con la llave pública RSA y, si es válido,
  // lo guarda en business_settings para activar la licencia.
  // -------------------------------------------------------------------------
  ipcMain.handle('license:verify-and-save', async (_event, payload) => {
    if (!payload || typeof payload.token !== 'string' || !payload.token.trim()) {
      return { success: false, error: 'El token de licencia es requerido.' }
    }

    try {
      // Verifica el token con el servicio de licenciamiento
      const result = await licenseService.verifyLicense(payload.token.trim())

      if (!result.isValid) {
        return { success: false, error: result.reason }
      }

      // Guarda el token en la DB para persistir la activación
      const db = databaseManager.getDb()
      db.prepare(
        `UPDATE business_settings
         SET license_token = ?
         WHERE id = (SELECT id FROM business_settings LIMIT 1)`
      ).run(payload.token.trim())

      return { success: true, data: result.data }
    } catch (error) {
      console.error('[license:verify-and-save] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // license:check-status
  // Verifica si la licencia guardada en la DB sigue siendo válida.
  // Se llama al arrancar la app para decidir si mostrar la pantalla de bloqueo.
  // -------------------------------------------------------------------------
  ipcMain.handle('license:check-status', async () => {
    try {
      const db = databaseManager.getDb()
      const row = db
        .prepare('SELECT license_token FROM business_settings LIMIT 1')
        .get()

      // Si no hay token guardado, la licencia no está activada
      if (!row || !row.license_token) {
        return { success: true, data: { isValid: false, reason: 'No license token found.' } }
      }

      // Verifica el token almacenado
      const result = await licenseService.verifyLicense(row.license_token)
      return { success: true, data: result }
    } catch (error) {
      console.error('[license:check-status] Error:', error)
      return { success: false, error: error.message }
    }
  })
}
