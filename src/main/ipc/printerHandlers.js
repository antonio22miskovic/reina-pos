import { ipcMain } from 'electron'
import { Socket } from 'net'
import { databaseManager } from '../db/databaseManager'
import { thermalPrinter } from '../services/ThermalPrinterService'

export function registerPrinterHandlers() {
  // -------------------------------------------------------------------------
  // printer:get-config
  // -------------------------------------------------------------------------
  ipcMain.handle('printer:get-config', () => {
    try {
      const db = databaseManager.getDb()
      const config = db
        .prepare(
          `SELECT printer_enabled, printer_ip, printer_port,
                  printer_paper_width, printer_encoding, printer_cut_type
           FROM business_settings LIMIT 1`
        )
        .get() ?? {}
      return {
        success: true,
        data: {
          enabled: Boolean(config.printer_enabled),
          ip: config.printer_ip ?? '',
          port: config.printer_port ?? 9100,
          paperWidth: config.printer_paper_width ?? 42,
          encoding: config.printer_encoding ?? 'CP850',
          cutType: config.printer_cut_type ?? 'standard'
        }
      }
    } catch (error) {
      console.error('[printer:get-config] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // printer:set-config
  // -------------------------------------------------------------------------
  ipcMain.handle('printer:set-config', (_event, payload) => {
    try {
      const db = databaseManager.getDb()
      db.prepare(
        `UPDATE business_settings
         SET printer_enabled = ?, printer_ip = ?, printer_port = ?,
             printer_paper_width = ?, printer_encoding = ?, printer_cut_type = ?
         WHERE id = (SELECT id FROM business_settings LIMIT 1)`
      ).run(
        payload.enabled ? 1 : 0,
        payload.ip?.trim() || null,
        parseInt(payload.port, 10) || 9100,
        parseInt(payload.paperWidth, 10) || 42,
        payload.encoding || 'CP850',
        payload.cutType || 'standard'
      )
      return { success: true }
    } catch (error) {
      console.error('[printer:set-config] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // printer:print-receipt
  // -------------------------------------------------------------------------
  ipcMain.handle('printer:print-receipt', (_event, payload) => {
    if (!payload || !payload.saleId) {
      return { success: false, error: 'saleId es requerido.' }
    }

    try {
      const db = databaseManager.getDb()

      const config = db.prepare(
        `SELECT printer_enabled, printer_ip, printer_port,
                printer_paper_width, printer_encoding, printer_cut_type
         FROM business_settings LIMIT 1`
      ).get()
      if (!config?.printer_enabled || !config?.printer_ip) {
        return { success: false, error: 'Impresora no configurada.' }
      }

      const sale = db
        .prepare(
          `SELECT s.id, s.invoice_number, s.total_usd, s.exchange_rate, s.total_bs,
                  s.created_at, s.is_credit, s.credit_amount_usd,
                  u.username AS cashier_name,
                  c.full_name AS customer_name,
                  c.tax_id AS customer_tax_id,
                  c.identification_number AS customer_id_number
           FROM sales s
           JOIN users u ON u.id = s.user_id
           LEFT JOIN customers c ON c.id = s.customer_id
           WHERE s.id = ?`
        )
        .get(payload.saleId)
      if (!sale) return { success: false, error: 'Venta no encontrada.' }

      const items = db
        .prepare(
          `SELECT si.quantity, si.price_usd, si.total_usd,
                  p.name AS product_name, p.unit_type
           FROM sale_items si
           JOIN products p ON p.id = si.product_id
           WHERE si.sale_id = ?
           ORDER BY p.name ASC`
        )
        .all(payload.saleId)

      const payments = db
        .prepare(
          `SELECT method, amount_usd, amount_bs, reference_code
           FROM sale_payments
           WHERE sale_id = ?
           ORDER BY method ASC`
        )
        .all(payload.saleId)

      const business = db
        .prepare(
          `SELECT business_name, rif, business_address, business_phone
           FROM business_settings LIMIT 1`
        )
        .get()

      thermalPrinter.print(sale, items, payments, business, config.printer_ip, config.printer_port, {
        paperWidth: config.printer_paper_width || 42,
        encoding: config.printer_encoding || 'CP850',
        cutType: config.printer_cut_type || 'standard'
      })
        .then(() => {
          console.log(`[printer] Ticket impreso OK — venta ${payload.saleId}`)
        })
        .catch((err) => {
          console.error(`[printer] Error al imprimir venta ${payload.saleId}:`, err.message)
        })

      return { success: true }
    } catch (error) {
      console.error('[printer:print-receipt] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // printer:test
  // -------------------------------------------------------------------------
  ipcMain.handle('printer:test', async (_event, payload) => {
    if (!payload || !payload.ip?.trim()) {
      return { success: false, error: 'IP de la impresora es requerida.' }
    }

    try {
      const db = databaseManager.getDb()
      const business = db
        .prepare(
          `SELECT business_name, rif, business_address, business_phone
           FROM business_settings LIMIT 1`
        )
        .get()

      await thermalPrinter.test(payload.ip.trim(), parseInt(payload.port, 10) || 9100, business, {
        paperWidth: parseInt(payload.paperWidth, 10) || 42,
        encoding: payload.encoding || 'CP850',
        cutType: payload.cutType || 'standard'
      })
      return { success: true }
    } catch (error) {
      console.error('[printer:test] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // printer:print-void-barcode
  // Imprime una etiqueta con código de barras Code 128 del void_code.
  // -------------------------------------------------------------------------
  ipcMain.handle('printer:print-void-barcode', async (_event, payload) => {
    if (!payload || !payload.voidCode?.trim()) {
      return { success: false, error: 'voidCode es requerido.' }
    }

    try {
      const db = databaseManager.getDb()
      const config = db.prepare(
        `SELECT printer_enabled, printer_ip, printer_port,
                printer_paper_width, printer_encoding, printer_cut_type
         FROM business_settings LIMIT 1`
      ).get()
      if (!config?.printer_enabled || !config?.printer_ip) {
        return { success: false, error: 'Impresora no configurada.' }
      }

      await thermalPrinter.printVoidBarcode(payload.voidCode.trim(), config.printer_ip, config.printer_port, {
        paperWidth: config.printer_paper_width || 42,
        encoding: config.printer_encoding || 'CP850',
        cutType: config.printer_cut_type || 'standard'
      })

      console.log(`[printer] Código de autorización impreso: ${payload.voidCode}`)
      return { success: true }
    } catch (error) {
      console.error('[printer:print-void-barcode] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // printer:check-connection
  // Verifica si la impresora es reachable en IP:puerto vía TCP.
  // No envía comandos ESC/POS, solo conecta y cierra.
  // -------------------------------------------------------------------------
  ipcMain.handle('printer:check-connection', async (_event, payload) => {
    if (!payload || !payload.ip?.trim()) {
      return { success: false, error: 'IP de la impresora es requerida.' }
    }

    return new Promise((resolve) => {
      const socket = new Socket()
      const timeout = setTimeout(() => {
        socket.destroy()
        resolve({ success: false, error: `Timeout: no hubo respuesta en 3s` })
      }, 3000)

      socket.connect(parseInt(payload.port, 10) || 9100, payload.ip.trim(), () => {
        clearTimeout(timeout)
        socket.destroy()
        resolve({ success: true })
      })

      socket.on('error', (err) => {
        clearTimeout(timeout)
        resolve({ success: false, error: `No se pudo conectar: ${err.message}` })
      })
    })
  })
}
