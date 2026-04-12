import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { v4 as uuidv4 } from 'uuid'
import { DatabaseManager } from '../../../src/main/db/databaseManager'

/**
 * Tests de la Tarea 5G: paginación server-side, filtros y quick-stock.
 * Usan DB en memoria para aislar el estado entre ejecuciones.
 */

let manager
let db
let TEST_USER_ID
let TEST_CATEGORY_ID
let TEST_CATEGORY_ID_2

beforeAll(() => {
  manager = new DatabaseManager()
  manager.connect(':memory:')
  db = manager.getDb()

  TEST_USER_ID = uuidv4()
  TEST_CATEGORY_ID = uuidv4()
  TEST_CATEGORY_ID_2 = uuidv4()

  db.prepare('INSERT INTO users (id, username, password_hash, role) VALUES (?, ?, ?, ?)').run(
    TEST_USER_ID,
    'admin_test',
    'hash',
    'admin'
  )

  db.prepare(
    `INSERT INTO categories (id, name, description, parent_id, color, icon, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(TEST_CATEGORY_ID, 'Viveres', null, null, '#6366f1', '📦', new Date().toISOString())

  db.prepare(
    `INSERT INTO categories (id, name, description, parent_id, color, icon, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(TEST_CATEGORY_ID_2, 'Bebidas', null, null, '#3b82f6', '🥤', new Date().toISOString())
})

afterAll(() => {
  manager.close()
})

beforeEach(() => {
  db.prepare('DELETE FROM inventory_movements').run()
  db.prepare('DELETE FROM products').run()
})

// ─── Utilidad: inserta un producto de prueba ──────────────────────────────────

function insertProduct({
  name,
  price_usd = 1.0,
  stock = 10,
  min_stock = 5,
  category_id = null,
  is_combo = 0
} = {}) {
  const id = uuidv4()
  db.prepare(
    `
    INSERT INTO products (id, category_id, name, unit_type, price_usd, stock, min_stock, status, is_combo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `
  ).run(
    id,
    category_id ?? TEST_CATEGORY_ID,
    name,
    'unit',
    price_usd,
    stock,
    min_stock,
    'active',
    is_combo
  )
  return id
}

/**
 * Replica la lógica de get-products con paginación y filtros.
 */
function getProducts(db, { page = 1, pageSize = null, filters = {} } = {}) {
  const conditions = []
  const params = []

  if (filters.name) {
    conditions.push('(p.name LIKE ? OR p.barcode LIKE ?)')
    params.push(`%${filters.name}%`, `%${filters.name}%`)
  }
  if (filters.category_id) {
    conditions.push('p.category_id = ?')
    params.push(filters.category_id)
  }
  if (typeof filters.price_min === 'number' && isFinite(filters.price_min)) {
    conditions.push('p.price_usd >= ?')
    params.push(filters.price_min)
  }
  if (typeof filters.price_max === 'number' && isFinite(filters.price_max)) {
    conditions.push('p.price_usd <= ?')
    params.push(filters.price_max)
  }
  if (filters.low_stock) {
    conditions.push('(p.is_combo = 0 AND p.stock <= p.min_stock)')
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''
  const baseQuery = `FROM products p LEFT JOIN categories c ON c.id = p.category_id ${whereClause}`

  const totalCount = db.prepare(`SELECT COUNT(*) as total ${baseQuery}`).get(...params).total

  let dataQuery = `SELECT p.id, p.name, p.price_usd, p.stock, p.min_stock, p.is_combo,
    CASE WHEN p.is_combo=0 AND p.stock<=p.min_stock THEN 1 ELSE 0 END AS is_low_stock
    ${baseQuery} ORDER BY p.name ASC`

  let rows
  if (pageSize) {
    const offset = (page - 1) * pageSize
    rows = db.prepare(dataQuery + ' LIMIT ? OFFSET ?').all(...params, pageSize, offset)
  } else {
    rows = db.prepare(dataQuery).all(...params)
  }

  return {
    data: rows,
    meta: {
      totalCount,
      page,
      pageSize: pageSize ?? totalCount,
      totalPages: pageSize ? Math.ceil(totalCount / pageSize) : 1
    }
  }
}

/**
 * Replica la lógica de quick-update-stock.
 */
function quickUpdateStock(db, { productId, newStock, userId, notes = 'Ajuste rapido' }) {
  const product = db.prepare('SELECT id, stock, is_combo FROM products WHERE id = ?').get(productId)
  if (!product) return { success: false, error: 'El producto no existe.' }
  if (product.is_combo) return { success: false, error: 'Los combos no tienen stock propio.' }
  if (newStock < 0) return { success: false, error: 'El stock no puede ser negativo.' }

  const delta = newStock - product.stock
  if (delta === 0) return { success: true, data: { newStock } }

  const now = new Date().toISOString()
  const movementId = uuidv4()

  const update = db.transaction(() => {
    db.prepare('UPDATE products SET stock = ? WHERE id = ?').run(newStock, productId)
    db.prepare(
      `INSERT INTO inventory_movements (id, product_id, user_id, type, quantity, notes, created_at)
      VALUES (?, ?, ?, 'correction', ?, ?, ?)`
    ).run(movementId, productId, userId, delta, notes, now)
  })
  update()
  return { success: true, data: { movementId, previousStock: product.stock, newStock, delta } }
}

// ─── Paginación ───────────────────────────────────────────────────────────────

describe('Paginación server-side', () => {
  it('retorna el subconjunto correcto con LIMIT y OFFSET (página 1)', () => {
    // Inserta 10 productos con nombres ordenados
    for (let i = 1; i <= 10; i++) {
      insertProduct({ name: `Producto ${String(i).padStart(2, '0')}` })
    }

    const result = getProducts(db, { page: 1, pageSize: 3 })

    expect(result.data).toHaveLength(3)
    expect(result.meta.totalCount).toBe(10)
    expect(result.meta.totalPages).toBe(4)
    expect(result.data[0].name).toBe('Producto 01')
  })

  it('retorna el subconjunto correcto en la página 2', () => {
    for (let i = 1; i <= 10; i++) {
      insertProduct({ name: `Prod ${String(i).padStart(2, '0')}` })
    }

    const result = getProducts(db, { page: 2, pageSize: 3 })

    expect(result.data).toHaveLength(3)
    expect(result.data[0].name).toBe('Prod 04')
  })

  it('la última página puede tener menos registros que pageSize', () => {
    for (let i = 1; i <= 7; i++) {
      insertProduct({ name: `Item ${String(i).padStart(2, '0')}` })
    }

    const result = getProducts(db, { page: 3, pageSize: 3 })

    // 7 items / 3 por página = 3 páginas, la última tiene 1
    expect(result.data).toHaveLength(1)
    expect(result.meta.totalPages).toBe(3)
  })

  it('sin paginación retorna todos los registros', () => {
    for (let i = 1; i <= 15; i++) {
      insertProduct({ name: `All ${i}` })
    }

    const result = getProducts(db)

    expect(result.data).toHaveLength(15)
    expect(result.meta.totalCount).toBe(15)
    expect(result.meta.totalPages).toBe(1)
  })

  it('totalCount refleja los filtros aplicados (no el total global)', () => {
    insertProduct({ name: 'Harina PAN', price_usd: 1.5 })
    insertProduct({ name: 'Arroz Diana', price_usd: 2.0 })
    insertProduct({ name: 'Aceite Mazeite', price_usd: 5.0 })

    // Filtra por precio máximo 2.0 → solo 2 productos
    const result = getProducts(db, { pageSize: 10, filters: { price_max: 2.0 } })

    expect(result.meta.totalCount).toBe(2)
    expect(result.data).toHaveLength(2)
  })
})

// ─── Filtros ──────────────────────────────────────────────────────────────────

describe('Filtros de productos', () => {
  it('búsqueda por nombre es case-insensitive', () => {
    insertProduct({ name: 'Harina PAN 1kg' })
    insertProduct({ name: 'Arroz Diana' })

    const result = getProducts(db, { filters: { name: 'harina' } })

    expect(result.data).toHaveLength(1)
    expect(result.data[0].name).toBe('Harina PAN 1kg')
  })

  it('búsqueda por nombre con mayúsculas también funciona', () => {
    insertProduct({ name: 'Leche Completa' })
    insertProduct({ name: 'Mantequilla' })

    const result = getProducts(db, { filters: { name: 'LECHE' } })

    expect(result.data).toHaveLength(1)
    expect(result.data[0].name).toBe('Leche Completa')
  })

  it('filtro de precio excluye productos fuera del rango', () => {
    insertProduct({ name: 'Barato', price_usd: 0.5 })
    insertProduct({ name: 'Medio', price_usd: 2.0 })
    insertProduct({ name: 'Caro', price_usd: 10.0 })

    const result = getProducts(db, { filters: { price_min: 1.0, price_max: 5.0 } })

    expect(result.data).toHaveLength(1)
    expect(result.data[0].name).toBe('Medio')
  })

  it('filtro price_min incluye el valor exacto (>=)', () => {
    insertProduct({ name: 'Exacto', price_usd: 3.0 })
    insertProduct({ name: 'Menor', price_usd: 2.99 })

    const result = getProducts(db, { filters: { price_min: 3.0 } })

    expect(result.data.some((p) => p.name === 'Exacto')).toBe(true)
    expect(result.data.some((p) => p.name === 'Menor')).toBe(false)
  })

  it('filtro por categoría retorna solo productos de esa categoría', () => {
    insertProduct({ name: 'Prod Viveres', category_id: TEST_CATEGORY_ID })
    insertProduct({ name: 'Prod Bebidas', category_id: TEST_CATEGORY_ID_2 })

    const result = getProducts(db, { filters: { category_id: TEST_CATEGORY_ID_2 } })

    expect(result.data).toHaveLength(1)
    expect(result.data[0].name).toBe('Prod Bebidas')
  })

  it('filtro low_stock retorna solo productos con stock <= min_stock', () => {
    insertProduct({ name: 'Stock OK', stock: 10, min_stock: 5 })
    insertProduct({ name: 'Stock Bajo', stock: 3, min_stock: 5 })
    insertProduct({ name: 'Agotado', stock: 0, min_stock: 5 })

    const result = getProducts(db, { filters: { low_stock: true } })

    expect(result.data).toHaveLength(2)
    expect(result.data.every((p) => p.is_low_stock === 1)).toBe(true)
  })

  it('filtros combinados: nombre + precio', () => {
    insertProduct({ name: 'Harina Barata', price_usd: 1.0 })
    insertProduct({ name: 'Harina Cara', price_usd: 5.0 })
    insertProduct({ name: 'Arroz Barato', price_usd: 1.0 })

    const result = getProducts(db, { filters: { name: 'harina', price_max: 2.0 } })

    expect(result.data).toHaveLength(1)
    expect(result.data[0].name).toBe('Harina Barata')
  })
})

// ─── Quick Update Stock ───────────────────────────────────────────────────────

describe('Quick Update Stock', () => {
  it('actualiza el stock y crea un movimiento de corrección', () => {
    const productId = insertProduct({ name: 'Producto Quick', stock: 10 })

    const result = quickUpdateStock(db, { productId, newStock: 15, userId: TEST_USER_ID })

    expect(result.success).toBe(true)
    expect(result.data.newStock).toBe(15)
    expect(result.data.delta).toBe(5)

    // Verifica que el stock se actualizó
    const product = db.prepare('SELECT stock FROM products WHERE id = ?').get(productId)
    expect(product.stock).toBe(15)

    // Verifica que se creó el movimiento de inventario
    const movement = db
      .prepare('SELECT * FROM inventory_movements WHERE id = ?')
      .get(result.data.movementId)
    expect(movement).toBeDefined()
    expect(movement.type).toBe('correction')
    expect(movement.quantity).toBe(5)
    expect(movement.user_id).toBe(TEST_USER_ID)
  })

  it('el delta es negativo cuando se reduce el stock', () => {
    const productId = insertProduct({ name: 'Reducir Stock', stock: 20 })

    const result = quickUpdateStock(db, { productId, newStock: 12, userId: TEST_USER_ID })

    expect(result.data.delta).toBe(-8)
    const movement = db
      .prepare('SELECT quantity FROM inventory_movements WHERE id = ?')
      .get(result.data.movementId)
    expect(movement.quantity).toBe(-8)
  })

  it('no crea movimiento si el stock no cambia', () => {
    const productId = insertProduct({ name: 'Sin Cambio', stock: 10 })

    const result = quickUpdateStock(db, { productId, newStock: 10, userId: TEST_USER_ID })

    expect(result.success).toBe(true)
    const count = db
      .prepare('SELECT COUNT(*) as total FROM inventory_movements WHERE product_id = ?')
      .get(productId)
    expect(count.total).toBe(0)
  })

  it('bloquea la actualización de combos', () => {
    const comboId = insertProduct({ name: 'Combo Test', stock: 0, is_combo: 1 })

    const result = quickUpdateStock(db, { productId: comboId, newStock: 5, userId: TEST_USER_ID })

    expect(result.success).toBe(false)
    expect(result.error).toContain('combo')
  })
})

// ─── BCV Rate History — límite por defecto ────────────────────────────────────

describe('BCV Rate History — límite por defecto', () => {
  it('retorna máximo 10 registros por defecto', () => {
    // Inserta un usuario para la FK de exchange_rates_history
    const now = new Date().toISOString()

    // Inserta 15 registros de tasas
    for (let i = 1; i <= 15; i++) {
      db.prepare(
        'INSERT INTO exchange_rates_history (id, rate, user_id, created_at) VALUES (?, ?, ?, ?)'
      ).run(uuidv4(), 30 + i, TEST_USER_ID, new Date(Date.now() + i * 1000).toISOString())
    }

    // Replica la lógica del handler con límite por defecto (10)
    const rows = db
      .prepare(
        `
      SELECT erh.id, erh.rate, erh.created_at AS createdAt
      FROM exchange_rates_history erh
      ORDER BY erh.created_at DESC
      LIMIT 10
    `
      )
      .all()

    expect(rows).toHaveLength(10)
    // Verifica que retorna los más recientes primero
    expect(rows[0].rate).toBe(45) // 30 + 15 = 45 (el más reciente)
  })

  it('retorna menos de 10 si hay menos registros', () => {
    db.prepare('DELETE FROM exchange_rates_history').run()

    for (let i = 1; i <= 4; i++) {
      db.prepare(
        'INSERT INTO exchange_rates_history (id, rate, user_id, created_at) VALUES (?, ?, ?, ?)'
      ).run(uuidv4(), 30 + i, TEST_USER_ID, new Date().toISOString())
    }

    const rows = db
      .prepare('SELECT id FROM exchange_rates_history ORDER BY created_at DESC LIMIT 10')
      .all()
    expect(rows).toHaveLength(4)
  })
})
