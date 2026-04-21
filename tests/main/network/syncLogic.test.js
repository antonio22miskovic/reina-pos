import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { v4 as uuidv4 } from 'uuid'
import { DatabaseManager } from '../../../src/main/db/databaseManager'
import { applyLWW, getRecordsSince, getSyncTableNames } from '../../../src/main/network/syncLogic'

/**
 * Tests de la lógica de resolución de conflictos Last-Write-Wins (LWW).
 * Usan DB en memoria para aislar el estado entre ejecuciones.
 */

let manager
let db
let TEST_CATEGORY_ID

// Timestamps para los tests de LWW
const TS_OLD  = '2024-01-01T10:00:00.000Z'  // Más antiguo
const TS_NEW  = '2024-01-01T12:00:00.000Z'  // Más reciente
const TS_SAME = '2024-01-01T10:00:00.000Z'  // Igual al viejo

beforeAll(() => {
  manager = new DatabaseManager()
  manager.connect(':memory:')
  db = manager.getDb()

  // Inserta una categoría de prueba para los productos
  TEST_CATEGORY_ID = uuidv4()
  db.prepare(
    `INSERT INTO categories (id, name, description, parent_id, color, icon, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(TEST_CATEGORY_ID, 'Test', null, null, '#6366f1', '📦', TS_OLD)
})

afterAll(() => {
  manager.close()
})

beforeEach(() => {
  // Limpia productos antes de cada test para garantizar aislamiento
  db.prepare('DELETE FROM products').run()
})

// ─── Utilidades ───────────────────────────────────────────────────────────────

function makeProduct(overrides = {}) {
  return {
    id: uuidv4(),
    category_id: TEST_CATEGORY_ID,
    name: 'Producto Test',
    unit_type: 'unit',
    price_usd: 5.0,
    stock: 10,
    min_stock: 5,
    status: 'active',
    is_combo: 0,
    is_weighable: 0,
    updated_at: TS_OLD,
    ...overrides
  }
}

function insertProduct(product) {
  db.prepare(
    `INSERT INTO products
       (id, category_id, name, unit_type, price_usd, stock, min_stock, status,
        is_combo, is_weighable, updated_at)
     VALUES
       (@id, @category_id, @name, @unit_type, @price_usd, @stock, @min_stock, @status,
        @is_combo, @is_weighable, @updated_at)`
  ).run(product)
}

// ─── getSyncTableNames ────────────────────────────────────────────────────────

describe('getSyncTableNames', () => {
  it('retorna las tablas sincronizables esperadas', () => {
    const tables = getSyncTableNames()
    expect(tables).toContain('products')
    expect(tables).toContain('customers')
    expect(tables).toContain('sales')
    expect(tables).toContain('categories')
  })
})

// ─── applyLWW — INSERT ────────────────────────────────────────────────────────

describe('applyLWW — INSERT (UUID nuevo)', () => {
  it('inserta un registro que no existe en la DB local', () => {
    const product = makeProduct({ name: 'Nuevo Producto' })
    const stats = applyLWW(db, 'products', [product])

    expect(stats.inserted).toBe(1)
    expect(stats.updated).toBe(0)
    expect(stats.skipped).toBe(0)
    expect(stats.errors).toHaveLength(0)

    const saved = db.prepare('SELECT name FROM products WHERE id = ?').get(product.id)
    expect(saved.name).toBe('Nuevo Producto')
  })

  it('inserta múltiples registros nuevos en una sola llamada', () => {
    const products = [
      makeProduct({ name: 'Prod A' }),
      makeProduct({ name: 'Prod B' }),
      makeProduct({ name: 'Prod C' })
    ]
    const stats = applyLWW(db, 'products', products)

    expect(stats.inserted).toBe(3)
    expect(stats.updated).toBe(0)
    expect(stats.skipped).toBe(0)
  })
})

// ─── applyLWW — UPDATE (nodo gana) ───────────────────────────────────────────

describe('applyLWW — UPDATE: nodo gana cuando su timestamp es más reciente', () => {
  it('actualiza el registro cuando payload.updated_at > local.updated_at', () => {
    // Inserta el registro local con timestamp antiguo
    const product = makeProduct({ name: 'Nombre Original', updated_at: TS_OLD })
    insertProduct(product)

    // El nodo envía el mismo UUID con nombre actualizado y timestamp más reciente
    const stats = applyLWW(db, 'products', [{
      ...product,
      name: 'Nombre Actualizado por Nodo',
      updated_at: TS_NEW  // Más reciente → GANA EL NODO
    }])

    expect(stats.updated).toBe(1)
    expect(stats.inserted).toBe(0)
    expect(stats.skipped).toBe(0)

    const saved = db.prepare('SELECT name FROM products WHERE id = ?').get(product.id)
    expect(saved.name).toBe('Nombre Actualizado por Nodo')
  })

  it('actualiza el precio cuando el nodo tiene datos más recientes', () => {
    const product = makeProduct({ price_usd: 5.0, updated_at: TS_OLD })
    insertProduct(product)

    applyLWW(db, 'products', [{ ...product, price_usd: 9.99, updated_at: TS_NEW }])

    const saved = db.prepare('SELECT price_usd FROM products WHERE id = ?').get(product.id)
    expect(saved.price_usd).toBe(9.99)
  })
})

// ─── applyLWW — SKIP (main gana) ─────────────────────────────────────────────

describe('applyLWW — SKIP: main gana cuando su timestamp es igual o más reciente', () => {
  it('ignora el cambio cuando payload.updated_at < local.updated_at', () => {
    // El main tiene el registro con timestamp reciente
    const product = makeProduct({ name: 'Nombre del Main', updated_at: TS_NEW })
    insertProduct(product)

    // El nodo envía el mismo UUID con timestamp más antiguo → GANA EL MAIN
    const stats = applyLWW(db, 'products', [{
      ...product,
      name: 'Nombre del Nodo (debe ignorarse)',
      updated_at: TS_OLD  // Más antiguo → GANA EL MAIN
    }])

    expect(stats.skipped).toBe(1)
    expect(stats.updated).toBe(0)
    expect(stats.inserted).toBe(0)

    // El nombre no debe haber cambiado
    const saved = db.prepare('SELECT name FROM products WHERE id = ?').get(product.id)
    expect(saved.name).toBe('Nombre del Main')
  })

  it('ignora el cambio cuando los timestamps son iguales (empate → gana el main)', () => {
    const product = makeProduct({ name: 'Nombre Original', updated_at: TS_SAME })
    insertProduct(product)

    const stats = applyLWW(db, 'products', [{
      ...product,
      name: 'Nombre del Nodo (empate)',
      updated_at: TS_SAME  // Igual → GANA EL MAIN
    }])

    expect(stats.skipped).toBe(1)

    const saved = db.prepare('SELECT name FROM products WHERE id = ?').get(product.id)
    expect(saved.name).toBe('Nombre Original')
  })
})

// ─── applyLWW — Escenarios mixtos ────────────────────────────────────────────

describe('applyLWW — Escenarios mixtos (batch con INSERT + UPDATE + SKIP)', () => {
  it('procesa correctamente un batch con los tres casos en una sola llamada', () => {
    // Producto A: existe en local con timestamp reciente (main gana → skip)
    const prodA = makeProduct({ name: 'Prod A Main', updated_at: TS_NEW })
    insertProduct(prodA)

    // Producto B: existe en local con timestamp antiguo (nodo gana → update)
    const prodB = makeProduct({ name: 'Prod B Original', updated_at: TS_OLD })
    insertProduct(prodB)

    // Producto C: no existe (→ insert)
    const prodC = makeProduct({ name: 'Prod C Nuevo' })

    const stats = applyLWW(db, 'products', [
      { ...prodA, name: 'Prod A Nodo (debe ignorarse)', updated_at: TS_OLD },
      { ...prodB, name: 'Prod B Actualizado',           updated_at: TS_NEW },
      { ...prodC }
    ])

    expect(stats.inserted).toBe(1)
    expect(stats.updated).toBe(1)
    expect(stats.skipped).toBe(1)
    expect(stats.errors).toHaveLength(0)

    // Verifica cada resultado
    expect(db.prepare('SELECT name FROM products WHERE id = ?').get(prodA.id).name)
      .toBe('Prod A Main')  // No cambió
    expect(db.prepare('SELECT name FROM products WHERE id = ?').get(prodB.id).name)
      .toBe('Prod B Actualizado')  // Cambió
    expect(db.prepare('SELECT name FROM products WHERE id = ?').get(prodC.id).name)
      .toBe('Prod C Nuevo')  // Insertado
  })
})

// ─── applyLWW — Validaciones ──────────────────────────────────────────────────

describe('applyLWW — Validaciones de entrada', () => {
  it('retorna stats vacíos para array vacío', () => {
    const stats = applyLWW(db, 'products', [])
    expect(stats.inserted).toBe(0)
    expect(stats.updated).toBe(0)
    expect(stats.skipped).toBe(0)
  })

  it('lanza error para tabla no sincronizable', () => {
    expect(() => applyLWW(db, 'users', [])).toThrow('Tabla no sincronizable')
  })

  it('registra error para registros sin id válido', () => {
    const stats = applyLWW(db, 'products', [{ name: 'Sin ID', updated_at: TS_OLD }])
    expect(stats.errors).toHaveLength(1)
    expect(stats.errors[0]).toContain('id válido')
  })
})

// ─── getRecordsSince ──────────────────────────────────────────────────────────

describe('getRecordsSince', () => {
  it('retorna todos los registros si since es null', () => {
    insertProduct(makeProduct({ name: 'Prod 1', updated_at: TS_OLD }))
    insertProduct(makeProduct({ name: 'Prod 2', updated_at: TS_NEW }))

    const records = getRecordsSince(db, 'products', null)
    expect(records.length).toBeGreaterThanOrEqual(2)
  })

  it('retorna solo los registros modificados después del timestamp dado', () => {
    const prodOld = makeProduct({ name: 'Prod Viejo', updated_at: TS_OLD })
    const prodNew = makeProduct({ name: 'Prod Nuevo', updated_at: TS_NEW })
    insertProduct(prodOld)
    insertProduct(prodNew)

    // Solo debe retornar el producto con updated_at > TS_OLD
    const records = getRecordsSince(db, 'products', TS_OLD)
    const names = records.map((r) => r.name)

    expect(names).toContain('Prod Nuevo')
    expect(names).not.toContain('Prod Viejo')
  })

  it('retorna array vacío si no hay registros más recientes que el timestamp', () => {
    insertProduct(makeProduct({ updated_at: TS_OLD }))

    const records = getRecordsSince(db, 'products', TS_NEW)
    expect(records).toHaveLength(0)
  })

  it('lanza error para tabla no sincronizable', () => {
    expect(() => getRecordsSince(db, 'users', null)).toThrow('Tabla no sincronizable')
  })
})
