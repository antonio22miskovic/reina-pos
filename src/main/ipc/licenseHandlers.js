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
      const db = databaseManager.getDb()

      // El RIF puede venir del payload (desde la pantalla de bloqueo)
      // o de la DB si ya fue configurado previamente
      const expectedBusinessId = payload.rif?.trim()?.toUpperCase() || null

      if (!expectedBusinessId) {
        return { success: false, error: 'El RIF del negocio es requerido.' }
      }

      // Verifica el token con el servicio de licenciamiento (pasando el rif esperado y la DB)
      const result = await licenseService.verifyLicense(payload.token.trim(), expectedBusinessId, db)

      if (!result.isValid) {
        return { success: false, error: result.reason }
      }

      // Guarda el token Y el RIF en la DB para persistir la activación
      db.prepare(
        `UPDATE business_settings
         SET license_token = ?, rif = ?
         WHERE id = (SELECT id FROM business_settings LIMIT 1)`
      ).run(payload.token.trim(), expectedBusinessId)

      return { success: true, data: result.data }
    } catch (error) {
      console.error('[license:verify-and-save] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // license:verify-only
  // Verifica el token JWT con la llave pública RSA SIN persistir nada.
  // Usado por el SetupWizard para validar en el botón "Siguiente" antes
  // de que el usuario avance al siguiente paso. Detecta firmas manipuladas
  // que la validación client-side (estructura + contenido del payload) no
  // puede detectar.
  // -------------------------------------------------------------------------
  ipcMain.handle('license:verify-only', async (_event, payload) => {
    if (!payload || typeof payload.token !== 'string' || !payload.token.trim()) {
      return { success: false, error: 'El token de licencia es requerido.' }
    }

    try {
      const expectedBusinessId = payload.rif?.trim()?.toUpperCase() || null

      if (!expectedBusinessId) {
        return { success: false, error: 'El RIF del negocio es requerido.' }
      }

      // Verifica con db=null: no actualiza last_clock_check ni requiere row existente
      const result = await licenseService.verifyLicense(
        payload.token.trim(),
        expectedBusinessId,
        null
      )

      if (!result.isValid) {
        return { success: false, error: result.reason }
      }

      return { success: true, data: result.data }
    } catch (error) {
      console.error('[license:verify-only] Error:', error)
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
        .prepare('SELECT license_token, rif FROM business_settings LIMIT 1')
        .get()

      // Si no hay token guardado, retorna NOT_FOUND
      if (!row || !row.license_token) {
        return { success: true, data: { isValid: false, reason: 'NOT_FOUND', lifetime: false } }
      }

      // Verifica el token almacenado (pasando el rif del negocio y la DB)
      const result = await licenseService.verifyLicense(row.license_token, row.rif, db)
      return { success: true, data: result }
    } catch (error) {
      console.error('[license:check-status] Error:', error)
      return { success: false, error: error.message }
    }
  })
}
