import { ipcMain } from 'electron'
import { v4 as uuidv4 } from 'uuid'
import { databaseManager } from '../db/databaseManager'

const VALID_UNIT_TYPES = ['unit', 'kg', 'lt']
const VALID_STATUSES = ['active', 'inactive']

/**
 * Registra todos los handlers IPC para la gestión de productos y combos.
 * Debe llamarse una sola vez desde el proceso principal.
 */
export function registerProductHandlers() {
  // -------------------------------------------------------------------------
  // inventory:save-product
  // Crea o actualiza un producto (upsert por id).
  // Si is_combo = true, guarda los componentes en product_bundles
  // dentro de la misma transacción atómica.
  // -------------------------------------------------------------------------
  ipcMain.handle('inventory:save-product', (_event, payload) => {
    const validationError = validateProductPayload(payload)
    if (validationError) return { success: false, error: validationError }

    // Valida los componentes del combo si aplica
    if (payload.is_combo) {
      const bundleError = validateBundleComponents(payload.components)
      if (bundleError) return { success: false, error: bundleError }
    }

    try {
      const db = databaseManager.getDb()

      const category = db.prepare('SELECT id FROM categories WHERE id = ?').get(payload.category_id)
      if (!category) return { success: false, error: 'La categoría seleccionada no existe.' }

      const isUpdate = Boolean(payload.id)
      const isCombo = payload.is_combo ? 1 : 0

      if (isUpdate) {
        const existing = db.prepare('SELECT id FROM products WHERE id = ?').get(payload.id)
        if (!existing) return { success: false, error: 'El producto no existe.' }

        if (payload.barcode) {
          const duplicate = db
            .prepare('SELECT id FROM products WHERE barcode = ? AND id != ?')
            .get(payload.barcode.trim(), payload.id)
          if (duplicate) return { success: false, error: 'El código de barras ya está en uso.' }
        }

        const updateProduct = db.transaction(() => {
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
                status      = @status,
                is_combo    = @is_combo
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
            // Los combos no tienen stock propio; se calcula dinámicamente
            stock: isCombo ? 0 : (payload.stock ?? 0),
            min_stock: payload.min_stock ?? 5,
            status: payload.status ?? 'active',
            is_combo: isCombo
          })

          // Reemplaza los componentes del combo si se actualizaron
          if (isCombo) {
            db.prepare('DELETE FROM product_bundles WHERE combo_id = ?').run(payload.id)
            saveBundleComponents(db, payload.id, payload.components)
          }
        })

        updateProduct()
        return { success: true, data: { id: payload.id } }
      }

      // Creación
      if (payload.barcode) {
        const duplicate = db
          .prepare('SELECT id FROM products WHERE barcode = ?')
          .get(payload.barcode.trim())
        if (duplicate) return { success: false, error: 'El código de barras ya está en uso.' }
      }

      const id = uuidv4()

      const insertProduct = db.transaction(() => {
        db.prepare(
          `
          INSERT INTO products
            (id, category_id, barcode, name, description, unit_type,
             price_usd, stock, min_stock, status, is_combo)
          VALUES
            (@id, @category_id, @barcode, @name, @description, @unit_type,
             @price_usd, @stock, @min_stock, @status, @is_combo)
        `
        ).run({
          id,
          category_id: payload.category_id,
          barcode: payload.barcode?.trim() ?? null,
          name: payload.name.trim(),
          description: payload.description?.trim() ?? null,
          unit_type: payload.unit_type,
          price_usd: payload.price_usd,
          stock: isCombo ? 0 : (payload.stock ?? 0),
          min_stock: payload.min_stock ?? 5,
          status: payload.status ?? 'active',
          is_combo: isCombo
        })

        if (isCombo) {
          saveBundleComponents(db, id, payload.components)
        }
      })

      insertProduct()
      return { success: true, data: { id } }
    } catch (error) {
      console.error('[inventory:save-product] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // inventory:get-products
  // Retorna todos los productos con JOIN a categories, is_low_stock e is_combo.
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
          p.is_combo,
          CASE WHEN p.is_combo = 0 AND p.stock <= p.min_stock THEN 1 ELSE 0 END AS is_low_stock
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
  // Busca un producto por barcode. Si es combo, incluye sus componentes.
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
               p.is_combo, c.name AS category_name
        FROM products p
        LEFT JOIN categories c ON c.id = p.category_id
        WHERE p.barcode = ?
      `
        )
        .get(payload.barcode.trim())

      if (!product) return { success: true, data: null }

      // Si es combo, adjunta la lista de componentes para el POS y la UI
      if (product.is_combo) {
        product.components = db
          .prepare(
            `
          SELECT pb.id, pb.product_id, pb.quantity,
                 p.name AS product_name, p.barcode AS product_barcode,
                 p.price_usd AS product_price_usd, p.stock AS product_stock
          FROM product_bundles pb
          JOIN products p ON p.id = pb.product_id
          WHERE pb.combo_id = ?
        `
          )
          .all(product.id)
      }

      return { success: true, data: product }
    } catch (error) {
      console.error('[inventory:get-product-by-barcode] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // inventory:delete-product
  // Bloquea el borrado si: stock > 0 O si el producto es componente de un combo.
  // -------------------------------------------------------------------------
  ipcMain.handle('inventory:delete-product', (_event, payload) => {
    if (!payload || typeof payload.id !== 'string' || payload.id.trim().length === 0) {
      return { success: false, error: 'El id del producto es requerido.' }
    }

    try {
      const db = databaseManager.getDb()

      const product = db
        .prepare('SELECT id, name, stock, is_combo FROM products WHERE id = ?')
        .get(payload.id)
      if (!product) return { success: false, error: 'El producto no existe.' }

      if (!product.is_combo && product.stock > 0) {
        return {
          success: false,
          error: `No se puede eliminar "${product.name}": tiene ${product.stock} unidades en stock.`
        }
      }

      // Bloquea si el producto es componente de algún combo activo
      const bundleRef = db
        .prepare(
          `
          SELECT pb.combo_id, p.name AS combo_name
          FROM product_bundles pb
          JOIN products p ON p.id = pb.combo_id
          WHERE pb.product_id = ?
          LIMIT 1
        `
        )
        .get(payload.id)

      if (bundleRef) {
        return {
          success: false,
          error: `No se puede eliminar: "${product.name}" es parte del combo "${bundleRef.combo_name}".`
        }
      }

      db.prepare('DELETE FROM products WHERE id = ?').run(payload.id)
      return { success: true }
    } catch (error) {
      console.error('[inventory:delete-product] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // inventory:get-bundle-components
  // Retorna los componentes de un combo dado su id.
  // -------------------------------------------------------------------------
  ipcMain.handle('inventory:get-bundle-components', (_event, payload) => {
    if (!payload || typeof payload.comboId !== 'string' || !payload.comboId.trim()) {
      return { success: false, error: 'El comboId es requerido.' }
    }

    try {
      const db = databaseManager.getDb()

      const components = db
        .prepare(
          `
        SELECT pb.id, pb.product_id, pb.quantity,
               p.name AS product_name, p.barcode AS product_barcode,
               p.price_usd AS product_price_usd, p.stock AS product_stock,
               p.unit_type AS product_unit_type
        FROM product_bundles pb
        JOIN products p ON p.id = pb.product_id
        WHERE pb.combo_id = ?
        ORDER BY p.name ASC
      `
        )
        .all(payload.comboId)

      return { success: true, data: components }
    } catch (error) {
      console.error('[inventory:get-bundle-components] Error:', error)
      return { success: false, error: error.message }
    }
  })
}

// ─── Utilidades internas ──────────────────────────────────────────────────────

/**
 * Inserta los componentes de un combo en product_bundles.
 * Se llama dentro de una transacción existente.
 * @param {import('better-sqlite3').Database} db
 * @param {string} comboId
 * @param {Array<{ product_id: string, quantity: number }>} components
 */
function saveBundleComponents(db, comboId, components) {
  const stmt = db.prepare(`
    INSERT INTO product_bundles (id, combo_id, product_id, quantity)
    VALUES (@id, @combo_id, @product_id, @quantity)
  `)
  for (const comp of components) {
    stmt.run({
      id: uuidv4(),
      combo_id: comboId,
      product_id: comp.product_id,
      quantity: comp.quantity
    })
  }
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
  // Los combos no tienen stock propio; solo validamos stock para productos simples
  if (!payload.is_combo) {
    if (typeof stock !== 'number' || !isFinite(stock) || stock < 0) {
      return 'El stock debe ser un número mayor o igual a cero.'
    }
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
 * Valida el array de componentes de un combo.
 * @param {unknown} components
 * @returns {string|null}
 */
export function validateBundleComponents(components) {
  if (!Array.isArray(components) || components.length === 0) {
    return 'Un combo debe tener al menos un producto integrante.'
  }
  for (const comp of components) {
    if (!comp || typeof comp.product_id !== 'string' || !comp.product_id.trim()) {
      return 'Cada componente debe tener un product_id válido.'
    }
    if (typeof comp.quantity !== 'number' || comp.quantity <= 0) {
      return 'La cantidad de cada componente debe ser mayor que cero.'
    }
  }
  return null
}

/**
 * Determina si un producto tiene stock bajo según su umbral mínimo.
 * Los combos no tienen stock propio, por lo que siempre retornan false.
 * @param {{ stock: number, min_stock: number, is_combo?: number }} product
 * @returns {boolean}
 */
export function isLowStock(product) {
  if (!product || product.is_combo) return false
  if (typeof product.stock !== 'number' || typeof product.min_stock !== 'number') return false
  return product.stock <= product.min_stock
}

/**
 * Tarea 5E / Preparación Tarea 6: "Explota" los items del carrito.
 * Si un item es un combo, lo reemplaza por sus componentes reales para
 * el descuento de stock, pero conserva el nombre y precio del combo
 * para el recibo del cliente.
 *
 * @param {Array<{ product_id, name, price_usd, quantity, is_combo, components? }>} items
 * @returns {Array<{ product_id, name, price_usd, quantity, display_name, display_price }>}
 */
export function resolveSaleItems(items) {
  const resolved = []

  for (const item of items) {
    if (item.is_combo && Array.isArray(item.components)) {
      // Expande el combo en sus componentes para el descuento de stock
      for (const comp of item.components) {
        resolved.push({
          product_id: comp.product_id,
          // La cantidad del componente se multiplica por la cantidad del combo en el carrito
          quantity: comp.quantity * item.quantity,
          price_usd: 0, // El precio se registra en el item del combo, no en los componentes
          // Conserva el nombre y precio del combo para el recibo
          display_name: item.name,
          display_price: item.price_usd,
          is_component_of: item.product_id
        })
      }
    } else {
      // Producto simple: pasa sin cambios
      resolved.push({
        product_id: item.product_id,
        quantity: item.quantity,
        price_usd: item.price_usd,
        display_name: item.name,
        display_price: item.price_usd,
        is_component_of: null
      })
    }
  }

  return resolved
}
