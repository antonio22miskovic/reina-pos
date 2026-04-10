import { ipcMain } from 'electron'
import { v4 as uuidv4 } from 'uuid'
import { databaseManager } from '../db/databaseManager'

/**
 * Registra todos los handlers IPC para la gestión de turnos de caja.
 * Debe llamarse una sola vez desde el proceso principal.
 */
export function registerShiftHandlers() {
  // -------------------------------------------------------------------------
  // shifts:get-active
  // Busca si el usuario tiene un turno con status = 'open'.
  // Retorna el turno activo o null si no hay ninguno.
  // -------------------------------------------------------------------------
  ipcMain.handle('shifts:get-active', (_event, payload) => {
    if (!payload || typeof payload.userId !== 'string' || !payload.userId.trim()) {
      return { success: false, error: 'El userId es requerido.' }
    }

    try {
      const db = databaseManager.getDb()

      const shift = db
        .prepare(
          `
          SELECT
            cs.id,
            cs.user_id,
            u.username,
            cs.opening_time,
            cs.initial_cash_usd,
            cs.initial_cash_ves,
            cs.status,
            -- Suma de ventas realizadas durante este turno (preparado para Tarea 8)
            COALESCE(
              (SELECT SUM(s.total_usd)
               FROM sales s
               WHERE s.shift_id = cs.id),
              0
            ) AS total_sales_usd
          FROM cash_shifts cs
          JOIN users u ON u.id = cs.user_id
          WHERE cs.user_id = ? AND cs.status = 'open'
          LIMIT 1
        `
        )
        .get(payload.userId)

      return { success: true, data: shift ?? null }
    } catch (error) {
      console.error('[shifts:get-active] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // shifts:open
  // Abre un nuevo turno de caja para el usuario.
  // Bloquea si el usuario ya tiene un turno abierto.
  // -------------------------------------------------------------------------
  ipcMain.handle('shifts:open', (_event, payload) => {
    const validationError = validateOpenPayload(payload)
    if (validationError) return { success: false, error: validationError }

    try {
      const db = databaseManager.getDb()

      // Verifica que el usuario no tenga ya un turno abierto
      const existing = db
        .prepare("SELECT id FROM cash_shifts WHERE user_id = ? AND status = 'open'")
        .get(payload.userId)

      if (existing) {
        return {
          success: false,
          error: 'Ya tienes un turno abierto. Ciérralo antes de abrir uno nuevo.'
        }
      }

      const id = uuidv4()
      const now = new Date().toISOString()

      db.prepare(
        `
        INSERT INTO cash_shifts
          (id, user_id, opening_time, initial_cash_usd, initial_cash_ves,
           opening_balance, status)
        VALUES
          (@id, @user_id, @opening_time, @initial_cash_usd, @initial_cash_ves,
           @opening_balance, 'open')
      `
      ).run({
        id,
        user_id: payload.userId,
        opening_time: now,
        initial_cash_usd: payload.initialCashUsd ?? 0,
        initial_cash_ves: payload.initialCashVes ?? 0,
        // opening_balance usa el efectivo USD como referencia para compatibilidad
        opening_balance: payload.initialCashUsd ?? 0
      })

      return {
        success: true,
        data: {
          id,
          userId: payload.userId,
          openingTime: now,
          initialCashUsd: payload.initialCashUsd ?? 0,
          initialCashVes: payload.initialCashVes ?? 0
        }
      }
    } catch (error) {
      console.error('[shifts:open] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // shifts:close
  // Cierra el turno activo del usuario.
  // Calcula el monto esperado sumando las ventas del turno.
  // -------------------------------------------------------------------------
  ipcMain.handle('shifts:close', (_event, payload) => {
    const validationError = validateClosePayload(payload)
    if (validationError) return { success: false, error: validationError }

    try {
      const db = databaseManager.getDb()

      // Verifica que el turno exista y pertenezca al usuario
      const shift = db
        .prepare("SELECT id, user_id FROM cash_shifts WHERE id = ? AND status = 'open'")
        .get(payload.shiftId)

      if (!shift) {
        return { success: false, error: 'El turno no existe o ya fue cerrado.' }
      }

      if (shift.user_id !== payload.userId) {
        return { success: false, error: 'No tienes permiso para cerrar este turno.' }
      }

      // Calcula el total de ventas realizadas durante el turno
      const salesResult = db
        .prepare('SELECT COALESCE(SUM(total_usd), 0) AS total FROM sales WHERE shift_id = ?')
        .get(payload.shiftId)

      const totalSalesUsd = salesResult.total
      const now = new Date().toISOString()

      db.prepare(
        `
        UPDATE cash_shifts
        SET closing_time   = @closing_time,
            final_cash_usd = @final_cash_usd,
            final_cash_ves = @final_cash_ves,
            actual_balance = @actual_balance,
            expected_balance = @expected_balance,
            notes          = @notes,
            status         = 'closed'
        WHERE id = @id
      `
      ).run({
        id: payload.shiftId,
        closing_time: now,
        final_cash_usd: payload.finalCashUsd ?? 0,
        final_cash_ves: payload.finalCashVes ?? 0,
        // actual_balance = efectivo final declarado por el cajero
        actual_balance: payload.finalCashUsd ?? 0,
        // expected_balance = efectivo inicial + ventas en efectivo USD
        expected_balance: totalSalesUsd,
        notes: payload.notes?.trim() ?? null
      })

      return {
        success: true,
        data: {
          shiftId: payload.shiftId,
          closingTime: now,
          totalSalesUsd,
          finalCashUsd: payload.finalCashUsd ?? 0,
          finalCashVes: payload.finalCashVes ?? 0
        }
      }
    } catch (error) {
      console.error('[shifts:close] Error:', error)
      return { success: false, error: error.message }
    }
  })
}

// ─── Utilidades exportadas ────────────────────────────────────────────────────

/**
 * Valida el payload de apertura de turno.
 * @param {unknown} payload
 * @returns {string|null}
 */
export function validateOpenPayload(payload) {
  if (!payload || typeof payload !== 'object') return 'El payload es inválido.'

  if (typeof payload.userId !== 'string' || !payload.userId.trim()) {
    return 'El userId es requerido.'
  }

  // Los montos iniciales son opcionales pero si se proveen deben ser >= 0
  if (payload.initialCashUsd !== undefined) {
    if (typeof payload.initialCashUsd !== 'number' || payload.initialCashUsd < 0) {
      return 'El efectivo inicial en USD debe ser un número mayor o igual a cero.'
    }
  }
  if (payload.initialCashVes !== undefined) {
    if (typeof payload.initialCashVes !== 'number' || payload.initialCashVes < 0) {
      return 'El efectivo inicial en Bs debe ser un número mayor o igual a cero.'
    }
  }

  return null
}

/**
 * Valida el payload de cierre de turno.
 * @param {unknown} payload
 * @returns {string|null}
 */
export function validateClosePayload(payload) {
  if (!payload || typeof payload !== 'object') return 'El payload es inválido.'

  if (typeof payload.shiftId !== 'string' || !payload.shiftId.trim()) {
    return 'El shiftId es requerido.'
  }
  if (typeof payload.userId !== 'string' || !payload.userId.trim()) {
    return 'El userId es requerido.'
  }

  if (payload.finalCashUsd !== undefined) {
    if (typeof payload.finalCashUsd !== 'number' || payload.finalCashUsd < 0) {
      return 'El efectivo final en USD debe ser un número mayor o igual a cero.'
    }
  }
  if (payload.finalCashVes !== undefined) {
    if (typeof payload.finalCashVes !== 'number' || payload.finalCashVes < 0) {
      return 'El efectivo final en Bs debe ser un número mayor o igual a cero.'
    }
  }

  return null
}
