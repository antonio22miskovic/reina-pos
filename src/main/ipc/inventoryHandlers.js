import { ipcMain } from 'electron'
import { v4 as uuidv4 } from 'uuid'
import { databaseManager } from '../db/databaseManager'

/**
 * Tipos de movimiento de inventario válidos.
 * - damaged:      producto dañado (merma por daño físico)
 * - expired:      producto vencido (merma por caducidad)
 * - internal_use: consumo interno del negocio
 * - donation:     donación o regalo
 * - correction:   corrección manual de stock (puede ser positiva o negativa)
 */
export const VALID_MOVEMENT_TYPES = ['damaged', 'expired', 'internal_use', 'donation', 'correction']

/**
 * Registra todos los handlers IPC para ajustes de inventario y trazabilidad.
 * Debe llamarse una sola vez desde el proceso principal.
 */
export function registerInventoryHandlers() {
  // -------------------------------------------------------------------------
  // inventory:adjust-stock
  // Registra un movimiento de inventario y actualiza el stock del producto
  // en una transacción atómica. Bloquea ajustes sobre combos.
  // -------------------------------------------------------------------------
  ipcMain.handle('inventory:adjust-stock', (_event, payload) => {
    const validationError = validateAdjustPayload(payload)
    if (validationError) return { success: false, error: validationError }

    try {
      const db = databaseManager.getDb()

      // Verifica que el producto exista y no sea un combo
      const product = db
        .prepare('SELECT id, name, stock, is_combo FROM products WHERE id = ?')
        .get(payload.productId)

      if (!product) return { success: false, error: 'El producto no existe.' }

      // Los combos no tienen stock propio; no se pueden ajustar directamente
      if (product.is_combo) {
        return {
          success: false,
          error: `"${product.name}" es un combo. Los combos no tienen stock propio y no pueden ajustarse directamente.`
        }
      }

      // Verifica que el usuario exista para la auditoría
      const user = db.prepare('SELECT id FROM users WHERE id = ?').get(payload.userId)
      if (!user) return { success: false, error: 'El usuario no existe.' }

      // Calcula el nuevo stock:
      // - Para tipos de merma (damaged, expired, etc.): se resta la cantidad
      // - Para 'correction': quantity puede ser negativo (suma) o positivo (resta)
      const stockDelta =
        payload.type === 'correction'
          ? -payload.quantity // correction: quantity negativa = sumar stock
          : -Math.abs(payload.quantity) // mermas: siempre restan

      const newStock = product.stock + stockDelta

      // Bloquea si el stock resultante sería negativo (salvo corrección explícita)
      if (newStock < 0 && payload.type !== 'correction') {
        return {
          success: false,
          error: `Stock insuficiente. Stock actual: ${product.stock}, cantidad a ajustar: ${payload.quantity}.`
        }
      }

      const now = new Date().toISOString()
      const movementId = uuidv4()

      // Transacción atómica: inserta el movimiento Y actualiza el stock
      const adjust = db.transaction(() => {
        // Registra el movimiento en el histórico de trazabilidad
        db.prepare(
          `
          INSERT INTO inventory_movements (id, product_id, user_id, type, quantity, notes, created_at)
          VALUES (@id, @product_id, @user_id, @type, @quantity, @notes, @created_at)
        `
        ).run({
          id: movementId,
          product_id: payload.productId,
          user_id: payload.userId,
          type: payload.type,
          // Guarda la cantidad con el signo correcto para el histórico
          quantity: stockDelta,
          notes: payload.notes?.trim() ?? null,
          created_at: now
        })

        // Actualiza el stock del producto
        db.prepare('UPDATE products SET stock = ? WHERE id = ?').run(newStock, payload.productId)
      })

      adjust()

      return {
        success: true,
        data: {
          movementId,
          productId: payload.productId,
          previousStock: product.stock,
          newStock,
          delta: stockDelta,
          type: payload.type,
          createdAt: now
        }
      }
    } catch (error) {
      console.error('[inventory:adjust-stock] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // inventory:get-movements
  // Retorna el historial de movimientos de un producto con JOIN a users.
  // -------------------------------------------------------------------------
  ipcMain.handle('inventory:get-movements', (_event, payload) => {
    if (!payload || typeof payload.productId !== 'string' || !payload.productId.trim()) {
      return { success: false, error: 'El productId es requerido.' }
    }

    // Límite de registros a retornar (máximo 200 para no saturar la UI)
    const safeLimit =
      Number.isInteger(payload.limit) && payload.limit > 0 && payload.limit <= 200
        ? payload.limit
        : 50

    try {
      const db = databaseManager.getDb()

      const movements = db
        .prepare(
          `
        SELECT
          im.id,
          im.type,
          im.quantity,
          im.notes,
          im.created_at AS createdAt,
          u.username    AS adjustedBy
        FROM inventory_movements im
        LEFT JOIN users u ON u.id = im.user_id
        WHERE im.product_id = ?
        ORDER BY im.created_at DESC
        LIMIT ?
      `
        )
        .all(payload.productId, safeLimit)

      return { success: true, data: movements }
    } catch (error) {
      console.error('[inventory:get-movements] Error:', error)
      return { success: false, error: error.message }
    }
  })
}

// ─── Utilidades exportadas ────────────────────────────────────────────────────

/**
 * Valida el payload recibido por inventory:adjust-stock.
 * @param {unknown} payload
 * @returns {string|null} Mensaje de error o null si es válido.
 */
export function validateAdjustPayload(payload) {
  if (!payload || typeof payload !== 'object') return 'El payload es inválido.'

  const { productId, userId, type, quantity } = payload

  if (typeof productId !== 'string' || !productId.trim()) {
    return 'El productId es requerido.'
  }
  if (typeof userId !== 'string' || !userId.trim()) {
    return 'El userId es requerido.'
  }
  if (!VALID_MOVEMENT_TYPES.includes(type)) {
    return `El tipo debe ser uno de: ${VALID_MOVEMENT_TYPES.join(', ')}.`
  }
  if (typeof quantity !== 'number' || !isFinite(quantity)) {
    return 'La cantidad debe ser un número finito.'
  }
  // Para tipos de merma la cantidad debe ser > 0
  // Para 'correction' puede ser cualquier valor distinto de 0
  if (type !== 'correction' && quantity <= 0) {
    return 'La cantidad debe ser mayor que cero para este tipo de ajuste.'
  }
  if (type === 'correction' && quantity === 0) {
    return 'La cantidad de corrección no puede ser cero.'
  }

  return null
}
