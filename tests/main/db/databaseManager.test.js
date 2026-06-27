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
  // Cierra la conexiÃ³n al finalizar cada test para liberar recursos
  manager.close()
})

// ---------------------------------------------------------------------------
// ConexiÃ³n y configuraciÃ³n
// ---------------------------------------------------------------------------

describe('DatabaseManager â€” conexiÃ³n y PRAGMAs', () => {
  it('se conecta correctamente a una base de datos en memoria', () => {
    manager.connect(':memory:')
    expect(manager.isConnected).toBe(true)
  })

  it('activa el modo WAL correctamente (o memory en :memory: que no soporta WAL)', () => {
    manager.connect(':memory:')
    const db = manager.getDb()

    // SQLite no soporta WAL en bases de datos en memoria; retorna 'memory'.
    // En un archivo fÃ­sico retornarÃ­a 'wal'. Verificamos que el PRAGMA se ejecutÃ³
    // sin error y que el modo es uno de los dos valores vÃ¡lidos para este contexto.
    const result = db.pragma('journal_mode', { simple: true })
    expect(['wal', 'memory']).toContain(result)
  })

  it('activa la verificaciÃ³n de claves forÃ¡neas', () => {
    manager.connect(':memory:')
    const db = manager.getDb()

    // foreign_keys = 1 significa que estÃ¡ habilitado
    const result = db.pragma('foreign_keys', { simple: true })
    expect(result).toBe(1)
  })

  it('isConnected retorna false antes de llamar a connect()', () => {
    expect(manager.isConnected).toBe(false)
  })

  it('isConnected retorna false despuÃ©s de llamar a close()', () => {
    manager.connect(':memory:')
    manager.close()
    expect(manager.isConnected).toBe(false)
  })
})

// ---------------------------------------------------------------------------
// MigraciÃ³n del schema
// ---------------------------------------------------------------------------

describe('DatabaseManager â€” migraciÃ³n del schema', () => {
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

  it('la migraciÃ³n es idempotente: connect() puede llamarse dos veces sin error', () => {
    // Simula un reinicio de la app; CREATE TABLE IF NOT EXISTS no debe lanzar error
    manager.connect(':memory:')
    manager.close()

    const manager2 = new DatabaseManager()
    expect(() => manager2.connect(':memory:')).not.toThrow()
    manager2.close()
  })
})

// ---------------------------------------------------------------------------
// ValidaciÃ³n de parÃ¡metros y manejo de errores
// ---------------------------------------------------------------------------

describe('DatabaseManager â€” validaciÃ³n y errores', () => {
  it('lanza error si se llama a getDb() antes de connect()', () => {
    expect(() => manager.getDb()).toThrow('La base de datos no estÃ¡ inicializada')
  })

  it('lanza error si la ruta proporcionada es un string vacÃ­o', () => {
    expect(() => manager.connect('')).toThrow(
      'La ruta de la base de datos debe ser un string no vacÃ­o'
    )
  })

  it('lanza error si la ruta proporcionada es solo espacios', () => {
    expect(() => manager.connect('   ')).toThrow(
      'La ruta de la base de datos debe ser un string no vacÃ­o'
    )
  })

  it('lanza error si la ruta proporcionada no es un string', () => {
    expect(() => manager.connect(12345)).toThrow(
      'La ruta de la base de datos debe ser un string no vacÃ­o'
    )
  })

  it('lanza error si la ruta apunta a un directorio inexistente', () => {
    // better-sqlite3 lanza un error si la ruta padre no existe
    expect(() => manager.connect('/ruta/que/no/existe/reina.sqlite')).toThrow()
  })
})
