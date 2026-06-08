import { ipcMain } from 'electron'
import { v4 as uuidv4 } from 'uuid'
import crypto from 'crypto'
import bcrypt from 'bcryptjs'
import { databaseManager } from '../db/databaseManager'

/**
 * Genera un código de autorización criptográficamente aleatorio.
 * Formato: SUP-XXXXXXXX (16 caracteres hex).
 */
function generateVoidCode() {
  return 'SUP-' + crypto.randomBytes(8).toString('hex').toUpperCase()
}

/**
 * Roles válidos para un usuario del sistema.
 */
const VALID_ROLES = ['admin', 'cashier']

/**
 * Número de rondas de bcrypt para hashear contraseñas.
 * 12 rondas es el estándar de seguridad recomendado.
 */
const BCRYPT_ROUNDS = 12

/**
 * Registra todos los handlers IPC para la gestión de usuarios (RBAC).
 * Debe llamarse una sola vez desde el proceso principal.
 */
export function registerUserHandlers() {
  // -------------------------------------------------------------------------
  // users:list
  // Retorna todos los usuarios del sistema sin exponer el password_hash.
  // -------------------------------------------------------------------------
  ipcMain.handle('users:list', () => {
    try {
      const db = databaseManager.getDb()

      const users = db
        .prepare(
          `SELECT id, username, role, status, void_code
           FROM users
           ORDER BY role ASC, username ASC`
        )
        .all()

      return { success: true, data: users }
    } catch (error) {
      console.error('[users:list] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // users:create
  // Crea un nuevo usuario hasheando la contraseña con bcrypt.
  // Bloquea si el username ya existe (case-insensitive).
  // -------------------------------------------------------------------------
  ipcMain.handle('users:create', async (_event, payload) => {
    const err = validateUserPayload(payload)
    if (err) return { success: false, error: err }

    try {
      const db = databaseManager.getDb()
      const normalizedUsername = payload.username.trim().toLowerCase()

      // Verifica que el username no esté en uso
      const existing = db
        .prepare('SELECT id FROM users WHERE username = ?')
        .get(normalizedUsername)

      if (existing) {
        return { success: false, error: 'El nombre de usuario ya está en uso.' }
      }

      // Hashea la contraseña con bcrypt antes de persistir
      const passwordHash = await bcrypt.hash(payload.password, BCRYPT_ROUNDS)
      const id = uuidv4()

      // Auto-genera void_code para admins si no se proporciona
      const voidCode = payload.voidCode?.trim()
        || (payload.role === 'admin' ? generateVoidCode() : null)

      db.prepare(
        `INSERT INTO users (id, username, password_hash, role, void_code)
         VALUES (?, ?, ?, ?, ?)`
      ).run(id, normalizedUsername, passwordHash, payload.role, voidCode)

      return {
        success: true,
        data: { id, username: normalizedUsername, role: payload.role, status: 'active', void_code: voidCode }
      }
    } catch (error) {
      console.error('[users:create] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // users:update-status
  // Activa o desactiva un usuario.
  // Impide desactivar al último administrador activo del sistema.
  // -------------------------------------------------------------------------
  ipcMain.handle('users:update-status', (_event, payload) => {
    if (!payload || typeof payload.userId !== 'string' || !payload.userId.trim()) {
      return { success: false, error: 'El userId es requerido.' }
    }
    if (!['active', 'inactive'].includes(payload.status)) {
      return { success: false, error: 'El status debe ser "active" o "inactive".' }
    }

    try {
      const db = databaseManager.getDb()

      const user = db
        .prepare('SELECT id, role, status FROM users WHERE id = ?')
        .get(payload.userId)

      if (!user) return { success: false, error: 'Usuario no encontrado.' }

      // Protección: no se puede desactivar al último admin activo
      if (payload.status === 'inactive' && user.role === 'admin') {
        const activeAdmins = db
          .prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND status = 'active'")
          .get()

        if (activeAdmins.count <= 1) {
          return {
            success: false,
            error: 'No se puede desactivar al único administrador activo del sistema.'
          }
        }
      }

      db.prepare('UPDATE users SET status = ? WHERE id = ?').run(payload.status, payload.userId)

      return { success: true, data: { userId: payload.userId, status: payload.status } }
    } catch (error) {
      console.error('[users:update-status] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // users:change-password
  // Permite al admin resetear la contraseña de cualquier usuario.
  // La nueva contraseña se hashea con bcrypt antes de persistir.
  // -------------------------------------------------------------------------
  ipcMain.handle('users:change-password', async (_event, payload) => {
    if (!payload || typeof payload.userId !== 'string' || !payload.userId.trim()) {
      return { success: false, error: 'El userId es requerido.' }
    }
    if (typeof payload.newPassword !== 'string' || payload.newPassword.length < 8) {
      return { success: false, error: 'La nueva contraseña debe tener al menos 8 caracteres.' }
    }

    try {
      const db = databaseManager.getDb()

      const user = db.prepare('SELECT id FROM users WHERE id = ?').get(payload.userId)
      if (!user) return { success: false, error: 'Usuario no encontrado.' }

      // Hashea la nueva contraseña con bcrypt
      const newHash = await bcrypt.hash(payload.newPassword, BCRYPT_ROUNDS)
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(newHash, payload.userId)

      return { success: true }
    } catch (error) {
      console.error('[users:change-password] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // users:update
  // Actualiza datos de un usuario (solo cambios permitidos).
  // Si payload.regenerateVoidCode es true, genera uno nuevo automáticamente.
  // Si payload.voidCode se pasa como string, se usa ese valor.
  // -------------------------------------------------------------------------
  ipcMain.handle('users:update', (_event, payload) => {
    if (!payload || typeof payload.userId !== 'string' || !payload.userId.trim()) {
      return { success: false, error: 'El userId es requerido.' }
    }

    try {
      const db = databaseManager.getDb()

      const user = db.prepare('SELECT id, role, void_code FROM users WHERE id = ?').get(payload.userId)
      if (!user) return { success: false, error: 'Usuario no encontrado.' }

      let newVoidCode = user.void_code

      // Generar automáticamente si se solicita
      if (payload.regenerateVoidCode) {
        newVoidCode = generateVoidCode()
      } else if (payload.voidCode !== undefined) {
        // Usar el valor proporcionado (puede ser string o null para limpiar)
        newVoidCode = payload.voidCode?.trim() || null
      }

      db.prepare('UPDATE users SET void_code = ? WHERE id = ?').run(newVoidCode, payload.userId)

      return {
        success: true,
        data: { id: payload.userId, void_code: newVoidCode }
      }
    } catch (error) {
      console.error('[users:update] Error:', error)
      return { success: false, error: error.message }
    }
  })
}

// ─── Utilidades exportadas ────────────────────────────────────────────────────

/**
 * Valida el payload de users:create.
 * @param {unknown} payload
 * @returns {string|null}
 */
export function validateUserPayload(payload) {
  if (!payload || typeof payload !== 'object') return 'El payload es inválido.'

  if (typeof payload.username !== 'string' || !payload.username.trim()) {
    return 'El nombre de usuario es requerido.'
  }
  if (payload.username.trim().length < 3) {
    return 'El nombre de usuario debe tener al menos 3 caracteres.'
  }
  if (payload.username.trim().length > 50) {
    return 'El nombre de usuario no puede superar los 50 caracteres.'
  }
  // Solo permite letras, números, guiones y guiones bajos
  if (!/^[a-zA-Z0-9_-]+$/.test(payload.username.trim())) {
    return 'El nombre de usuario solo puede contener letras, números, guiones y guiones bajos.'
  }
  if (typeof payload.password !== 'string' || payload.password.length < 8) {
    return 'La contraseña debe tener al menos 8 caracteres.'
  }
  if (!VALID_ROLES.includes(payload.role)) {
    return `El rol debe ser uno de: ${VALID_ROLES.join(', ')}.`
  }

  return null
}
