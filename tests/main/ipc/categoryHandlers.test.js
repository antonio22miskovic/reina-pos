import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { v4 as uuidv4 } from 'uuid'
import { DatabaseManager } from '../../../src/main/db/databaseManager'
import { validateCategoryPayload, buildCategoryTree } from '../../../src/main/ipc/categoryHandlers'

/**
 * Tests de integración para la gestión de categorías.
 * Usan DB en memoria para aislar el estado entre ejecuciones.
 */

let manager
let db

beforeAll(() => {
  manager = new DatabaseManager()
  manager.connect(':memory:')
  db = manager.getDb()
})

afterAll(() => {
  manager.close()
})

beforeEach(() => {
  // Limpia las categorías antes de cada test para garantizar aislamiento
  db.prepare('DELETE FROM categories').run()
})

// ─── Utilidad: inserta una categoría directamente en la DB ────────────────────

function insertCategory({ name, parent_id = null, color = '#6366f1', icon = '📦' }) {
  const id = uuidv4()
  const now = new Date().toISOString()
  db.prepare(
    `
    INSERT INTO categories (id, name, description, parent_id, color, icon, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `
  ).run(id, name, null, parent_id, color, icon, now)
  return id
}

// ─── validateCategoryPayload ──────────────────────────────────────────────────

describe('validateCategoryPayload', () => {
  it('retorna null para un payload válido', () => {
    expect(validateCategoryPayload({ name: 'Bebidas' })).toBeNull()
  })

  it('rechaza payload null', () => {
    expect(validateCategoryPayload(null)).not.toBeNull()
  })

  it('rechaza nombre vacío', () => {
    expect(validateCategoryPayload({ name: '' })).not.toBeNull()
  })

  it('rechaza nombre de solo espacios', () => {
    expect(validateCategoryPayload({ name: '   ' })).not.toBeNull()
  })

  it('rechaza nombre mayor a 100 caracteres', () => {
    expect(validateCategoryPayload({ name: 'a'.repeat(101) })).not.toBeNull()
  })
})

// ─── buildCategoryTree ────────────────────────────────────────────────────────

describe('buildCategoryTree', () => {
  it('retorna lista vacía para input vacío', () => {
    expect(buildCategoryTree([])).toEqual([])
  })

  it('estructura correctamente categorías raíz sin hijos', () => {
    const rows = [
      { id: '1', name: 'A', parent_id: null, children: undefined },
      { id: '2', name: 'B', parent_id: null, children: undefined }
    ]
    const tree = buildCategoryTree(rows)
    expect(tree).toHaveLength(2)
    expect(tree[0].children).toEqual([])
  })

  it('anida subcategorías dentro del padre correcto', () => {
    const rows = [
      { id: 'parent', name: 'Padre', parent_id: null },
      { id: 'child', name: 'Hijo', parent_id: 'parent' }
    ]
    const tree = buildCategoryTree(rows)
    expect(tree).toHaveLength(1)
    expect(tree[0].children).toHaveLength(1)
    expect(tree[0].children[0].name).toBe('Hijo')
  })

  it('soporta múltiples niveles de anidamiento', () => {
    const rows = [
      { id: 'root', name: 'Raíz', parent_id: null },
      { id: 'mid', name: 'Medio', parent_id: 'root' },
      { id: 'leaf', name: 'Hoja', parent_id: 'mid' }
    ]
    const tree = buildCategoryTree(rows)
    expect(tree[0].children[0].children[0].name).toBe('Hoja')
  })
})

// ─── Creación de categorías ───────────────────────────────────────────────────

describe('Creación de categorías', () => {
  it('crea una categoría principal correctamente', () => {
    const id = insertCategory({ name: 'Alimentos' })
    const row = db.prepare('SELECT * FROM categories WHERE id = ?').get(id)
    expect(row.name).toBe('Alimentos')
    expect(row.parent_id).toBeNull()
  })

  it('crea una subcategoría con parent_id válido', () => {
    const parentId = insertCategory({ name: 'Alimentos' })
    const childId = insertCategory({ name: 'Lácteos', parent_id: parentId })

    const child = db.prepare('SELECT * FROM categories WHERE id = ?').get(childId)
    expect(child.parent_id).toBe(parentId)
  })

  it('guarda el color e ícono correctamente', () => {
    const id = insertCategory({ name: 'Bebidas', color: '#ef4444', icon: '🍎' })
    const row = db.prepare('SELECT * FROM categories WHERE id = ?').get(id)
    expect(row.color).toBe('#ef4444')
    expect(row.icon).toBe('🍎')
  })
})

// ─── Lectura en formato árbol ─────────────────────────────────────────────────

describe('Lectura en formato árbol', () => {
  it('retorna el árbol con subcategorías anidadas correctamente', () => {
    const parentId = insertCategory({ name: 'Alimentos' })
    insertCategory({ name: 'Lácteos', parent_id: parentId })
    insertCategory({ name: 'Carnes', parent_id: parentId })

    const rows = db.prepare('SELECT id, name, parent_id, color, icon FROM categories').all()
    const tree = buildCategoryTree(rows)

    expect(tree).toHaveLength(1)
    expect(tree[0].name).toBe('Alimentos')
    expect(tree[0].children).toHaveLength(2)
  })

  it('categorías sin padre aparecen como raíces', () => {
    insertCategory({ name: 'Cat A' })
    insertCategory({ name: 'Cat B' })

    const rows = db.prepare('SELECT id, name, parent_id FROM categories').all()
    const tree = buildCategoryTree(rows)

    expect(tree).toHaveLength(2)
  })
})

// ─── Validación de borrado ────────────────────────────────────────────────────

describe('Validación de borrado', () => {
  it('no permite borrar una categoría que tiene subcategorías', () => {
    const parentId = insertCategory({ name: 'Padre' })
    insertCategory({ name: 'Hijo', parent_id: parentId })

    // Replica la lógica del handler de borrado
    const childCount = db
      .prepare('SELECT COUNT(*) as total FROM categories WHERE parent_id = ?')
      .get(parentId)

    expect(childCount.total).toBeGreaterThan(0)
  })

  it('permite borrar una categoría sin hijos ni productos', () => {
    const id = insertCategory({ name: 'Sin hijos' })

    const childCount = db
      .prepare('SELECT COUNT(*) as total FROM categories WHERE parent_id = ?')
      .get(id)
    const productCount = db
      .prepare('SELECT COUNT(*) as total FROM products WHERE category_id = ?')
      .get(id)

    // Ambos deben ser 0 para que el borrado sea permitido
    expect(childCount.total).toBe(0)
    expect(productCount.total).toBe(0)

    // Ejecuta el borrado y verifica que ya no existe
    db.prepare('DELETE FROM categories WHERE id = ?').run(id)
    const deleted = db.prepare('SELECT id FROM categories WHERE id = ?').get(id)
    expect(deleted).toBeUndefined()
  })

  it('no permite borrar una categoría que tiene productos asociados', () => {
    // Inserta una categoría y un usuario mínimo para poder crear un producto
    const catId = insertCategory({ name: 'Con productos' })

    // Inserta un producto asociado a la categoría
    db.prepare(
      `
      INSERT INTO products (id, category_id, name, unit_type, price_usd, stock)
      VALUES (?, ?, ?, ?, ?, ?)
    `
    ).run(uuidv4(), catId, 'Producto Test', 'unit', 1.0, 10)

    const productCount = db
      .prepare('SELECT COUNT(*) as total FROM products WHERE category_id = ?')
      .get(catId)

    expect(productCount.total).toBeGreaterThan(0)
  })
})
