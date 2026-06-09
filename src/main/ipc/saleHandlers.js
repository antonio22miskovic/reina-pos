import { ipcMain } from 'electron'
import { v4 as uuidv4 } from 'uuid'
import { databaseManager } from '../db/databaseManager'
import { enrichProductsWithOffers, calculateIGTF } from '../services/ProductService'

/**
 * Métodos de pago válidos para una venta.
 */
const VALID_PAYMENT_METHODS = ['CASH_USD', 'CASH_BS', 'PAGO_MOVIL', 'ZELLE', 'CARD', 'CASHEA', 'CRYPTO']

// Task 24: Métodos que generan IGTF (efectivo USD o cripto)
const IGTF_APPLICABLE_METHODS = ['CASH_USD', 'CRYPTO']

/**
 * Registra todos los handlers IPC para el motor de ventas.
 * Debe llamarse una sola vez desde el proceso principal.
 */
export function registerSaleHandlers() {
  // -------------------------------------------------------------------------
  // sales:process-sale
  // Procesa una venta completa en una transacción atómica:
  //   1. Inserta la cabecera en sales (con snapshot de tasa de cambio)
  //   2. Inserta los pagos en sale_payments
  //   3. Inserta los ítems en sale_items
  //   4. Descuenta stock: si es combo, explota sus componentes
  //   5. Genera inventory_movement tipo 'sale' por cada producto físico
  // -------------------------------------------------------------------------
  ipcMain.handle('sales:process-sale', (_event, payload) => {
    const validationError = validateSalePayload(payload)
    if (validationError) return { success: false, error: validationError }

    try {
      const db = databaseManager.getDb()

      // Verifica que el turno exista y esté abierto
      const shift = db
        .prepare("SELECT id FROM cash_shifts WHERE id = ? AND status = 'open'")
        .get(payload.shiftId)
      if (!shift) return { success: false, error: 'El turno no existe o ya fue cerrado.' }

      // Verifica que el usuario exista
      const user = db.prepare('SELECT id FROM users WHERE id = ?').get(payload.userId)
      if (!user) return { success: false, error: 'El usuario no existe.' }

      // Verifica que el cliente no esté bloqueado
      if (payload.customerId) {
        const blocked = db.prepare('SELECT blocked FROM customers WHERE id = ?').get(payload.customerId)
        if (blocked?.blocked) return { success: false, error: 'El cliente se encuentra bloqueado. No se puede procesar la venta.' }
      }

      const saleId = uuidv4()
      const now = new Date().toISOString()

      // Genera número de factura secuencial
      const { next_invoice_number: invNum } = db
        .prepare('SELECT next_invoice_number FROM business_settings LIMIT 1')
        .get() ?? { next_invoice_number: 1 }
      const invoiceNumber = invNum ?? 1

      // Transacción atómica: si cualquier paso falla, se revierte todo
      const processSale = db.transaction(() => {
        // 1. Inserta la cabecera de la venta con snapshot de tasa de cambio
        db.prepare(
          `
          INSERT INTO sales (id, user_id, shift_id, customer_id, total_usd, exchange_rate,
                             total_bs, is_credit, credit_amount_usd, invoice_number, created_at)
          VALUES (@id, @user_id, @shift_id, @customer_id, @total_usd, @exchange_rate,
                  @total_bs, @is_credit, @credit_amount_usd, @invoice_number, @created_at)
        `
        ).run({
          id: saleId,
          user_id: payload.userId,
          shift_id: payload.shiftId,
          customer_id: payload.customerId ?? null,
          total_usd: payload.totalUsd,
          // Snapshot de la tasa: congela el valor histórico de esta factura
          exchange_rate: payload.exchangeRate,
          total_bs: payload.totalVes,
          is_credit: payload.isCredit ? 1 : 0,
          credit_amount_usd: payload.creditAmountUsd ?? 0,
          invoice_number: invoiceNumber,
          created_at: now
        })

        // Incrementa el contador de facturas
        db.prepare('UPDATE business_settings SET next_invoice_number = next_invoice_number + 1').run()

        // Si es venta a crédito, aumenta el balance del cliente
        if (payload.isCredit && payload.customerId && payload.creditAmountUsd > 0) {
          const creditRounded = Math.round(payload.creditAmountUsd * 100) / 100
          db.prepare(
            'UPDATE customers SET balance = ROUND(balance + ?, 2) WHERE id = ?'
          ).run(creditRounded, payload.customerId)
        }

        // 2. Inserta los pagos (soporta pagos mixtos) y calcula IGTF si aplica
        for (const payment of payload.payments) {
          // Task 24: Calcular IGTF (3%) para pagos en efectivo USD
          const igtfAmount = IGTF_APPLICABLE_METHODS.includes(payment.method)
            ? calculateIGTF(payment.amountUsd || 0)
            : 0
          
          db.prepare(
            `
            INSERT INTO sale_payments (id, sale_id, method, amount_usd, amount_bs, exchange_rate, reference_code, igtf_amount, created_at)
            VALUES (@id, @sale_id, @method, @amount_usd, @amount_bs, @exchange_rate, @reference_code, @igtf_amount, @created_at)
          `
          ).run({
            id: uuidv4(),
            sale_id: saleId,
            method: payment.method,
            amount_usd: payment.amountUsd ?? 0,
            amount_bs: payment.amountVes ?? 0,
            exchange_rate: payload.exchangeRate,
            reference_code: payment.referenceCode ?? null,
            igtf_amount: igtfAmount,
            created_at: now
          })
        }

        // 3. Inserta los ítems y descuenta stock
        for (const item of payload.items) {
          // Verifica que el producto exista
          const product = db
            .prepare('SELECT id, name, stock, is_combo FROM products WHERE id = ?')
            .get(item.productId)
          if (!product) throw new Error(`Producto no encontrado: ${item.productId}`)

          // Inserta el ítem de venta (siempre con el producto del carrito, sea combo o no)
          db.prepare(
            `
            INSERT INTO sale_items (id, sale_id, product_id, quantity, price_usd, total_usd)
            VALUES (@id, @sale_id, @product_id, @quantity, @price_usd, @total_usd)
          `
          ).run({
            id: uuidv4(),
            sale_id: saleId,
            product_id: item.productId,
            quantity: item.quantity,
            price_usd: item.priceUsd,
            total_usd: Math.round(item.priceUsd * item.quantity * 100) / 100
          })

          if (product.is_combo) {
            // Explosión de combo: descuenta stock de cada componente base
            const components = db
              .prepare(
                `
              SELECT pb.product_id, pb.quantity AS component_qty,
                     p.name AS component_name, p.stock AS component_stock
              FROM product_bundles pb
              JOIN products p ON p.id = pb.product_id
              WHERE pb.combo_id = ?
            `
              )
              .all(item.productId)

            for (const comp of components) {
              const totalQty = comp.component_qty * item.quantity
              const newStock = comp.component_stock - totalQty

              if (newStock < 0) {
                throw new Error(
                  `Stock insuficiente para "${comp.component_name}": disponible ${comp.component_stock}, requerido ${totalQty}.`
                )
              }

              db.prepare('UPDATE products SET stock = ROUND(stock - ?, 3) WHERE id = ?').run(
                totalQty,
                comp.product_id
              )

              db.prepare(
                `
                INSERT INTO inventory_movements (id, product_id, user_id, type, quantity, notes, created_at)
                VALUES (?, ?, ?, 'sale', ?, ?, ?)
              `
              ).run(
                uuidv4(),
                comp.product_id,
                payload.userId,
                -totalQty,
                `Venta #${saleId} (combo)`,
                now
              )
            }
          } else {
            const newStock = product.stock - item.quantity
            if (newStock < 0) {
              throw new Error(
                `Stock insuficiente para "${product.name}": disponible ${product.stock}, requerido ${item.quantity}.`
              )
            }

            db.prepare('UPDATE products SET stock = ROUND(stock - ?, 3) WHERE id = ?').run(item.quantity, item.productId)

            db.prepare(
              `
              INSERT INTO inventory_movements (id, product_id, user_id, type, quantity, notes, created_at)
              VALUES (?, ?, ?, 'sale', ?, ?, ?)
            `
            ).run(uuidv4(), item.productId, payload.userId, -item.quantity, `Venta #${saleId}`, now)
          }
        }
      })

      processSale()

      return {
        success: true,
        data: {
          saleId,
          createdAt: now,
          totalUsd: payload.totalUsd,
          totalVes: payload.totalVes,
          exchangeRate: payload.exchangeRate
        }
      }
    } catch (error) {
      console.error('[sales:process-sale] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // sales:get-sale-details
  // Retorna los detalles completos de una venta: cabecera, ítems, pagos y cajero.
  // Usado por el componente ReceiptTemplate para renderizar el ticket.
  // -------------------------------------------------------------------------
  ipcMain.handle('sales:get-sale-details', (_event, payload) => {
    if (!payload || typeof payload.saleId !== 'string' || !payload.saleId.trim()) {
      return { success: false, error: 'El saleId es requerido.' }
    }

    try {
      const db = databaseManager.getDb()

      // Cabecera de la venta con nombre del cajero y datos del cliente
      const sale = db
        .prepare(
          `SELECT s.id, s.invoice_number, s.total_usd, s.exchange_rate, s.total_bs, s.created_at,
                  s.is_credit, s.credit_amount_usd, s.status,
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

      // Ítems de la venta con nombre del producto y unit_type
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

      // Pagos usados en la venta
      const payments = db
        .prepare(
          `SELECT method, amount_usd, amount_bs, reference_code
           FROM sale_payments
           WHERE sale_id = ?
           ORDER BY method ASC`
        )
        .all(payload.saleId)

      return {
        success: true,
        data: { sale, items, payments }
      }
    } catch (error) {
      console.error('[sales:get-sale-details] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // sales:get-history
  // Retorna el historial de ventas paginado con filtros server-side.
  // Filtros soportados: status, cashierName, dateFrom, dateTo, saleId (parcial)
  // -------------------------------------------------------------------------
  ipcMain.handle('sales:get-history', (_event, payload) => {
    const page     = Math.max(1, payload?.page ?? 1)
    const pageSize = Math.min(Math.max(1, payload?.pageSize ?? 20), 200)
    const offset   = (page - 1) * pageSize
    const filters  = payload?.filters ?? {}

    try {
      const db = databaseManager.getDb()

      // Construye las cláusulas WHERE dinámicamente según los filtros activos
      const conditions = []
      const params = []

      if (filters.status && filters.status !== 'all') {
        conditions.push("s.status = ?")
        params.push(filters.status)
      }
      if (filters.cashierName && filters.cashierName.trim()) {
        conditions.push("u.username LIKE ? COLLATE NOCASE")
        params.push(`%${filters.cashierName.trim()}%`)
      }
      if (filters.saleId && filters.saleId.trim()) {
        conditions.push("s.id LIKE ?")
        params.push(`${filters.saleId.trim()}%`)
      }
      if (filters.dateFrom) {
        conditions.push("s.created_at >= ?")
        params.push(filters.dateFrom)
      }
      if (filters.dateTo) {
        // Incluye todo el día final sumando 1 día
        const end = new Date(filters.dateTo)
        end.setDate(end.getDate() + 1)
        conditions.push("s.created_at < ?")
        params.push(end.toISOString())
      }
      if (filters.minUsd !== undefined && filters.minUsd !== '') {
        conditions.push("s.total_usd >= ?")
        params.push(Number(filters.minUsd))
      }
      if (filters.maxUsd !== undefined && filters.maxUsd !== '') {
        conditions.push("s.total_usd <= ?")
        params.push(Number(filters.maxUsd))
      }

      const whereClause = conditions.length > 0
        ? `WHERE ${conditions.join(' AND ')}`
        : ''

      // Total de registros con los filtros aplicados
      const { total } = db
        .prepare(
          `SELECT COUNT(*) AS total
           FROM sales s
           JOIN users u ON u.id = s.user_id
           ${whereClause}`
        )
        .get(...params)

      // Ventas paginadas con los filtros aplicados
      const sales = db
        .prepare(
          `SELECT s.id, s.total_usd, s.total_bs, s.exchange_rate,
                  s.created_at, s.status,
                  u.username AS cashier_name
           FROM sales s
           JOIN users u ON u.id = s.user_id
           ${whereClause}
           ORDER BY s.created_at DESC
           LIMIT ? OFFSET ?`
        )
        .all(...params, pageSize, offset)

      return { success: true, data: { sales, total, page, pageSize } }
    } catch (error) {
      console.error('[sales:get-history] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // sales:annul-sale
  // Anula una venta en transacción atómica:
  //   1. Verifica que la venta exista y no esté ya anulada
  //   2. Cambia status a 'annulled' y registra quién anuló
  //   3. Revierte el stock de cada ítem (simple o combo)
  //   4. Inserta movimientos de inventario tipo 'correction' por trazabilidad
  // -------------------------------------------------------------------------
  ipcMain.handle('sales:annul-sale', (_event, payload) => {
    if (!payload || typeof payload.saleId !== 'string' || !payload.saleId.trim()) {
      return { success: false, error: 'El saleId es requerido.' }
    }
    if (typeof payload.userId !== 'string' || !payload.userId.trim()) {
      return { success: false, error: 'El userId es requerido.' }
    }

    try {
      const db = databaseManager.getDb()

      // Verifica que la venta exista
      const sale = db
        .prepare('SELECT id, status FROM sales WHERE id = ?')
        .get(payload.saleId)

      if (!sale) return { success: false, error: 'Venta no encontrada.' }
      if (sale.status === 'annulled') {
        return { success: false, error: 'La venta ya fue anulada anteriormente.' }
      }

      const now = new Date().toISOString()

      const annulTx = db.transaction(() => {
        // 1. Marca la venta como anulada con trazabilidad de quién y cuándo
        db.prepare(
          `UPDATE sales
           SET status = 'annulled', annulled_by = ?, annulled_at = ?
           WHERE id = ?`
        ).run(payload.userId, now, payload.saleId)

        // 2. Obtiene todos los ítems de la venta para revertir el stock
        const items = db
          .prepare(
            `SELECT si.product_id, si.quantity,
                    p.is_combo, p.name AS product_name, p.stock
             FROM sale_items si
             JOIN products p ON p.id = si.product_id
             WHERE si.sale_id = ?`
          )
          .all(payload.saleId)

        for (const item of items) {
          if (item.is_combo) {
            // Reversión de combo: devuelve stock a cada componente base
            const components = db
              .prepare(
                `SELECT pb.product_id, pb.quantity AS component_qty,
                        p.stock AS component_stock, p.name AS component_name
                 FROM product_bundles pb
                 JOIN products p ON p.id = pb.product_id
                 WHERE pb.combo_id = ?`
              )
              .all(item.product_id)

            for (const comp of components) {
              const restoreQty = comp.component_qty * item.quantity
              db.prepare('UPDATE products SET stock = stock + ? WHERE id = ?').run(
                restoreQty,
                comp.product_id
              )
              // Movimiento de corrección por anulación del componente
              db.prepare(
                `INSERT INTO inventory_movements
                   (id, product_id, user_id, type, quantity, notes, created_at)
                 VALUES (?, ?, ?, 'correction', ?, ?, ?)`
              ).run(
                uuidv4(),
                comp.product_id,
                payload.userId,
                restoreQty,
                `Anulacion de venta #${payload.saleId} (combo)`,
                now
              )
            }
          } else {
            // Reversión de producto simple: devuelve stock directamente
            db.prepare('UPDATE products SET stock = stock + ? WHERE id = ?').run(
              item.quantity,
              item.product_id
            )
            // Movimiento de corrección por anulación
            db.prepare(
              `INSERT INTO inventory_movements
                 (id, product_id, user_id, type, quantity, notes, created_at)
               VALUES (?, ?, ?, 'correction', ?, ?, ?)`
            ).run(
              uuidv4(),
              item.product_id,
              payload.userId,
              item.quantity,
              `Anulacion de venta #${payload.saleId}`,
              now
            )
          }
        }
      })

      annulTx()

      return { success: true, data: { saleId: payload.saleId, annulledAt: now } }
    } catch (error) {
      console.error('[sales:annul-sale] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // sales:hold
  // Guarda el carrito actual en held_sales para retomarlo después.
  // Recibe { reference_name, cart_payload } donde cart_payload es un objeto
  // con { items: [...], customer: {...} | null }.
  // -------------------------------------------------------------------------
  ipcMain.handle('sales:hold', (_event, payload) => {
    if (!payload || typeof payload.reference_name !== 'string' || !payload.reference_name.trim()) {
      return { success: false, error: 'El nombre de referencia es requerido.' }
    }
    if (!payload.cart_payload) {
      return { success: false, error: 'El payload del carrito es requerido.' }
    }

    try {
      const db = databaseManager.getDb()
      const id  = uuidv4()
      const now = new Date().toISOString()

      // Serializa el carrito a JSON para almacenarlo en la DB
      const cartJson = typeof payload.cart_payload === 'string'
        ? payload.cart_payload
        : JSON.stringify(payload.cart_payload)

      db.prepare(
        `INSERT INTO held_sales (id, reference_name, cart_payload, created_at)
         VALUES (?, ?, ?, ?)`
      ).run(id, payload.reference_name.trim(), cartJson, now)

      return { success: true, data: { id, referenceName: payload.reference_name.trim(), createdAt: now } }
    } catch (error) {
      console.error('[sales:hold] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // sales:get-held
  // Retorna todas las ventas pausadas ordenadas por fecha descendente.
  // -------------------------------------------------------------------------
  ipcMain.handle('sales:get-held', () => {
    try {
      const db = databaseManager.getDb()

      const heldSales = db
        .prepare(
          `SELECT id, reference_name, cart_payload, created_at
           FROM held_sales
           ORDER BY created_at DESC`
        )
        .all()

      // Parsea el cart_payload de JSON a objeto para cada registro
      const parsed = heldSales.map((row) => {
        let cartData = null
        try { cartData = JSON.parse(row.cart_payload) } catch { cartData = null }
        return { ...row, cart_payload: cartData }
      })

      return { success: true, data: parsed }
    } catch (error) {
      console.error('[sales:get-held] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // sales:resume
  // Retorna el registro completo de una venta pausada y lo elimina de la DB.
  // El cajero retoma el carrito en la terminal POS.
  // -------------------------------------------------------------------------
  ipcMain.handle('sales:resume', (_event, payload) => {
    if (!payload || typeof payload.id !== 'string' || !payload.id.trim()) {
      return { success: false, error: 'El id es requerido.' }
    }

    try {
      const db = databaseManager.getDb()

      // Busca el registro antes de eliminarlo
      const held = db
        .prepare('SELECT id, reference_name, cart_payload, created_at FROM held_sales WHERE id = ?')
        .get(payload.id)

      if (!held) return { success: false, error: 'Venta pausada no encontrada.' }

      // Elimina el registro de la DB (ya no está en espera)
      db.prepare('DELETE FROM held_sales WHERE id = ?').run(payload.id)

      // Parsea el cart_payload para retornarlo como objeto
      let cartData = null
      try { cartData = JSON.parse(held.cart_payload) } catch { cartData = null }

      return {
        success: true,
        data: { ...held, cart_payload: cartData }
      }
    } catch (error) {
      console.error('[sales:resume] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // sales:delete-held
  // Elimina una venta pausada sin retomar el carrito (descartar).
  // -------------------------------------------------------------------------
  ipcMain.handle('sales:delete-held', (_event, payload) => {
    if (!payload || typeof payload.id !== 'string' || !payload.id.trim()) {
      return { success: false, error: 'El id es requerido.' }
    }

    try {
      const db = databaseManager.getDb()
      db.prepare('DELETE FROM held_sales WHERE id = ?').run(payload.id)
      return { success: true }
    } catch (error) {
      console.error('[sales:delete-held] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // sales:search-products
  // Busca productos por nombre o barcode para el buscador del POS.
  // Retorna solo productos activos y no combos (los combos se buscan por barcode).
  // Task 28: Búsqueda fuzzy en múltiples campos: name, barcode, use_case,
  // warehouse_location, search_tags
  // -------------------------------------------------------------------------
  ipcMain.handle('sales:search-products', (_event, payload) => {
    if (!payload || typeof payload.query !== 'string' || !payload.query.trim()) {
      return { success: false, error: 'El término de búsqueda es requerido.' }
    }

    try {
      const db = databaseManager.getDb()
      const term = `%${payload.query.trim()}%`

      // Task 28: Búsqueda fuzzy en múltiples campos
      const products = db
        .prepare(
          `
         SELECT p.id, p.name, p.barcode, p.price_usd, p.stock, p.unit_type,
               p.is_combo,
               p.image_path, p.use_case, p.warehouse_location, p.search_tags,
               c.name AS category_name
        FROM products p
        LEFT JOIN categories c ON c.id = p.category_id
        WHERE p.status = 'active'
          AND (
            p.name LIKE ? COLLATE NOCASE 
            OR p.barcode LIKE ?
            OR p.use_case LIKE ? COLLATE NOCASE
            OR p.warehouse_location LIKE ? COLLATE NOCASE
            OR p.search_tags LIKE ? COLLATE NOCASE
          )
        ORDER BY p.name ASC
        LIMIT 20
      `
        )
        .all(term, term, term, term, term)

      // Enrich products with active offers (Task 23)
      const enrichedProducts = enrichProductsWithOffers(products)

      return { success: true, data: enrichedProducts }
    } catch (error) {
      console.error('[sales:search-products] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // sales:print-fiscal
  // Task 25: Genera comandos fiscales para impresoras The Factory HKA.
  // 1. Obtiene los detalles completos de la venta desde la DB
  // 2. Genera la cadena de comandos para el spooler
  // 3. Guarda el archivo .txt en C:/HKA/IntSpooler/pnd/
  // 4. Retorna éxito solo si el archivo se escribió correctamente
  // -------------------------------------------------------------------------
  ipcMain.handle('sales:print-fiscal', async (_event, payload) => {
    if (!payload || typeof payload.saleId !== 'string' || !payload.saleId.trim()) {
      return { success: false, error: 'El saleId es requerido.' }
    }

    try {
      // Obtiene los detalles de la venta
      const db = databaseManager.getDb()

      // Cabecera de la venta
      const sale = db
        .prepare(
          `SELECT id, total_usd, exchange_rate, total_bs, created_at, status
           FROM sales WHERE id = ?`
        )
        .get(payload.saleId)

      if (!sale) return { success: false, error: 'Venta no encontrada.' }

      // Ítems de la venta
      const items = db
        .prepare(
          `SELECT si.product_id, si.quantity, si.price_usd, si.total_usd,
                  p.name AS product_name
           FROM sale_items si
           JOIN products p ON p.id = si.product_id
           WHERE si.sale_id = ?
           ORDER BY p.name ASC`
        )
        .all(payload.saleId)

      // Pagos de la venta
      const payments = db
        .prepare(
          `SELECT method, amount_usd, amount_bs, reference_code, igtf_amount
           FROM sale_payments
           WHERE sale_id = ?
           ORDER BY method ASC`
        )
        .all(payload.saleId)

      const saleDetails = { sale, items, payments }

      // Importa dinámicamente para evitar dependencias circulares
      const { processFiscalPrint } = await import('../services/FiscalPrinterService.js')

      // Procesa la impresión fiscal
      const result = await processFiscalPrint(saleDetails, {
        spoolerPath: payload.spoolerPath
      })

      if (!result.success) {
        return {
          success: false,
          error: result.error,
          // Código de error para "Falta de Papel" simulado
          errorCode: result.error?.includes('no encontrada') ? 'SPOOLER_NOT_FOUND' : 'WRITE_ERROR'
        }
      }

      return {
        success: true,
        data: {
          filePath: result.filePath,
          fileName: result.fileName
        }
      }
    } catch (error) {
      console.error('[sales:print-fiscal] Error:', error)
      return { success: false, error: error.message }
    }
  })
}

// ─── Utilidades exportadas ────────────────────────────────────────────────────

/**
 * Valida el payload recibido por sales:process-sale.
 * @param {unknown} payload
 * @returns {string|null}
 */
export function validateSalePayload(payload) {
  if (!payload || typeof payload !== 'object') return 'El payload es inválido.'

  if (typeof payload.shiftId !== 'string' || !payload.shiftId.trim()) {
    return 'El shiftId es requerido.'
  }
  if (typeof payload.userId !== 'string' || !payload.userId.trim()) {
    return 'El userId es requerido.'
  }
  if (!Array.isArray(payload.items) || payload.items.length === 0) {
    return 'El carrito no puede estar vacío.'
  }
  if (!Array.isArray(payload.payments) || payload.payments.length === 0) {
    return 'Debe haber al menos un método de pago.'
  }
  if (typeof payload.totalUsd !== 'number' || payload.totalUsd < 0) {
    return 'El total en USD debe ser un número mayor o igual a cero.'
  }
  if (typeof payload.exchangeRate !== 'number' || payload.exchangeRate <= 0) {
    return 'La tasa de cambio debe ser mayor que cero.'
  }

  // Valida cada ítem del carrito
  for (const item of payload.items) {
    if (!item || typeof item.productId !== 'string' || !item.productId.trim()) {
      return 'Cada ítem debe tener un productId válido.'
    }
    if (typeof item.quantity !== 'number' || item.quantity <= 0) {
      return 'La cantidad de cada ítem debe ser mayor que cero.'
    }
    if (typeof item.priceUsd !== 'number' || item.priceUsd < 0) {
      return 'El precio de cada ítem debe ser mayor o igual a cero.'
    }
  }

  // Valida cada pago
  for (const payment of payload.payments) {
    if (!VALID_PAYMENT_METHODS.includes(payment.method)) {
      return `Método de pago inválido: ${payment.method}.`
    }
  }

  return null
}