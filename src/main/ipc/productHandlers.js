import { ipcMain } from 'electron'
import { v4 as uuidv4 } from 'uuid'
import { databaseManager } from '../db/databaseManager'

const VALID_UNIT_TYPES = ['unit', 'kg', 'lt']
const VALID_STATUSES = ['active', 'inactive']

/**
 * Registra todos los handlers IPC para la gestión de productos.
 * Debe llamarse una sola vez desde el proceso principal.
 */
export function registerProductHandlers() {
  // -------------------------------------------------------------------------
  // inventory:save-product
  // Crea un producto nuevo o actualiza uno existente (upsert por id).
  // -------------------------------------------------------------------------
  ipcMain.handle('inventory:save-product', (_event, payload) => {
    const validationError = validateProductPayload(payload)
    if (validationError) return { success: false, error: validationError }

    try {
      const db = databaseManager.getDb()

      const category = db.prepare('SELECT id FROM categories WHERE id = ?').get(payload.category_id)
      if (!category) return { success: false, error: 'La categoría seleccionada no existe.' }

      const isUpdate = Boolean(payload.id)

      if (isUpdate) {
        const existing = db.prepare('SELECT id FROM products WHERE id = ?').get(payload.id)
        if (!existing) return { success: false, error: 'El producto no existe.' }

        if (payload.barcode) {
          const duplicate = db
            .prepare('SELECT id FROM products WHERE barcode = ? AND id != ?')
            .get(payload.barcode.trim(), payload.id)
          if (duplicate) return { success: false, error: 'El código de barras ya está en uso.' }
        }

        db.prepare(
          `
          UPDATE products
          SET category_id = @category_id,
              barcode     = @barcode,
              name        = @name,
              description = @description,
              unit_type   = @unit_type,
              price_usd   = @price_usd,
              stock       = @stock,
              min_stock   = @min_stock,
              status      = @status
          WHERE id = @id
        `
        ).run({
          id: payload.id,
          category_id: payload.category_id,
          barcode: payload.barcode?.trim() ?? null,
          name: payload.name.trim(),
          description: payload.description?.trim() ?? null,
          unit_type: payload.unit_type,
          price_usd: payload.price_usd,
          stock: payload.stock,
          min_stock: payload.min_stock ?? 5,
          status: payload.status ?? 'active'
        })

        return { success: true, data: { id: payload.id } }
      }

      // Creación: verifica unicidad del barcode en toda la tabla
      if (payload.barcode) {
        const duplicate = db
          .prepare('SELECT id FROM products WHERE barcode = ?')
          .get(payload.barcode.trim())
        if (duplicate) return { success: false, error: 'El código de barras ya está en uso.' }
      }

      const id = uuidv4()

      db.prepare(
        `
        INSERT INTO products
          (id, category_id, barcode, name, description, unit_type,
           price_usd, stock, min_stock, status)
        VALUES
          (@id, @category_id, @barcode, @name, @description, @unit_type,
           @price_usd, @stock, @min_stock, @status)
      `
      ).run({
        id,
        category_id: payload.category_id,
        barcode: payload.barcode?.trim() ?? null,
        name: payload.name.trim(),
        description: payload.description?.trim() ?? null,
        unit_type: payload.unit_type,
        price_usd: payload.price_usd,
        stock: payload.stock,
        min_stock: payload.min_stock ?? 5,
        status: payload.status ?? 'active'
      })

      return { success: true, data: { id } }
    } catch (error) {
      console.error('[inventory:save-product] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // inventory:get-products
  // Retorna todos los productos con JOIN a categories y campo is_low_stock.
  // -------------------------------------------------------------------------
  ipcMain.handle('inventory:get-products', () => {
    try {
      const db = databaseManager.getDb()

      const rows = db
        .prepare(
          `
        SELECT
          p.id,
          p.category_id,
          c.name        AS category_name,
          p.barcode,
          p.name,
          p.description,
          p.unit_type,
          p.price_usd,
          p.stock,
          p.min_stock,
          p.status,
          CASE WHEN p.stock <= p.min_stock THEN 1 ELSE 0 END AS is_low_stock
        FROM products p
        LEFT JOIN categories c ON c.id = p.category_id
        ORDER BY p.name ASC
      `
        )
        .all()

      return { success: true, data: rows }
    } catch (error) {
      console.error('[inventory:get-products] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // inventory:get-product-by-barcode
  // Busca un producto por su código de barras exacto.
  // Usado para validación de duplicados en tiempo real en el formulario.
  // -------------------------------------------------------------------------
  ipcMain.handle('inventory:get-product-by-barcode', (_event, payload) => {
    if (!payload || typeof payload.barcode !== 'string' || !payload.barcode.trim()) {
      return { success: false, error: 'El barcode es requerido.' }
    }

    try {
      const db = databaseManager.getDb()

      const product = db
        .prepare(
          `
        SELECT p.id, p.name, p.barcode, p.category_id, p.unit_type,
               p.price_usd, p.stock, p.min_stock, p.status, p.description,
               c.name AS category_name
        FROM products p
        LEFT JOIN categories c ON c.id = p.category_id
        WHERE p.barcode = ?
      `
        )
        .get(payload.barcode.trim())

      return { success: true, data: product ?? null }
    } catch (error) {
      console.error('[inventory:get-product-by-barcode] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // inventory:delete-product
  // Solo permite borrar si el stock es 0 (medida de seguridad de inventario).
  // -------------------------------------------------------------------------
  ipcMain.handle('inventory:delete-product', (_event, payload) => {
    if (!payload || typeof payload.id !== 'string' || payload.id.trim().length === 0) {
      return { success: false, error: 'El id del producto es requerido.' }
    }

    try {
      const db = databaseManager.getDb()

      const product = db
        .prepare('SELECT id, name, stock FROM products WHERE id = ?')
        .get(payload.id)
      if (!product) return { success: false, error: 'El producto no existe.' }

      if (product.stock > 0) {
        return {
          success: false,
          error: `No se puede eliminar "${product.name}": tiene ${product.stock} unidades en stock.`
        }
      }

      db.prepare('DELETE FROM products WHERE id = ?').run(payload.id)
      return { success: true }
    } catch (error) {
      console.error('[inventory:delete-product] Error:', error)
      return { success: false, error: error.message }
    }
  })
}

// ─── Utilidades exportadas ────────────────────────────────────────────────────

/**
 * Valida el payload de creación/actualización de producto.
 * @param {unknown} payload
 * @returns {string|null}
 */
export function validateProductPayload(payload) {
  if (!payload || typeof payload !== 'object') return 'El payload es inválido.'

  const { name, category_id, unit_type, price_usd, stock } = payload

  if (typeof name !== 'string' || name.trim().length === 0) {
    return 'El nombre del producto es requerido.'
  }
  if (name.trim().length > 150) {
    return 'El nombre no puede superar los 150 caracteres.'
  }
  if (typeof category_id !== 'string' || category_id.trim().length === 0) {
    return 'La categoría es requerida.'
  }
  if (!VALID_UNIT_TYPES.includes(unit_type)) {
    return `El tipo de unidad debe ser uno de: ${VALID_UNIT_TYPES.join(', ')}.`
  }
  if (typeof price_usd !== 'number' || !isFinite(price_usd) || price_usd < 0) {
    return 'El precio debe ser un número mayor o igual a cero.'
  }
  if (typeof stock !== 'number' || !isFinite(stock) || stock < 0) {
    return 'El stock debe ser un número mayor o igual a cero.'
  }
  if (payload.min_stock !== undefined) {
    if (
      typeof payload.min_stock !== 'number' ||
      !isFinite(payload.min_stock) ||
      payload.min_stock < 0
    ) {
      return 'El stock mínimo debe ser un número mayor o igual a cero.'
    }
  }
  if (payload.status !== undefined && !VALID_STATUSES.includes(payload.status)) {
    return `El estado debe ser uno de: ${VALID_STATUSES.join(', ')}.`
  }

  return null
}

/**
 * Determina si un producto tiene stock bajo según su umbral mínimo.
 * @param {{ stock: number, min_stock: number }} product
 * @returns {boolean}
 */
export function isLowStock(product) {
  if (!product || typeof product.stock !== 'number' || typeof product.min_stock !== 'number') {
    return false
  }
  return product.stock <= product.min_stock
}
