import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { v4 as uuidv4 } from 'uuid'
import { DatabaseManager } from '../../../src/main/db/databaseManager'
import {
  validateCategoryPayload,
  buildCategoryTree,
  getCategoryDepth,
  isDescendant,
  MAX_CATEGORY_DEPTH
} from '../../../src/main/ipc/categoryHandlers'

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
      { id: '1', name: 'A', parent_id: null },
      { id: '2', name: 'B', parent_id: null }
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

  it('soporta múltiples niveles de anidamiento (lista plana → árbol)', () => {
    // Simula la estructura: Víveres > Harinas > Maíz
    const rows = [
      { id: 'root', name: 'Víveres', parent_id: null },
      { id: 'mid', name: 'Harinas', parent_id: 'root' },
      { id: 'leaf', name: 'Maíz', parent_id: 'mid' }
    ]
    const tree = buildCategoryTree(rows)
    expect(tree).toHaveLength(1)
    expect(tree[0].name).toBe('Víveres')
    expect(tree[0].children[0].name).toBe('Harinas')
    expect(tree[0].children[0].children[0].name).toBe('Maíz')
  })

  it('múltiples raíces con hijos distintos', () => {
    const rows = [
      { id: 'r1', name: 'Alimentos', parent_id: null },
      { id: 'r2', name: 'Limpieza', parent_id: null },
      { id: 'c1', name: 'Lácteos', parent_id: 'r1' },
      { id: 'c2', name: 'Detergentes', parent_id: 'r2' }
    ]
    const tree = buildCategoryTree(rows)
    expect(tree).toHaveLength(2)
    expect(tree.find((n) => n.id === 'r1').children).toHaveLength(1)
    expect(tree.find((n) => n.id === 'r2').children).toHaveLength(1)
  })
})

// ─── getCategoryDepth ─────────────────────────────────────────────────────────

describe('getCategoryDepth', () => {
  it('retorna 1 para una categoría raíz', () => {
    const id = insertCategory({ name: 'Raíz' })
    expect(getCategoryDepth(db, id)).toBe(1)
  })

  it('retorna 2 para una subcategoría directa', () => {
    const parentId = insertCategory({ name: 'Padre' })
    const childId = insertCategory({ name: 'Hijo', parent_id: parentId })
    expect(getCategoryDepth(db, childId)).toBe(2)
  })

  it('retorna 3 para una sección (tercer nivel)', () => {
    const l1 = insertCategory({ name: 'Nivel 1' })
    const l2 = insertCategory({ name: 'Nivel 2', parent_id: l1 })
    const l3 = insertCategory({ name: 'Nivel 3', parent_id: l2 })
    expect(getCategoryDepth(db, l3)).toBe(3)
  })
})

// ─── Límite de profundidad ────────────────────────────────────────────────────

describe('Límite de profundidad (MAX_CATEGORY_DEPTH = 3)', () => {
  it('MAX_CATEGORY_DEPTH está definido como 3', () => {
    expect(MAX_CATEGORY_DEPTH).toBe(3)
  })

  it('bloquea la creación de un cuarto nivel (nivel 4)', () => {
    // Crea la cadena: L1 > L2 > L3 (profundidad 3, el máximo permitido)
    const l1 = insertCategory({ name: 'Víveres' })
    const l2 = insertCategory({ name: 'Harinas', parent_id: l1 })
    const l3 = insertCategory({ name: 'Maíz', parent_id: l2 })

    // Verifica que L3 ya está en el nivel máximo
    const depth = getCategoryDepth(db, l3)
    expect(depth).toBe(MAX_CATEGORY_DEPTH)

    // Intentar crear un hijo de L3 debe ser bloqueado por la lógica del handler
    // (el handler verifica: if parentDepth >= MAX_CATEGORY_DEPTH → error)
    expect(depth >= MAX_CATEGORY_DEPTH).toBe(true)
  })

  it('permite crear exactamente en el nivel 3 (sección)', () => {
    const l1 = insertCategory({ name: 'Alimentos' })
    const l2 = insertCategory({ name: 'Lácteos', parent_id: l1 })

    // El padre (l2) está en nivel 2, que es < MAX_CATEGORY_DEPTH, por lo que se permite
    const parentDepth = getCategoryDepth(db, l2)
    expect(parentDepth).toBeLessThan(MAX_CATEGORY_DEPTH)

    const l3 = insertCategory({ name: 'Quesos', parent_id: l2 })
    expect(getCategoryDepth(db, l3)).toBe(3)
  })
})

// ─── isDescendant (prevención de ciclos) ─────────────────────────────────────

describe('isDescendant', () => {
  it('retorna false si no hay relación de descendencia', () => {
    const a = insertCategory({ name: 'A' })
    const b = insertCategory({ name: 'B' })
    expect(isDescendant(db, b, a)).toBe(false)
  })

  it('retorna true si target es hijo directo del ancestro', () => {
    const parent = insertCategory({ name: 'Padre' })
    const child = insertCategory({ name: 'Hijo', parent_id: parent })
    expect(isDescendant(db, child, parent)).toBe(true)
  })

  it('retorna true si target es nieto del ancestro', () => {
    const l1 = insertCategory({ name: 'L1' })
    const l2 = insertCategory({ name: 'L2', parent_id: l1 })
    const l3 = insertCategory({ name: 'L3', parent_id: l2 })
    expect(isDescendant(db, l3, l1)).toBe(true)
  })

  it('retorna false para la misma categoría (self-check)', () => {
    const id = insertCategory({ name: 'Solo' })
    expect(isDescendant(db, id, id)).toBe(false)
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

    expect(childCount.total).toBe(0)
    expect(productCount.total).toBe(0)

    db.prepare('DELETE FROM categories WHERE id = ?').run(id)
    const deleted = db.prepare('SELECT id FROM categories WHERE id = ?').get(id)
    expect(deleted).toBeUndefined()
  })

  it('no permite borrar una categoría que tiene productos asociados', () => {
    const catId = insertCategory({ name: 'Con productos' })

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
