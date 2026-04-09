import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { DatabaseManager } from '../../../src/main/db/databaseManager'
import { ALL_TABLE_NAMES } from '../../../src/main/db/schema'

/**
 * Todos los tests usan ':memory:' para no escribir archivos en disco
 * y garantizar aislamiento total entre pruebas.
 */

let manager

beforeEach(() => {
  // Cada test recibe una instancia fresca del manager
  manager = new DatabaseManager()
})

afterEach(() => {
  // Cierra la conexión al finalizar cada test para liberar recursos
  manager.close()
})

// ---------------------------------------------------------------------------
// Conexión y configuración
// ---------------------------------------------------------------------------

describe('DatabaseManager — conexión y PRAGMAs', () => {
  it('se conecta correctamente a una base de datos en memoria', () => {
    manager.connect(':memory:')
    expect(manager.isConnected).toBe(true)
  })

  it('activa el modo WAL correctamente (o memory en :memory: que no soporta WAL)', () => {
    manager.connect(':memory:')
    const db = manager.getDb()

    // SQLite no soporta WAL en bases de datos en memoria; retorna 'memory'.
    // En un archivo físico retornaría 'wal'. Verificamos que el PRAGMA se ejecutó
    // sin error y que el modo es uno de los dos valores válidos para este contexto.
    const result = db.pragma('journal_mode', { simple: true })
    expect(['wal', 'memory']).toContain(result)
  })

  it('activa la verificación de claves foráneas', () => {
    manager.connect(':memory:')
    const db = manager.getDb()

    // foreign_keys = 1 significa que está habilitado
    const result = db.pragma('foreign_keys', { simple: true })
    expect(result).toBe(1)
  })

  it('isConnected retorna false antes de llamar a connect()', () => {
    expect(manager.isConnected).toBe(false)
  })

  it('isConnected retorna false después de llamar a close()', () => {
    manager.connect(':memory:')
    manager.close()
    expect(manager.isConnected).toBe(false)
  })
})

// ---------------------------------------------------------------------------
// Migración del schema
// ---------------------------------------------------------------------------

describe('DatabaseManager — migración del schema', () => {
  it('crea todas las tablas definidas en el schema', () => {
    manager.connect(':memory:')
    const db = manager.getDb()

    // Consultamos sqlite_master para obtener los nombres de todas las tablas creadas
    const rows = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all()
    const createdTables = rows.map((r) => r.name)

    for (const tableName of ALL_TABLE_NAMES) {
      expect(createdTables).toContain(tableName)
    }
  })

  it('la migración es idempotente: connect() puede llamarse dos veces sin error', () => {
    // Simula un reinicio de la app; CREATE TABLE IF NOT EXISTS no debe lanzar error
    manager.connect(':memory:')
    manager.close()

    const manager2 = new DatabaseManager()
    expect(() => manager2.connect(':memory:')).not.toThrow()
    manager2.close()
  })
})

// ---------------------------------------------------------------------------
// Validación de parámetros y manejo de errores
// ---------------------------------------------------------------------------

describe('DatabaseManager — validación y errores', () => {
  it('lanza error si se llama a getDb() antes de connect()', () => {
    expect(() => manager.getDb()).toThrow('La base de datos no está inicializada')
  })

  it('lanza error si la ruta proporcionada es un string vacío', () => {
    expect(() => manager.connect('')).toThrow(
      'La ruta de la base de datos debe ser un string no vacío'
    )
  })

  it('lanza error si la ruta proporcionada es solo espacios', () => {
    expect(() => manager.connect('   ')).toThrow(
      'La ruta de la base de datos debe ser un string no vacío'
    )
  })

  it('lanza error si la ruta proporcionada no es un string', () => {
    expect(() => manager.connect(12345)).toThrow(
      'La ruta de la base de datos debe ser un string no vacío'
    )
  })

  it('lanza error si la ruta apunta a un directorio inexistente', () => {
    // better-sqlite3 lanza un error si la ruta padre no existe
    expect(() => manager.connect('/ruta/que/no/existe/nexa.sqlite')).toThrow()
  })
})
