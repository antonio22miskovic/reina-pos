import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { v4 as uuidv4 } from 'uuid'
import { DatabaseManager } from '../../../src/main/db/databaseManager'
import { buildCategoryTree } from '../../../src/main/ipc/categoryHandlers'

/**
 * Tests de la Tarea 5I: paginación de raíces del árbol de categorías.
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
  // Limpia categorías antes de cada test
  db.prepare('DELETE FROM categories').run()
})

// ─── Utilidad: inserta una categoría ─────────────────────────────────────────

function insertCategory({ name, parent_id = null, color = '#6366f1', icon = '📦' } = {}) {
  const id = uuidv4()
  db.prepare(
    `
    INSERT INTO categories (id, name, description, parent_id, color, icon, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `
  ).run(id, name, null, parent_id, color, icon, new Date().toISOString())
  return id
}

/**
 * Replica la lógica del handler get-categories con paginación de raíces.
 */
function getCategories(db, { page = 1, pageSize = null, search = null } = {}) {
  // Modo búsqueda
  if (search) {
    const searchTerm = `%${search.trim()}%`
    const matchingRows = db
      .prepare(
        `
      SELECT id, name, description, parent_id, color, icon, updated_at
      FROM categories WHERE name LIKE ? COLLATE NOCASE ORDER BY parent_id ASC, name ASC
    `
      )
      .all(searchTerm)

    const allIds = new Set(matchingRows.map((r) => r.id))
    for (const row of [...matchingRows]) {
      let currentId = row.parent_id
      while (currentId && !allIds.has(currentId)) {
        const ancestor = db
          .prepare(
            'SELECT id, name, description, parent_id, color, icon, updated_at FROM categories WHERE id = ?'
          )
          .get(currentId)
        if (!ancestor) break
        allIds.add(ancestor.id)
        matchingRows.push(ancestor)
        currentId = ancestor.parent_id
      }
    }
    const uniqueRows = [...new Map(matchingRows.map((r) => [r.id, r])).values()]
    return {
      data: buildCategoryTree(uniqueRows),
      meta: { totalCount: uniqueRows.filter((r) => !r.parent_id).length, isSearch: true }
    }
  }

  // Modo paginado
  const totalRoots = db
    .prepare('SELECT COUNT(*) as total FROM categories WHERE parent_id IS NULL')
    .get().total

  let rootIds
  if (pageSize) {
    const offset = (page - 1) * pageSize
    rootIds = db
      .prepare(
        'SELECT id FROM categories WHERE parent_id IS NULL ORDER BY name ASC LIMIT ? OFFSET ?'
      )
      .all(pageSize, offset)
      .map((r) => r.id)
  } else {
    rootIds = db
      .prepare('SELECT id FROM categories WHERE parent_id IS NULL ORDER BY name ASC')
      .all()
      .map((r) => r.id)
  }

  if (rootIds.length === 0) {
    return {
      data: [],
      meta: {
        totalCount: totalRoots,
        page,
        pageSize: pageSize ?? 0,
        totalPages: pageSize ? Math.ceil(totalRoots / pageSize) : 1
      }
    }
  }

  const placeholders = rootIds.map(() => '?').join(',')
  const allRows = db
    .prepare(
      `
    WITH RECURSIVE descendants AS (
      SELECT id, name, description, parent_id, color, icon, updated_at FROM categories WHERE id IN (${placeholders})
      UNION ALL
      SELECT c.id, c.name, c.description, c.parent_id, c.color, c.icon, c.updated_at
      FROM categories c INNER JOIN descendants d ON c.parent_id = d.id
    )
    SELECT * FROM descendants ORDER BY parent_id ASC, name ASC
  `
    )
    .all(...rootIds)

  return {
    data: buildCategoryTree(allRows),
    meta: {
      totalCount: totalRoots,
      page,
      pageSize: pageSize ?? totalRoots,
      totalPages: pageSize ? Math.ceil(totalRoots / pageSize) : 1
    }
  }
}

// ─── Paginación de raíces ─────────────────────────────────────────────────────

describe('Paginación de categorías raíz', () => {
  it('retorna el subconjunto correcto de raíces en la página 1', () => {
    // Inserta 15 categorías raíz
    for (let i = 1; i <= 15; i++) {
      insertCategory({ name: `Categoria ${String(i).padStart(2, '0')}` })
    }

    const result = getCategories(db, { page: 1, pageSize: 5 })

    expect(result.data).toHaveLength(5)
    expect(result.meta.totalCount).toBe(15)
    expect(result.meta.totalPages).toBe(3)
    // Verifica que son las primeras 5 en orden alfabético
    expect(result.data[0].name).toBe('Categoria 01')
    expect(result.data[4].name).toBe('Categoria 05')
  })

  it('la página 2 muestra las siguientes raíces sin solapamiento con página 1', () => {
    for (let i = 1; i <= 12; i++) {
      insertCategory({ name: `Root ${String(i).padStart(2, '0')}` })
    }

    const page1 = getCategories(db, { page: 1, pageSize: 5 })
    const page2 = getCategories(db, { page: 2, pageSize: 5 })

    const ids1 = new Set(page1.data.map((c) => c.id))
    const ids2 = new Set(page2.data.map((c) => c.id))

    // No debe haber solapamiento entre páginas
    expect([...ids1].some((id) => ids2.has(id))).toBe(false)
    expect(page2.data).toHaveLength(5)
  })

  it('el árbol no se rompe: cada hijo sigue vinculado a su padre correcto', () => {
    // Crea 3 raíces, cada una con 2 hijos
    for (let i = 1; i <= 3; i++) {
      const rootId = insertCategory({ name: `Raiz ${i}` })
      insertCategory({ name: `Hijo ${i}A`, parent_id: rootId })
      insertCategory({ name: `Hijo ${i}B`, parent_id: rootId })
    }

    const result = getCategories(db, { page: 1, pageSize: 2 })

    // Página 1 tiene 2 raíces, cada una con sus 2 hijos
    expect(result.data).toHaveLength(2)
    expect(result.data[0].children).toHaveLength(2)
    expect(result.data[1].children).toHaveLength(2)

    // Verifica que los hijos pertenecen al padre correcto
    const root1 = result.data[0]
    expect(root1.children.every((c) => c.parent_id === root1.id)).toBe(true)
  })

  it('la página 2 incluye los hijos de las raíces de esa página', () => {
    // Crea 4 raíces, las últimas 2 tienen hijos
    insertCategory({ name: 'Raiz A' })
    insertCategory({ name: 'Raiz B' })
    const rootC = insertCategory({ name: 'Raiz C' })
    const rootD = insertCategory({ name: 'Raiz D' })
    insertCategory({ name: 'Hijo C1', parent_id: rootC })
    insertCategory({ name: 'Hijo D1', parent_id: rootD })
    insertCategory({ name: 'Hijo D2', parent_id: rootD })

    const page2 = getCategories(db, { page: 2, pageSize: 2 })

    // Página 2 tiene Raiz C y Raiz D con sus hijos
    expect(page2.data).toHaveLength(2)
    const raizC = page2.data.find((c) => c.name === 'Raiz C')
    const raizD = page2.data.find((c) => c.name === 'Raiz D')
    expect(raizC?.children).toHaveLength(1)
    expect(raizD?.children).toHaveLength(2)
  })

  it('totalCount refleja solo las raíces, no el total de categorías', () => {
    const root1 = insertCategory({ name: 'Raiz 1' })
    const root2 = insertCategory({ name: 'Raiz 2' })
    insertCategory({ name: 'Hijo 1', parent_id: root1 })
    insertCategory({ name: 'Hijo 2', parent_id: root2 })
    insertCategory({ name: 'Nieto 1', parent_id: root1 })

    const result = getCategories(db, { pageSize: 10 })

    // 5 categorías en total, pero solo 2 son raíces
    expect(result.meta.totalCount).toBe(2)
  })

  it('sin paginación retorna todas las raíces con sus descendientes', () => {
    for (let i = 1; i <= 5; i++) {
      const rootId = insertCategory({ name: `Cat ${i}` })
      insertCategory({ name: `Sub ${i}`, parent_id: rootId })
    }

    const result = getCategories(db)

    expect(result.data).toHaveLength(5)
    expect(result.data.every((c) => c.children.length === 1)).toBe(true)
  })
})

// ─── Búsqueda con camino completo ─────────────────────────────────────────────

describe('Búsqueda con camino desde la raíz', () => {
  it('al buscar un hijo, incluye su padre en los resultados', () => {
    const rootId = insertCategory({ name: 'Alimentos' })
    insertCategory({ name: 'Lacteos', parent_id: rootId })
    insertCategory({ name: 'Carnes', parent_id: rootId })

    const result = getCategories(db, { search: 'Lacteos' })

    // Debe retornar el árbol con Alimentos como raíz y Lacteos como hijo
    expect(result.data).toHaveLength(1)
    expect(result.data[0].name).toBe('Alimentos')
    expect(result.data[0].children.some((c) => c.name === 'Lacteos')).toBe(true)
  })

  it('la búsqueda es case-insensitive', () => {
    insertCategory({ name: 'Bebidas' })

    const result = getCategories(db, { search: 'bebidas' })

    expect(result.data).toHaveLength(1)
    expect(result.data[0].name).toBe('Bebidas')
  })

  it('la búsqueda ignora la paginación y retorna todas las coincidencias', () => {
    // Crea 20 categorías con el mismo prefijo
    for (let i = 1; i <= 20; i++) {
      insertCategory({ name: `Producto ${i}` })
    }

    // Con pageSize=5 y búsqueda, debe retornar todas las 20 coincidencias
    const result = getCategories(db, { search: 'Producto', pageSize: 5 })

    expect(result.data.length).toBeGreaterThan(5)
    expect(result.meta.isSearch).toBe(true)
  })
})
