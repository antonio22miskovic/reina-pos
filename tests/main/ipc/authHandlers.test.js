import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import bcrypt from 'bcryptjs'
import { DatabaseManager } from '../../../src/main/db/databaseManager'
import { validateLoginPayload } from '../../../src/main/ipc/authHandlers'

/**
 * Los tests de integración del handler usan una DB en memoria para aislar
 * el estado y no depender de archivos en disco.
 * Se prueba la lógica de autenticación directamente sin invocar ipcMain,
 * ya que el handler es una función pura que usa databaseManager.
 */

// ─── Setup: DB en memoria con un usuario de prueba ────────────────────────────

let testDb
let manager

/**
 * Función auxiliar que replica la lógica del handler auth:login
 * pero recibe la instancia de DB directamente, para poder testarla
 * sin necesidad del contexto de Electron/ipcMain.
 */
async function loginLogic(db, payload) {
  const INVALID_MSG = 'Invalid credentials.'

  const validationError = validateLoginPayload(payload)
  if (validationError) return { success: false, error: INVALID_MSG }

  const normalizedUsername = payload.username.trim().toLowerCase()
  const user = db
    .prepare('SELECT id, username, password_hash, role FROM users WHERE username = ?')
    .get(normalizedUsername)

  if (!user) {
    // Ejecuta bcrypt igualmente para mantener tiempo de respuesta constante
    await bcrypt.compare(
      payload.password,
      '$2a$12$invalidhashfortimingprotection000000000000000000000000'
    )
    return { success: false, error: INVALID_MSG }
  }

  const isPasswordValid = await bcrypt.compare(payload.password, user.password_hash)
  if (!isPasswordValid) return { success: false, error: INVALID_MSG }

  return { success: true, data: { id: user.id, username: user.username, role: user.role } }
}

beforeAll(async () => {
  // Inicializa la DB en memoria y crea el schema completo
  manager = new DatabaseManager()
  manager.connect(':memory:')
  testDb = manager.getDb()

  // Inserta un usuario de prueba con contraseña hasheada
  const passwordHash = await bcrypt.hash('password123', 10)
  testDb
    .prepare(
      'INSERT INTO users (id, username, password_hash, role, p2p_token) VALUES (?, ?, ?, ?, ?)'
    )
    .run('test-user-id', 'testuser', passwordHash, 'admin', 'test-token')
})

afterAll(() => {
  manager.close()
})

// ─── Tests de validateLoginPayload ───────────────────────────────────────────

describe('validateLoginPayload', () => {
  it('retorna null para un payload válido', () => {
    expect(validateLoginPayload({ username: 'admin', password: 'secret123' })).toBeNull()
  })

  it('retorna error si el payload es null', () => {
    expect(validateLoginPayload(null)).not.toBeNull()
  })

  it('retorna error si username está vacío', () => {
    expect(validateLoginPayload({ username: '', password: 'secret123' })).not.toBeNull()
  })

  it('retorna error si password está vacío', () => {
    expect(validateLoginPayload({ username: 'admin', password: '' })).not.toBeNull()
  })

  it('retorna error si username excede la longitud máxima', () => {
    expect(validateLoginPayload({ username: 'a'.repeat(257), password: 'secret' })).not.toBeNull()
  })

  it('retorna error si password excede la longitud máxima', () => {
    expect(validateLoginPayload({ username: 'admin', password: 'a'.repeat(257) })).not.toBeNull()
  })
})

// ─── Tests de la lógica de autenticación ─────────────────────────────────────

describe('loginLogic — caso de éxito', () => {
  it('retorna success:true y los datos del usuario con credenciales correctas', async () => {
    const result = await loginLogic(testDb, {
      username: 'testuser',
      password: 'password123'
    })

    expect(result.success).toBe(true)
    expect(result.data.username).toBe('testuser')
    expect(result.data.role).toBe('admin')
    expect(result.data.id).toBe('test-user-id')
  })

  it('nunca incluye password_hash en la respuesta exitosa', async () => {
    const result = await loginLogic(testDb, {
      username: 'testuser',
      password: 'password123'
    })

    expect(result.data).not.toHaveProperty('password_hash')
  })

  it('acepta username en mayúsculas (normalización a minúsculas)', async () => {
    const result = await loginLogic(testDb, {
      username: 'TESTUSER',
      password: 'password123'
    })

    expect(result.success).toBe(true)
  })
})

describe('loginLogic — contraseña incorrecta', () => {
  it('retorna success:false con mensaje genérico', async () => {
    const result = await loginLogic(testDb, {
      username: 'testuser',
      password: 'wrongpassword'
    })

    expect(result.success).toBe(false)
    expect(result.error).toBe('Invalid credentials.')
  })
})

describe('loginLogic — usuario inexistente', () => {
  it('retorna success:false con el mismo mensaje genérico (sin revelar que el usuario no existe)', async () => {
    const result = await loginLogic(testDb, {
      username: 'noexiste',
      password: 'cualquierpassword'
    })

    expect(result.success).toBe(false)
    // El mensaje debe ser idéntico al de contraseña incorrecta para evitar user enumeration
    expect(result.error).toBe('Invalid credentials.')
  })
})

describe('loginLogic — payload inválido', () => {
  it('retorna success:false si el payload es null', async () => {
    const result = await loginLogic(testDb, null)
    expect(result.success).toBe(false)
    expect(result.error).toBe('Invalid credentials.')
  })

  it('retorna success:false si username es un número', async () => {
    const result = await loginLogic(testDb, { username: 12345, password: 'secret' })
    expect(result.success).toBe(false)
  })
})
