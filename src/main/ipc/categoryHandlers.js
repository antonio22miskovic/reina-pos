import { ipcMain } from 'electron'
import { v4 as uuidv4 } from 'uuid'
import { databaseManager } from '../db/databaseManager'

/**
 * Profundidad máxima permitida en la jerarquía de categorías.
 * Nivel 1 = categoría raíz, Nivel 2 = subcategoría, Nivel 3 = sección.
 * Se bloquea la creación de un nivel 4 para mantener la UI de ventas manejable.
 */
export const MAX_CATEGORY_DEPTH = 3

/**
 * Registra todos los handlers IPC para la gestión de categorías de inventario.
 * Debe llamarse una sola vez desde el proceso principal.
 */
export function registerCategoryHandlers() {
  // -------------------------------------------------------------------------
  // inventory:create-category
  // Crea una nueva categoría o subcategoría.
  // Valida: nombre, existencia del padre, profundidad máxima y ciclos.
  // -------------------------------------------------------------------------
  ipcMain.handle('inventory:create-category', (_event, payload) => {
    const validationError = validateCategoryPayload(payload)
    if (validationError) return { success: false, error: validationError }

    try {
      const db = databaseManager.getDb()

      if (payload.parent_id) {
        // Verifica que el padre exista
        const parent = db.prepare('SELECT id FROM categories WHERE id = ?').get(payload.parent_id)
        if (!parent) return { success: false, error: 'La categoría padre no existe.' }

        // Calcula la profundidad del padre para validar el límite de niveles
        const parentDepth = getCategoryDepth(db, payload.parent_id)
        if (parentDepth >= MAX_CATEGORY_DEPTH) {
          return {
            success: false,
            error: `No se puede crear: se alcanzó el límite de ${MAX_CATEGORY_DEPTH} niveles de jerarquía.`
          }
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
  // Acepta filtro opcional { search } para búsqueda por nombre (case-insensitive).
  // -------------------------------------------------------------------------
  ipcMain.handle('inventory:get-categories', (_event, payload) => {
    try {
      const db = databaseManager.getDb()

      let rows
      if (payload?.search && typeof payload.search === 'string' && payload.search.trim()) {
        // Búsqueda por nombre: retorna lista plana (no árbol) para mostrar resultados directos
        rows = db
          .prepare(
            `
          SELECT id, name, description, parent_id, color, icon, updated_at
          FROM categories
          WHERE name LIKE ? COLLATE NOCASE
          ORDER BY name ASC
        `
          )
          .all(`%${payload.search.trim()}%`)
      } else {
        rows = db
          .prepare(
            `
          SELECT id, name, description, parent_id, color, icon, updated_at
          FROM categories
          ORDER BY parent_id ASC, name ASC
        `
          )
          .all()
      }

      return { success: true, data: buildCategoryTree(rows) }
    } catch (error) {
      console.error('[inventory:get-categories] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // inventory:update-category
  // Actualiza los campos de una categoría existente.
  // Valida: self-parent, ciclos en la jerarquía y profundidad máxima.
  // -------------------------------------------------------------------------
  ipcMain.handle('inventory:update-category', (_event, payload) => {
    if (!payload || typeof payload.id !== 'string' || payload.id.trim().length === 0) {
      return { success: false, error: 'El id de la categoría es requerido.' }
    }

    const validationError = validateCategoryPayload(payload)
    if (validationError) return { success: false, error: validationError }

    try {
      const db = databaseManager.getDb()

      const existing = db.prepare('SELECT id FROM categories WHERE id = ?').get(payload.id)
      if (!existing) return { success: false, error: 'La categoría no existe.' }

      if (payload.parent_id) {
        // Bloquea self-parent
        if (payload.parent_id === payload.id) {
          return { success: false, error: 'Una categoría no puede ser padre de sí misma.' }
        }

        // Bloquea ciclos: el nuevo padre no puede ser descendiente de esta categoría
        if (isDescendant(db, payload.parent_id, payload.id)) {
          return {
            success: false,
            error: 'No se puede asignar ese padre: crearía un ciclo en la jerarquía.'
          }
        }

        const parent = db.prepare('SELECT id FROM categories WHERE id = ?').get(payload.parent_id)
        if (!parent) return { success: false, error: 'La categoría padre no existe.' }

        // Valida que el nuevo padre no supere el límite de profundidad
        const parentDepth = getCategoryDepth(db, payload.parent_id)
        if (parentDepth >= MAX_CATEGORY_DEPTH) {
          return {
            success: false,
            error: `No se puede mover: se alcanzaría el límite de ${MAX_CATEGORY_DEPTH} niveles.`
          }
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
  // Elimina una categoría solo si no tiene subcategorías ni productos.
  // -------------------------------------------------------------------------
  ipcMain.handle('inventory:delete-category', (_event, payload) => {
    if (!payload || typeof payload.id !== 'string' || payload.id.trim().length === 0) {
      return { success: false, error: 'El id de la categoría es requerido.' }
    }

    try {
      const db = databaseManager.getDb()

      const existing = db.prepare('SELECT id FROM categories WHERE id = ?').get(payload.id)
      if (!existing) return { success: false, error: 'La categoría no existe.' }

      const childCount = db
        .prepare('SELECT COUNT(*) as total FROM categories WHERE parent_id = ?')
        .get(payload.id)
      if (childCount.total > 0) {
        return {
          success: false,
          error: `No se puede eliminar: tiene ${childCount.total} subcategoría(s) asociada(s).`
        }
      }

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

// ─── Utilidades exportadas ────────────────────────────────────────────────────

/**
 * Valida el payload de creación/actualización de categoría.
 * @param {unknown} payload
 * @returns {string|null}
 */
export function validateCategoryPayload(payload) {
  if (!payload || typeof payload !== 'object') return 'El payload es inválido.'

  const { name } = payload
  if (typeof name !== 'string' || name.trim().length === 0) {
    return 'El nombre de la categoría es requerido.'
  }
  if (name.trim().length > 100) {
    return 'El nombre no puede superar los 100 caracteres.'
  }
  return null
}

/**
 * Convierte una lista plana de categorías en un árbol anidado.
 * Cada nodo incluye un array children con sus hijos directos.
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
      map[row.parent_id].children.push(map[row.id])
    } else {
      roots.push(map[row.id])
    }
  }
  return roots
}

/**
 * Calcula la profundidad de una categoría en la jerarquía.
 * Nivel 1 = categoría raíz (sin padre).
 *
 * @param {import('better-sqlite3').Database} db
 * @param {string} categoryId
 * @returns {number} Profundidad (1-based).
 */
export function getCategoryDepth(db, categoryId) {
  let depth = 1
  let currentId = categoryId

  // Sube por la cadena de padres hasta llegar a la raíz
  while (true) {
    const row = db.prepare('SELECT parent_id FROM categories WHERE id = ?').get(currentId)
    if (!row || !row.parent_id) break
    depth++
    currentId = row.parent_id
  }
  return depth
}

/**
 * Verifica si targetId es descendiente de ancestorId.
 * Se usa para prevenir ciclos al reasignar el padre de una categoría.
 *
 * @param {import('better-sqlite3').Database} db
 * @param {string} targetId - El posible descendiente.
 * @param {string} ancestorId - El posible ancestro.
 * @returns {boolean}
 */
export function isDescendant(db, targetId, ancestorId) {
  let currentId = targetId

  // Sube por la cadena de padres buscando al ancestro
  while (currentId) {
    const row = db.prepare('SELECT parent_id FROM categories WHERE id = ?').get(currentId)
    if (!row) break
    if (row.parent_id === ancestorId) return true
    currentId = row.parent_id
  }
  return false
}
