import { ipcMain } from 'electron'
import bcrypt from 'bcryptjs'
import { databaseManager } from '../db/databaseManager'

/**
 * Mensaje de error genérico para fallos de autenticación.
 * Nunca se especifica si el usuario existe o no, para evitar user enumeration.
 */
const INVALID_CREDENTIALS_MSG = 'Invalid credentials.'

/**
 * Longitud máxima permitida para username y password en el payload de login.
 * Previene ataques de denegación de servicio por strings extremadamente largos.
 */
const MAX_FIELD_LENGTH = 256

/**
 * Registra todos los handlers IPC relacionados con autenticación.
 * Debe llamarse una sola vez desde el proceso principal.
 */
export function registerAuthHandlers() {
  // -------------------------------------------------------------------------
  // auth:verify-void-code
  // Recibe { voidCode } desde el renderer.
  // Busca un usuario admin con ese void_code y status active.
  // Retorna los datos del supervisor si es válido.
  // -------------------------------------------------------------------------
  ipcMain.handle('auth:verify-void-code', (_event, payload) => {
    if (!payload || typeof payload.voidCode !== 'string' || !payload.voidCode.trim()) {
      return { success: false, error: 'Código de supervisor requerido.' }
    }

    try {
      const db = databaseManager.getDb()
      const user = db
        .prepare(
          `SELECT id, username, role FROM users
           WHERE void_code = ? AND role = 'admin' AND status = 'active'`
        )
        .get(payload.voidCode.trim())

      if (!user) {
        return { success: false, error: 'Código de supervisor inválido.' }
      }

      return { success: true, data: { id: user.id, username: user.username } }
    } catch (error) {
      console.error('[auth:verify-void-code] Error:', error)
      return { success: false, error: 'Error al verificar código de supervisor.' }
    }
  })

  // -------------------------------------------------------------------------
  // -------------------------------------------------------------------------
  // auth:login
  // Recibe { username, password } desde el renderer.
  // Valida los inputs, busca el usuario en la DB y compara el hash con bcrypt.
  // Por seguridad, siempre retorna el mismo mensaje genérico en caso de fallo.
  // -------------------------------------------------------------------------
  ipcMain.handle('auth:login', async (_event, payload) => {
    // Validación estricta del payload antes de cualquier operación
    const validationError = validateLoginPayload(payload)
    if (validationError) {
      // Retorna error genérico para no revelar qué campo falló
      return { success: false, error: INVALID_CREDENTIALS_MSG }
    }

    try {
      const db = databaseManager.getDb()

      // Normaliza el username a minúsculas para búsqueda case-insensitive
      const normalizedUsername = payload.username.trim().toLowerCase()

      // Busca el usuario por username; solo trae los campos necesarios
      // Incluye status para verificar que la cuenta esté activa
      const user = db
        .prepare('SELECT id, username, password_hash, role, status FROM users WHERE username = ?')
        .get(normalizedUsername)

      // Si el usuario no existe, ejecuta bcrypt.compare con un hash ficticio
      // para mantener un tiempo de respuesta constante y evitar timing attacks
      if (!user) {
        await bcrypt.compare(
          payload.password,
          '$2a$12$invalidhashfortimingprotection000000000000000000000000'
        )
        return { success: false, error: INVALID_CREDENTIALS_MSG }
      }

      // Compara la contraseña recibida con el hash almacenado
      const isPasswordValid = await bcrypt.compare(payload.password, user.password_hash)

      if (!isPasswordValid) {
        return { success: false, error: INVALID_CREDENTIALS_MSG }
      }

      // Verifica que la cuenta esté activa (status puede ser null en DBs antiguas → se trata como active)
      if (user.status && user.status !== 'active') {
        return { success: false, error: INVALID_CREDENTIALS_MSG }
      }

      // Login exitoso: retorna solo los datos públicos del usuario, nunca el hash
      return {
        success: true,
        data: {
          id: user.id,
          username: user.username,
          role: user.role
        }
      }
    } catch (error) {
      console.error('[auth:login] Error inesperado:', error)
      // Error interno: retorna mensaje genérico para no exponer detalles del sistema
      return { success: false, error: INVALID_CREDENTIALS_MSG }
    }
  })
}

/**
 * Valida el payload recibido por auth:login.
 * Retorna un string con el error o null si es válido.
 * @param {unknown} payload
 * @returns {string|null}
 */
export function validateLoginPayload(payload) {
  // Verifica que el payload sea un objeto no nulo
  if (!payload || typeof payload !== 'object') {
    return 'Payload inválido.'
  }

  const { username, password } = payload

  // Valida username: debe ser string no vacío y dentro del límite de longitud
  if (typeof username !== 'string' || username.trim().length === 0) {
    return 'El username es requerido.'
  }
  if (username.length > MAX_FIELD_LENGTH) {
    return 'El username excede la longitud máxima permitida.'
  }

  // Valida password: debe ser string no vacío y dentro del límite de longitud
  if (typeof password !== 'string' || password.length === 0) {
    return 'La contraseña es requerida.'
  }
  if (password.length > MAX_FIELD_LENGTH) {
    return 'La contraseña excede la longitud máxima permitida.'
  }

  return null
}
