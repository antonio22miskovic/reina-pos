import { ipcMain } from 'electron'
import { v4 as uuidv4 } from 'uuid'
import { databaseManager } from '../db/databaseManager'

/**
 * Registra todos los handlers IPC para la gestión de categorías de inventario.
 * Debe llamarse una sola vez desde el proceso principal.
 */
export function registerCategoryHandlers() {
  // -------------------------------------------------------------------------
  // inventory:create-category
  // Crea una nueva categoría o subcategoría.
  // Si se provee parent_id, valida que el padre exista en la DB.
  // -------------------------------------------------------------------------
  ipcMain.handle('inventory:create-category', (_event, payload) => {
    const validationError = validateCategoryPayload(payload)
    if (validationError) return { success: false, error: validationError }

    try {
      const db = databaseManager.getDb()

      // Valida que la categoría padre exista si se proporcionó un parent_id
      if (payload.parent_id) {
        const parent = db.prepare('SELECT id FROM categories WHERE id = ?').get(payload.parent_id)
        if (!parent) {
          return { success: false, error: 'La categoría padre no existe.' }
        }
      }

      const id = uuidv4()
      const now = new Date().toISOString()

      db.prepare(
        `
        INSERT INTO categories (id, name, description, parent_id, color, icon, updated_at)
        VALUES (@id, @name, @description, @parent_id, @color, @icon, @updated_at)
      `
      ).run({
        id,
        name: payload.name.trim(),
        description: payload.description?.trim() ?? null,
        parent_id: payload.parent_id ?? null,
        color: payload.color ?? '#6366f1',
        icon: payload.icon ?? '📦',
        updated_at: now
      })

      return {
        success: true,
        data: { id, name: payload.name.trim(), parent_id: payload.parent_id ?? null }
      }
    } catch (error) {
      console.error('[inventory:create-category] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // inventory:get-categories
  // Retorna todas las categorías estructuradas como árbol anidado.
  // Las subcategorías aparecen dentro del array children de su padre.
  // -------------------------------------------------------------------------
  ipcMain.handle('inventory:get-categories', () => {
    try {
      const db = databaseManager.getDb()

      // Trae todas las categorías en una sola consulta plana
      const rows = db
        .prepare(
          'SELECT id, name, description, parent_id, color, icon, updated_at FROM categories ORDER BY name ASC'
        )
        .all()

      return { success: true, data: buildCategoryTree(rows) }
    } catch (error) {
      console.error('[inventory:get-categories] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // inventory:update-category
  // Actualiza los campos de una categoría existente.
  // Valida que una categoría no pueda ser padre de sí misma.
  // -------------------------------------------------------------------------
  ipcMain.handle('inventory:update-category', (_event, payload) => {
    // Valida que se provea un id válido
    if (!payload || typeof payload.id !== 'string' || payload.id.trim().length === 0) {
      return { success: false, error: 'El id de la categoría es requerido.' }
    }

    const validationError = validateCategoryPayload(payload)
    if (validationError) return { success: false, error: validationError }

    try {
      const db = databaseManager.getDb()

      // Verifica que la categoría a actualizar exista
      const existing = db.prepare('SELECT id FROM categories WHERE id = ?').get(payload.id)
      if (!existing) {
        return { success: false, error: 'La categoría no existe.' }
      }

      // Una categoría no puede ser padre de sí misma
      if (payload.parent_id && payload.parent_id === payload.id) {
        return { success: false, error: 'Una categoría no puede ser padre de sí misma.' }
      }

      // Valida que el nuevo padre exista si se proporcionó
      if (payload.parent_id) {
        const parent = db.prepare('SELECT id FROM categories WHERE id = ?').get(payload.parent_id)
        if (!parent) {
          return { success: false, error: 'La categoría padre no existe.' }
        }
      }

      db.prepare(
        `
        UPDATE categories
        SET name = @name,
            description = @description,
            parent_id = @parent_id,
            color = @color,
            icon = @icon,
            updated_at = @updated_at
        WHERE id = @id
      `
      ).run({
        id: payload.id,
        name: payload.name.trim(),
        description: payload.description?.trim() ?? null,
        parent_id: payload.parent_id ?? null,
        color: payload.color ?? '#6366f1',
        icon: payload.icon ?? '📦',
        updated_at: new Date().toISOString()
      })

      return { success: true }
    } catch (error) {
      console.error('[inventory:update-category] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // inventory:delete-category
  // Elimina una categoría solo si no tiene subcategorías ni productos asociados.
  // Regla de integridad referencial explícita para dar mensajes claros al usuario.
  // -------------------------------------------------------------------------
  ipcMain.handle('inventory:delete-category', (_event, payload) => {
    if (!payload || typeof payload.id !== 'string' || payload.id.trim().length === 0) {
      return { success: false, error: 'El id de la categoría es requerido.' }
    }

    try {
      const db = databaseManager.getDb()

      // Verifica que la categoría exista
      const existing = db.prepare('SELECT id FROM categories WHERE id = ?').get(payload.id)
      if (!existing) {
        return { success: false, error: 'La categoría no existe.' }
      }

      // Bloquea el borrado si tiene subcategorías
      const childCount = db
        .prepare('SELECT COUNT(*) as total FROM categories WHERE parent_id = ?')
        .get(payload.id)
      if (childCount.total > 0) {
        return {
          success: false,
          error: `No se puede eliminar: tiene ${childCount.total} subcategoría(s) asociada(s).`
        }
      }

      // Bloquea el borrado si tiene productos asociados
      const productCount = db
        .prepare('SELECT COUNT(*) as total FROM products WHERE category_id = ?')
        .get(payload.id)
      if (productCount.total > 0) {
        return {
          success: false,
          error: `No se puede eliminar: tiene ${productCount.total} producto(s) asociado(s).`
        }
      }

      db.prepare('DELETE FROM categories WHERE id = ?').run(payload.id)

      return { success: true }
    } catch (error) {
      console.error('[inventory:delete-category] Error:', error)
      return { success: false, error: error.message }
    }
  })
}

// ─── Utilidades internas ──────────────────────────────────────────────────────

/**
 * Valida el payload de creación/actualización de categoría.
 * @param {unknown} payload
 * @returns {string|null} Mensaje de error o null si es válido.
 */
export function validateCategoryPayload(payload) {
  if (!payload || typeof payload !== 'object') {
    return 'El payload es inválido.'
  }

  const { name } = payload

  // El nombre es el único campo obligatorio
  if (typeof name !== 'string' || name.trim().length === 0) {
    return 'El nombre de la categoría es requerido.'
  }

  // Longitud máxima razonable para evitar datos basura
  if (name.trim().length > 100) {
    return 'El nombre no puede superar los 100 caracteres.'
  }

  return null
}

/**
 * Convierte una lista plana de categorías en un árbol anidado.
 * Las categorías raíz (parent_id = null) contienen un array children
 * con sus subcategorías directas.
 *
 * @param {Array} rows - Filas planas de la tabla categories.
 * @returns {Array} Árbol de categorías con children anidados.
 */
export function buildCategoryTree(rows) {
  // Construye un mapa id → nodo para acceso O(1)
  const map = {}
  for (const row of rows) {
    map[row.id] = { ...row, children: [] }
  }

  const roots = []

  for (const row of rows) {
    if (row.parent_id && map[row.parent_id]) {
      // Es subcategoría: la agrega al array children de su padre
      map[row.parent_id].children.push(map[row.id])
    } else {
      // Es categoría raíz
      roots.push(map[row.id])
    }
  }

  return roots
}
