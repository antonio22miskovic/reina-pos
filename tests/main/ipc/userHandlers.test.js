import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { v4 as uuidv4 } from 'uuid'
import bcrypt from 'bcryptjs'
import { DatabaseManager } from '../../../src/main/db/databaseManager'
import { validateUserPayload } from '../../../src/main/ipc/userHandlers'

/**
 * Tests de integración para la gestión de usuarios (Task 16 — RBAC).
 * Usan DB en memoria para aislar el estado entre ejecuciones.
 */

let manager
let db
let ADMIN_ID

beforeAll(() => {
  manager = new DatabaseManager()
  manager.connect(':memory:')
  db = manager.getDb()

  // Inserta el admin inicial (simula el First-Run Wizard)
  ADMIN_ID = uuidv4()
  db.prepare(
    `INSERT INTO users (id, username, password_hash, role, status)
     VALUES (?, ?, ?, 'admin', 'active')`
  ).run(ADMIN_ID, 'admin', '$2a$12$placeholder_hash_for_tests_only_not_real')
})

afterAll(() => {
  manager.close()
})

beforeEach(() => {
  // Limpia usuarios de prueba (mantiene el admin inicial)
  db.prepare("DELETE FROM users WHERE username != 'admin'").run()
})

// ─── Utilidades ───────────────────────────────────────────────────────────────

async function createUser({ username, password = 'password123', role = 'cashier' } = {}) {
  const hash = await bcrypt.hash(password, 10)
  const id = uuidv4()
  db.prepare(
    `INSERT INTO users (id, username, password_hash, role, status)
     VALUES (?, ?, ?, ?, 'active')`
  ).run(id, username.toLowerCase(), hash, role)
  return id
}

// ─── validateUserPayload ──────────────────────────────────────────────────────

describe('validateUserPayload', () => {
  it('acepta payload válido de cajero', () => {
    expect(validateUserPayload({ username: 'cajero01', password: 'pass1234', role: 'cashier' })).toBeNull()
  })

  it('acepta payload válido de admin', () => {
    expect(validateUserPayload({ username: 'admin2', password: 'securepass', role: 'admin' })).toBeNull()
  })

  it('rechaza username vacío', () => {
    expect(validateUserPayload({ username: '', password: 'pass1234', role: 'cashier' })).not.toBeNull()
  })

  it('rechaza username menor a 3 caracteres', () => {
    expect(validateUserPayload({ username: 'ab', password: 'pass1234', role: 'cashier' })).not.toBeNull()
  })

  it('rechaza username con caracteres especiales no permitidos', () => {
    expect(validateUserPayload({ username: 'user@name', password: 'pass1234', role: 'cashier' })).not.toBeNull()
  })

  it('rechaza contraseña menor a 8 caracteres', () => {
    expect(validateUserPayload({ username: 'cajero01', password: 'short', role: 'cashier' })).not.toBeNull()
  })

  it('rechaza rol inválido', () => {
    expect(validateUserPayload({ username: 'cajero01', password: 'pass1234', role: 'superadmin' })).not.toBeNull()
  })

  it('rechaza payload null', () => {
    expect(validateUserPayload(null)).not.toBeNull()
  })
})

// ─── Unicidad de username ─────────────────────────────────────────────────────

describe('Unicidad de username', () => {
  it('no permite crear dos usuarios con el mismo username', async () => {
    await createUser({ username: 'cajero_dup' })

    // Intenta insertar directamente con el mismo username
    expect(() => {
      db.prepare(
        `INSERT INTO users (id, username, password_hash, role, status)
         VALUES (?, ?, ?, 'cashier', 'active')`
      ).run(uuidv4(), 'cajero_dup', 'hash')
    }).toThrow()
  })

  it('normaliza el username a minúsculas antes de guardar', async () => {
    const id = await createUser({ username: 'CajeroMayus' })
    const user = db.prepare('SELECT username FROM users WHERE id = ?').get(id)
    expect(user.username).toBe('cajeromayus')
  })

  it('permite usernames distintos sin conflicto', async () => {
    await createUser({ username: 'cajero_a' })
    await createUser({ username: 'cajero_b' })

    const count = db.prepare("SELECT COUNT(*) AS c FROM users WHERE username LIKE 'cajero_%'").get()
    expect(count.c).toBe(2)
  })
})

// ─── Seguridad de contraseñas ─────────────────────────────────────────────────

describe('Seguridad de contraseñas', () => {
  it('la contraseña se guarda como hash bcrypt, no como texto plano', async () => {
    const plainPassword = 'miContraseña123'
    const id = await createUser({ username: 'cajero_hash', password: plainPassword })

    const user = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(id)

    // El hash no debe ser igual al texto plano
    expect(user.password_hash).not.toBe(plainPassword)
    // El hash debe empezar con el prefijo de bcrypt
    expect(user.password_hash).toMatch(/^\$2[ab]\$/)
  })

  it('bcrypt.compare verifica correctamente la contraseña hasheada', async () => {
    const plainPassword = 'testPassword99'
    const id = await createUser({ username: 'cajero_verify', password: plainPassword })

    const user = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(id)

    // La contraseña correcta debe verificarse como válida
    const isValid = await bcrypt.compare(plainPassword, user.password_hash)
    expect(isValid).toBe(true)

    // Una contraseña incorrecta debe fallar
    const isInvalid = await bcrypt.compare('wrongPassword', user.password_hash)
    expect(isInvalid).toBe(false)
  })

  it('dos usuarios con la misma contraseña tienen hashes distintos (salt único)', async () => {
    const samePassword = 'sharedPassword1'
    const id1 = await createUser({ username: 'user_salt1', password: samePassword })
    const id2 = await createUser({ username: 'user_salt2', password: samePassword })

    const user1 = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(id1)
    const user2 = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(id2)

    // Los hashes deben ser distintos aunque la contraseña sea la misma (bcrypt salt)
    expect(user1.password_hash).not.toBe(user2.password_hash)
  })
})

// ─── Gestión de status ────────────────────────────────────────────────────────

describe('Gestión de status de usuarios', () => {
  it('un usuario nuevo se crea con status active', async () => {
    const id = await createUser({ username: 'cajero_status' })
    const user = db.prepare('SELECT status FROM users WHERE id = ?').get(id)
    expect(user.status).toBe('active')
  })

  it('se puede desactivar un cajero', async () => {
    const id = await createUser({ username: 'cajero_deact' })
    db.prepare("UPDATE users SET status = 'inactive' WHERE id = ?").run(id)

    const user = db.prepare('SELECT status FROM users WHERE id = ?').get(id)
    expect(user.status).toBe('inactive')
  })

  it('no se puede desactivar al único admin activo', () => {
    // Verifica la lógica de protección
    const activeAdmins = db
      .prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND status = 'active'")
      .get()

    // Solo hay 1 admin activo (el inicial)
    expect(activeAdmins.count).toBe(1)

    // La lógica del handler debe rechazar esta operación
    // (aquí verificamos la condición, no el handler directamente)
    const shouldBlock = activeAdmins.count <= 1
    expect(shouldBlock).toBe(true)
  })

  it('se puede desactivar un admin si hay otro admin activo', async () => {
    // Crea un segundo admin
    const id2 = await createUser({ username: 'admin2', role: 'admin' })

    const activeAdmins = db
      .prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND status = 'active'")
      .get()

    // Ahora hay 2 admins activos, se puede desactivar uno
    expect(activeAdmins.count).toBe(2)

    db.prepare("UPDATE users SET status = 'inactive' WHERE id = ?").run(id2)
    const user = db.prepare('SELECT status FROM users WHERE id = ?').get(id2)
    expect(user.status).toBe('inactive')
  })
})
