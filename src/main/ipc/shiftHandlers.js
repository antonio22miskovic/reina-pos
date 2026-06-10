import { ipcMain } from 'electron'
import { v4 as uuidv4 } from 'uuid'
import { databaseManager } from '../db/databaseManager'
import { enqueueCloudSync } from '../network/cloudWorker'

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
  // shifts:get-summary
  // Agrega todas las ventas del turno y las agrupa por método de pago.
  // Retorna los totales generales y el desglose por método para el Reporte Z.
  // -------------------------------------------------------------------------
  ipcMain.handle('shifts:get-summary', (_event, payload) => {
    if (!payload || typeof payload.shiftId !== 'string' || !payload.shiftId.trim()) {
      return { success: false, error: 'El shiftId es requerido.' }
    }

    try {
      const db = databaseManager.getDb()

      // Verifica que el turno exista
      const shift = db
        .prepare(
          `SELECT cs.id, cs.opening_time, cs.initial_cash_usd, cs.initial_cash_ves,
                  cs.status, u.username AS cashier_name
           FROM cash_shifts cs
           JOIN users u ON u.id = cs.user_id
           WHERE cs.id = ?`
        )
        .get(payload.shiftId)

      if (!shift) return { success: false, error: 'El turno no existe.' }

      // Total de ventas en USD y VES para el turno (solo ventas completadas)
      const totals = db
        .prepare(
          `SELECT
             ROUND(COALESCE(SUM(total_usd), 0), 2) AS total_sales_usd,
             ROUND(COALESCE(SUM(total_bs),  0), 2) AS total_sales_ves,
             COUNT(*) AS total_transactions
           FROM sales
           WHERE shift_id = ? AND status = 'completed'`
        )
        .get(payload.shiftId)

      // Desglose de ingresos agrupado por método de pago (solo ventas completadas)
      // Suma amount_usd y amount_bs por separado para cada método
      const paymentsByMethod = db
        .prepare(
          `SELECT
             sp.method,
             ROUND(SUM(sp.amount_usd), 2) AS total_usd,
             ROUND(SUM(sp.amount_bs),  2) AS total_ves
           FROM sale_payments sp
           JOIN sales s ON s.id = sp.sale_id
           WHERE s.shift_id = ? AND s.status = 'completed'
           GROUP BY sp.method
           ORDER BY sp.method ASC`
        )
        .all(payload.shiftId)

      return {
        success: true,
        data: {
          shift,
          totalSalesUsd: totals.total_sales_usd,
          totalSalesVes: totals.total_sales_ves,
          totalTransactions: totals.total_transactions,
          paymentsByMethod
        }
      }
    } catch (error) {
      console.error('[shifts:get-summary] Error:', error)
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
  // Cierre de turno con proceso de dos pasos:
  // Paso A (Administrativo): Ejecuta la lógica de cierre en SQLite
  // Paso B (Fiscal): Dispara automáticamente el comando 'I0Z' para emitir Reporte Z
  // -------------------------------------------------------------------------
  ipcMain.handle('shifts:close', async (_event, payload) => {
    const validationError = validateClosePayload(payload)
    if (validationError) return { success: false, error: validationError }

    let db
    try {
      db = databaseManager.getDb()
      const now = new Date().toISOString()

      // ========== PASO A: CIERRE ADMINISTRATIVO ==========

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

      // Obtiene el número secuencial del próximo Reporte Z
      const zReportResult = db
        .prepare('SELECT MAX(z_report_number) AS lastZ FROM cash_shifts WHERE z_report_number IS NOT NULL')
        .get()
      const nextZNumber = (zReportResult?.lastZ || 0) + 1

      // Ejecuta el cierre administrativo en la DB
      db.prepare(
        `
        UPDATE cash_shifts
        SET closing_time        = @closing_time,
            final_cash_usd      = @final_cash_usd,
            final_cash_ves      = @final_cash_ves,
            actual_balance      = @actual_balance,
            expected_balance    = @expected_balance,
            notes               = @notes,
            z_report_number     = @z_report_number,
            fiscal_closure_status = @fiscal_status,
            status              = 'closed'
        WHERE id = @id
      `
      ).run({
        id: payload.shiftId,
        closing_time: now,
        final_cash_usd: payload.finalCashUsd ?? 0,
        final_cash_ves: payload.finalCashVes ?? 0,
        actual_balance: payload.finalCashUsd ?? 0,
        expected_balance: totalSalesUsd,
        notes: payload.notes?.trim() ?? null,
        z_report_number: nextZNumber,
        fiscal_status: 'pending' // Se actualiza después del cierre fiscal
      })

      // ========== PASO B: CIERRE FISCAL (REPORTE Z) ==========
      
      let fiscalResult = { success: true, zReportNumber: nextZNumber }
      
      // Solo intenta cerrar fiscal si no se solicitó solo administrativo
      if (payload.emitFiscalZ !== false) {
        try {
          // Import dinámico para evitar dependencias circulares
          const { processFiscalClosure, getNextZReportNumber } = await import('../services/FiscalPrinterService.js')
          
          // Obtiene datos para el Reporte Z
          const summaryData = {
            totalSalesUsd: totalSalesUsd,
            totalTaxUsd: 0, // Se calcula en el servicio
            totalTransactions: salesResult.count || 0,
            paymentsByMethod: []
          }

          // Intenta generar el Reporte Z
          fiscalResult = await processFiscalClosure(summaryData, nextZNumber, payload.spoolerPath)
          
          // Actualiza el estado del cierre fiscal
          if (fiscalResult.success) {
            db.prepare(
              `UPDATE cash_shifts SET fiscal_closure_status = 'completed' WHERE id = ?`
            ).run(payload.shiftId)
          } else {
            // Registra el error pero NO revierte el cierre administrativo
            db.prepare(
              `UPDATE cash_shifts SET fiscal_closure_status = 'failed', notes = CONCAT(COALESCE(notes, ''), ' | FISCAL_ERROR: ${fiscalResult.error}') WHERE id = ?`
            ).run(payload.shiftId)
            console.error('[shifts:close] Error fiscal:', fiscalResult.error)
          }
        } catch (fiscalError) {
          // Error en el proceso fiscal: registra pero NO revierte el cierre administrativo
          console.error('[shifts:close] Error al generar Reporte Z:', fiscalError.message)
          db.prepare(
            `UPDATE cash_shifts SET fiscal_closure_status = 'failed', notes = CONCAT(COALESCE(notes, ''), ' | FISCAL_ERROR: ${fiscalError.message}') WHERE id = ?`
          ).run(payload.shiftId)
          
          fiscalResult = {
            success: false,
            error: fiscalError.message,
            zReportNumber: nextZNumber
          }
        }
      }

      // Encola el resumen del turno para sincronización cloud (Task 15)
      // Se hace fuera de la transacción principal para no bloquearla
      try {
        const { enqueueCloudSync } = await import('../network/cloudWorker.js')
        const summaryForCloud = {
          shiftId: payload.shiftId,
          closingTime: now,
          totalSalesUsd,
          finalCashUsd: payload.finalCashUsd ?? 0,
          finalCashVes: payload.finalCashVes ?? 0,
          zReportNumber: nextZNumber,
          notes: payload.notes?.trim() ?? null
        }
        enqueueCloudSync('shift_summary', summaryForCloud)
      } catch (enqueueErr) {
        // El encolamiento falla silenciosamente para no interrumpir el cierre
        console.warn('[shifts:close] No se pudo encolar para cloud sync:', enqueueErr.message)
      }

      // Retorna el resultado incluyendo información del cierre fiscal
      return {
        success: true,
        data: {
          shiftId: payload.shiftId,
          closingTime: now,
          totalSalesUsd,
          finalCashUsd: payload.finalCashUsd ?? 0,
          finalCashVes: payload.finalCashVes ?? 0,
          zReportNumber: nextZNumber,
          fiscalClosure: {
            attempted: payload.emitFiscalZ !== false,
            success: fiscalResult.success,
            error: fiscalResult.error || null,
            filePath: fiscalResult.filePath || null
          }
        }
      }
    } catch (error) {
      console.error('[shifts:close] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // shifts:emit-x-report
  // Emite Reporte X (lectura sin cierre) - Comando I0X
  // No cierra el turno, solo genera el reporte de ventas del día
  // -------------------------------------------------------------------------
  ipcMain.handle('shifts:emit-x-report', async (_event, payload) => {
    if (!payload || typeof payload.shiftId !== 'string' || !payload.shiftId.trim()) {
      return { success: false, error: 'El shiftId es requerido.' }
    }

    try {
      const db = databaseManager.getDb()

      // Obtiene el resumen del turno
      const shift = db
        .prepare(
          `SELECT cs.id, cs.opening_time, cs.initial_cash_usd, cs.initial_cash_ves,
                  cs.status, u.username AS cashier_name
           FROM cash_shifts cs
           JOIN users u ON u.id = cs.user_id
           WHERE cs.id = ?`
        )
        .get(payload.shiftId)

      if (!shift) {
        return { success: false, error: 'El turno no existe.' }
      }

      // Obtiene totales de ventas
      const totals = db
        .prepare(
          `SELECT
             ROUND(COALESCE(SUM(total_usd), 0), 2) AS total_sales_usd,
             ROUND(COALESCE(SUM(total_bs), 0), 2) AS total_sales_ves,
             COUNT(*) AS total_transactions
           FROM sales
           WHERE shift_id = ? AND status = 'completed'`
        )
        .get(payload.shiftId)

      // Obtiene pagos por método
      const paymentsByMethod = db
        .prepare(
          `SELECT
             sp.method,
             ROUND(COALESCE(SUM(sp.amount_usd), 0), 2) AS totalUsd,
             ROUND(COALESCE(SUM(sp.amount_bs), 0), 2) AS totalBs
           FROM sale_payments sp
           JOIN sales s ON s.id = sp.sale_id
           WHERE s.shift_id = ? AND s.status = 'completed'
           GROUP BY sp.method`
        )
        .all(payload.shiftId)

      // Obtiene número secuencial de Reporte X
      const xReportResult = db
        .prepare('SELECT MAX(x_report_number) AS lastX FROM cash_shifts WHERE x_report_number IS NOT NULL')
        .get()
      const nextXNumber = (xReportResult?.lastX || 0) + 1

      // Importa el servicio fiscal
      const { processFiscalXReport } = await import('../services/FiscalPrinterService.js')

      const summaryData = {
        totalSalesUsd: totals.total_sales_usd,
        totalTaxUsd: 0,
        totalTransactions: totals.total_transactions,
        paymentsByMethod
      }

      // Genera el Reporte X
      const result = await processFiscalXReport(summaryData, payload.spoolerPath)

      if (result.success) {
        // Actualiza el número de Reporte X en el turno
        db.prepare(
          `UPDATE cash_shifts SET x_report_number = ? WHERE id = ?`
        ).run(nextXNumber, payload.shiftId)

        return {
          success: true,
          data: {
            xReportNumber: nextXNumber,
            totalSalesUsd: totals.total_sales_usd,
            totalTransactions: totals.total_transactions,
            filePath: result.filePath,
            fileName: result.fileName
          }
        }
      }

      return {
        success: false,
        error: result.error || 'Error al generar Reporte X'
      }
    } catch (error) {
      console.error('[shifts:emit-x-report] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // reports:get-sales-book
  // Genera el Libro de Ventas en formato CSV para auditoría SENIAT
  // -------------------------------------------------------------------------
  ipcMain.handle('reports:get-sales-book', async (_event, payload) => {
    if (!payload || !payload.dateFrom || !payload.dateTo) {
      return { success: false, error: 'dateFrom y dateTo son requeridos.' }
    }

    try {
      const { getSalesBook, generateSalesBookCSV } = await import('../services/ReportsService.js')

      // Obtiene los datos del libro de ventas
      const result = await getSalesBook({
        dateFrom: payload.dateFrom,
        dateTo: payload.dateTo
      })

      if (!result.success) {
        return { success: false, error: result.error }
      }

      // Genera el CSV
      const csvContent = generateSalesBookCSV(result.data)

      return {
        success: true,
        data: {
          csv: csvContent,
          rows: result.data,
          totalRecords: result.data.length
        }
      }
    } catch (error) {
      console.error('[reports:get-sales-book] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // shifts:get-history
  // Obtiene el historial de turnos con paginación y filtros server-side.
  // Calcula totales desde la tabla sales (no usa columnas muertas).
  // -------------------------------------------------------------------------
  ipcMain.handle('shifts:get-history', (_event, payload) => {
    if (!payload || !payload.dateFrom || !payload.dateTo) {
      return { success: false, error: 'dateFrom y dateTo son requeridos.' }
    }

    try {
      const db = databaseManager.getDb()
      const page = Math.max(1, payload.page ?? 1)
      const pageSize = Math.min(100, Math.max(1, payload.pageSize ?? 20))
      const offset = (page - 1) * pageSize

      // Construye filtros dinámicos
      const conditions = ['cs.closing_time IS NOT NULL', 'cs.closing_time >= @dateFrom', 'cs.closing_time < @dateTo']
      const params = {
        dateFrom: payload.dateFrom,
        dateTo: payload.dateTo + ' 23:59:59'
      }

      if (payload.cashierName) {
        conditions.push('u.username LIKE @cashierName')
        params.cashierName = `%${payload.cashierName}%`
      }

      if (payload.fiscalStatus && payload.fiscalStatus !== 'all') {
        conditions.push('cs.fiscal_closure_status = @fiscalStatus')
        params.fiscalStatus = payload.fiscalStatus
      }

      if (payload.zReportNumber) {
        conditions.push('cs.z_report_number = @zReportNumber')
        params.zReportNumber = parseInt(payload.zReportNumber, 10)
      }

      // Filtros por monto requieren subquery (calculados desde sales)
      const havingClauses = []
      if (payload.minTotalUsd) {
        havingClauses.push(`COALESCE(SUM(CASE WHEN s.status = 'completed' THEN s.total_usd ELSE 0 END), 0) >= @minTotalUsd`)
        params.minTotalUsd = parseFloat(payload.minTotalUsd)
      }
      if (payload.maxTotalUsd) {
        havingClauses.push(`COALESCE(SUM(CASE WHEN s.status = 'completed' THEN s.total_usd ELSE 0 END), 0) <= @maxTotalUsd`)
        params.maxTotalUsd = parseFloat(payload.maxTotalUsd)
      }

      const whereClause = conditions.join(' AND ')
      const havingClause = havingClauses.length > 0 ? 'HAVING ' + havingClauses.join(' AND ') : ''

      // Query de totales (COUNT con GROUP BY requiere subquery)
      const countSql = `
        SELECT COUNT(*) AS total FROM (
          SELECT cs.id
          FROM cash_shifts cs
          JOIN users u ON u.id = cs.user_id
          LEFT JOIN sales s ON s.shift_id = cs.id
          WHERE ${whereClause}
          GROUP BY cs.id
          ${havingClause}
        )`
      const countResult = db.prepare(countSql).get(params)
      const total = countResult?.total || 0

      // Query principal con paginación
      const shifts = db
        .prepare(
          `
          SELECT
            cs.id,
            cs.user_id,
            u.username AS cashier_name,
            cs.opening_time,
            cs.closing_time,
            cs.z_report_number,
            cs.fiscal_closure_status,
            cs.status,
            COALESCE(SUM(CASE WHEN s.status = 'completed' THEN s.total_usd ELSE 0 END), 0) AS total_sales_usd,
            COALESCE(SUM(CASE WHEN s.status = 'completed' THEN s.total_bs ELSE 0 END), 0) AS total_sales_ves,
            COUNT(CASE WHEN s.status = 'completed' THEN 1 END) AS total_transactions
          FROM cash_shifts cs
          JOIN users u ON u.id = cs.user_id
          LEFT JOIN sales s ON s.shift_id = cs.id
          WHERE ${whereClause}
          GROUP BY cs.id
          ${havingClause}
          ORDER BY cs.closing_time DESC
          LIMIT @limit OFFSET @offset
          `
        )
        .all({ ...params, limit: pageSize, offset })

      return { success: true, data: { shifts, total } }
    } catch (error) {
      console.error('[shifts:get-history] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // shifts:get-history-summary
  // Retorna el resumen completo de un turno cerrado para el modal de detalle:
  // incluye ventas por método, breakdown de IVA e IGTF.
  // -------------------------------------------------------------------------
  ipcMain.handle('shifts:get-history-summary', (_event, payload) => {
    if (!payload || typeof payload.shiftId !== 'string' || !payload.shiftId.trim()) {
      return { success: false, error: 'El shiftId es requerido.' }
    }

    try {
      const db = databaseManager.getDb()

      // Información del turno
      const shift = db
        .prepare(
          `SELECT cs.id, cs.opening_time, cs.closing_time, cs.initial_cash_usd,
                  cs.initial_cash_ves, cs.final_cash_usd, cs.final_cash_ves,
                  cs.z_report_number, cs.fiscal_closure_status, cs.status,
                  u.username AS cashier_name
           FROM cash_shifts cs
           JOIN users u ON u.id = cs.user_id
           WHERE cs.id = ?`
        )
        .get(payload.shiftId)

      if (!shift) return { success: false, error: 'El turno no existe.' }

      // Totales de ventas
      const totals = db
        .prepare(
          `SELECT
             ROUND(COALESCE(SUM(total_usd), 0), 2) AS total_sales_usd,
             ROUND(COALESCE(SUM(total_bs),  0), 2) AS total_sales_ves,
             COUNT(*) AS total_transactions
           FROM sales
           WHERE shift_id = ? AND status = 'completed'`
        )
        .get(payload.shiftId)

      // Desglose por método de pago (montos y e IGTF por separado)
      const paymentsByMethod = db
        .prepare(
          `SELECT
             sp.method,
             ROUND(SUM(sp.amount_usd), 2) AS total_usd,
             ROUND(SUM(sp.amount_bs),  2) AS total_ves
           FROM sale_payments sp
           JOIN sales s ON s.id = sp.sale_id
           WHERE s.shift_id = ? AND s.status = 'completed'
           GROUP BY sp.method
           ORDER BY sp.method ASC`
        )
        .all(payload.shiftId)

      // IGTF por método (query separada para evitar cross-join)
      const igtfByMethod = db
        .prepare(
          `SELECT
             sp.method,
             ROUND(SUM(sp.igtf_amount), 2) AS total_igtf
           FROM sale_payments sp
           JOIN sales s ON s.id = sp.sale_id
           WHERE s.shift_id = ? AND s.status = 'completed'
             AND sp.igtf_amount > 0
           GROUP BY sp.method`
        )
        .all(payload.shiftId)

      // Merge IGTF en paymentsByMethod
      const igtfMap = {}
      for (const row of igtfByMethod) {
        igtfMap[row.method] = row.total_igtf
      }
      for (const pm of paymentsByMethod) {
        pm.total_igtf = igtfMap[pm.method] || 0
      }

      // Breakdown de IVA por tipo
      const ivaBreakdown = db
        .prepare(
          `SELECT
             p.tax_type,
             ROUND(COALESCE(SUM(si.total_usd), 0), 2) AS base,
             ROUND(COALESCE(SUM(si.total_usd *
               CASE p.tax_type
                 WHEN 'G' THEN 0.16
                 WHEN 'R' THEN 0.08
                 WHEN 'A' THEN 0.31
                 ELSE 0
               END), 0), 2) AS monto
           FROM sale_items si
           JOIN products p ON p.id = si.product_id
           JOIN sales s ON s.id = si.sale_id
           WHERE s.shift_id = ? AND s.status = 'completed'
           GROUP BY p.tax_type`
        )
        .all(payload.shiftId)

      // IGTF total
      const igtfTotal = db
        .prepare(
          `SELECT ROUND(COALESCE(SUM(sp.igtf_amount), 0), 2) AS total
           FROM sale_payments sp
           JOIN sales s ON s.id = sp.sale_id
           WHERE s.shift_id = ? AND s.status = 'completed'`
        )
        .get(payload.shiftId)

      return {
        success: true,
        data: {
          shift,
          totalSalesUsd: totals.total_sales_usd,
          totalSalesVes: totals.total_sales_ves,
          totalTransactions: totals.total_transactions,
          paymentsByMethod,
          ivaBreakdown,
          igtfTotal: igtfTotal.total
        }
      }
    } catch (error) {
      console.error('[shifts:get-history-summary] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // reports:get-sales-summary
  // Obtiene resumen de ventas por período para auditoría
  // -------------------------------------------------------------------------
  ipcMain.handle('reports:get-sales-summary', async (_event, payload) => {
    if (!payload || !payload.dateFrom || !payload.dateTo) {
      return { success: false, error: 'dateFrom y dateTo son requeridos.' }
    }

    try {
      const { getSalesSummary } = await import('../services/ReportsService.js')

      const result = await getSalesSummary({
        dateFrom: payload.dateFrom,
        dateTo: payload.dateTo
      })

      return result
    } catch (error) {
      console.error('[reports:get-sales-summary] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // reports:get-daily-sales-data
  // Obtiene datos diarios de ventas para gráficos de tendencia
  // -------------------------------------------------------------------------
  ipcMain.handle('reports:get-daily-sales-data', async (_event, payload) => {
    if (!payload || !payload.dateFrom || !payload.dateTo) {
      return { success: false, error: 'dateFrom y dateTo son requeridos.' }
    }

    try {
      const { getDailySalesData } = await import('../services/ReportsService.js')

      const result = await getDailySalesData({
        dateFrom: payload.dateFrom,
        dateTo: payload.dateTo
      })

      return result
    } catch (error) {
      console.error('[reports:get-daily-sales-data] Error:', error)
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
