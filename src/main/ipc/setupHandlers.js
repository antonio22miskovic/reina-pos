import { ipcMain } from 'electron'
import { v4 as uuidv4 } from 'uuid'
import bcrypt from 'bcryptjs'
import { databaseManager } from '../db/databaseManager'

/**
 * Número de rondas de sal para bcrypt.
 * 12 es un balance seguro entre costo computacional y velocidad en desktop.
 */
const BCRYPT_SALT_ROUNDS = 12

/**
 * Registra todos los handlers IPC relacionados con la configuración inicial
 * (First-Run Wizard). Debe llamarse una sola vez desde el proceso principal.
 */
export function registerSetupHandlers() {
  // -------------------------------------------------------------------------
  // check-setup-status
  // Verifica si ya existe al menos un registro en business_settings.
  // Retorna true si la app ya fue configurada, false si es el primer arranque.
  // -------------------------------------------------------------------------
  ipcMain.handle('check-setup-status', () => {
    try {
      const db = databaseManager.getDb()
      const row = db.prepare('SELECT id FROM business_settings LIMIT 1').get()
      return { success: true, data: { isConfigured: row !== undefined } }
    } catch (error) {
      console.error('[check-setup-status] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // save-initial-config
  // Recibe los datos del negocio y del usuario administrador.
  // Valida todos los campos, hashea la contraseña y persiste en una
  // transacción atómica: si falla cualquier INSERT, se revierte todo.
  // -------------------------------------------------------------------------
  ipcMain.handle('save-initial-config', async (_event, payload) => {
    // Validación estricta del payload completo antes de tocar la base de datos
    const validationError = validateInitialConfigPayload(payload)
    if (validationError) {
      return { success: false, error: validationError }
    }

    try {
      const db = databaseManager.getDb()

      // Hashea la contraseña en el proceso principal; nunca viaja en texto plano
      const passwordHash = await bcrypt.hash(payload.password, BCRYPT_SALT_ROUNDS)

      // Genera IDs únicos para ambos registros
      const settingsId = uuidv4()
      const adminId = uuidv4()

      // Ejecuta ambos INSERTs dentro de una transacción atómica
      const insertAll = db.transaction(() => {
        db.prepare(
          `
          INSERT INTO business_settings
            (id, business_name, rif, tenant_id, license_key, license_mode,
             max_nodes, enable_credit_system, enable_cloud_sync)
          VALUES
            (@id, @business_name, @rif, @tenant_id, @license_key, @license_mode,
             @max_nodes, @enable_credit_system, @enable_cloud_sync)
        `
        ).run({
          id: settingsId,
          business_name: payload.businessName.trim(),
          rif: payload.rif.trim().toUpperCase(),
          tenant_id: uuidv4(),
          license_key: payload.licenseKey.trim(),
          license_mode: 'FLAT',
          max_nodes: 1,
          enable_credit_system: payload.enableCreditSystem ? 1 : 0,
          enable_cloud_sync: 0
        })

        db.prepare(
          `
          INSERT INTO users (id, username, password_hash, role, p2p_token)
          VALUES (@id, @username, @password_hash, @role, @p2p_token)
        `
        ).run({
          id: adminId,
          username: payload.username.trim().toLowerCase(),
          password_hash: passwordHash,
          role: 'admin',
          p2p_token: uuidv4()
        })
      })

      insertAll()

      return { success: true }
    } catch (error) {
      console.error('[save-initial-config] Error al guardar la configuración:', error)
      return { success: false, error: error.message }
    }
  })
}

/**
 * Valida el payload recibido por save-initial-config.
 * Retorna un string con el mensaje de error o null si todo es válido.
 * @param {unknown} payload
 * @returns {string|null}
 */
function validateInitialConfigPayload(payload) {
  // Verifica que el payload sea un objeto no nulo
  if (!payload || typeof payload !== 'object') {
    return 'El payload de configuración es inválido.'
  }

  const { licenseKey, businessName, rif, enableCreditSystem, username, password } = payload

  // Validación de licenseKey
  if (typeof licenseKey !== 'string' || licenseKey.trim().length === 0) {
    return 'La clave de licencia es requerida.'
  }

  // Validación de businessName
  if (typeof businessName !== 'string' || businessName.trim().length === 0) {
    return 'El nombre del negocio es requerido.'
  }

  // Validación de RIF venezolano
  if (!isValidVenezuelanRif(rif)) {
    return 'El RIF no tiene un formato válido. Ejemplo: J-12345678-0 o V-12345678.'
  }

  // Validación del toggle (debe ser booleano)
  if (typeof enableCreditSystem !== 'boolean') {
    return 'El campo enableCreditSystem debe ser un booleano.'
  }

  // Validación de username
  if (typeof username !== 'string' || username.trim().length < 3) {
    return 'El nombre de usuario debe tener al menos 3 caracteres.'
  }

  // Validación de contraseña (mínimo 8 caracteres)
  if (typeof password !== 'string' || password.length < 8) {
    return 'La contraseña debe tener al menos 8 caracteres.'
  }

  return null
}

/**
 * Valida el formato del RIF venezolano.
 * Formatos aceptados:
 *   - J-12345678-0  (letra + guion + 8 dígitos + guion + 1 dígito)
 *   - V-12345678    (letra + guion + 8 dígitos)
 *   - J-123456789   (letra + guion + 9 dígitos)
 * Letras válidas: V, J, G, E, P (mayúsculas o minúsculas)
 * @param {unknown} rif
 * @returns {boolean}
 */
export function isValidVenezuelanRif(rif) {
  if (typeof rif !== 'string') return false
  // Regex: letra válida + guion + 8 o 9 dígitos + (guion + 1 dígito opcional)
  return /^[VJGEPvjgep]-\d{8,9}(-\d)?$/.test(rif.trim())
}
