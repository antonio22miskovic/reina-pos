import { ipcMain } from 'electron'
import { v4 as uuidv4 } from 'uuid'
import { databaseManager } from '../db/databaseManager'

/**
 * Métodos de pago válidos para una venta.
 */
const VALID_PAYMENT_METHODS = ['CASH_USD', 'CASH_BS', 'PAGO_MOVIL', 'ZELLE', 'CARD', 'CASHEA']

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

      const saleId = uuidv4()
      const now = new Date().toISOString()

      // Transacción atómica: si cualquier paso falla, se revierte todo
      const processSale = db.transaction(() => {
        // 1. Inserta la cabecera de la venta con snapshot de tasa de cambio
        db.prepare(
          `
          INSERT INTO sales (id, user_id, shift_id, customer_id, total_usd, exchange_rate, total_bs, created_at)
          VALUES (@id, @user_id, @shift_id, @customer_id, @total_usd, @exchange_rate, @total_bs, @created_at)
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
          created_at: now
        })

        // 2. Inserta los pagos (soporta pagos mixtos)
        for (const payment of payload.payments) {
          db.prepare(
            `
            INSERT INTO sale_payments (id, sale_id, method, amount_usd, amount_bs, exchange_rate, reference_code, created_at)
            VALUES (@id, @sale_id, @method, @amount_usd, @amount_bs, @exchange_rate, @reference_code, @created_at)
          `
          ).run({
            id: uuidv4(),
            sale_id: saleId,
            method: payment.method,
            amount_usd: payment.amountUsd ?? 0,
            amount_bs: payment.amountVes ?? 0,
            exchange_rate: payload.exchangeRate,
            reference_code: payment.referenceCode ?? null,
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
            total_usd: item.priceUsd * item.quantity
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

              db.prepare('UPDATE products SET stock = ? WHERE id = ?').run(
                newStock,
                comp.product_id
              )

              // Movimiento de inventario por venta del componente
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
            // Producto simple: descuenta stock directamente
            const newStock = product.stock - item.quantity
            if (newStock < 0) {
              throw new Error(
                `Stock insuficiente para "${product.name}": disponible ${product.stock}, requerido ${item.quantity}.`
              )
            }

            db.prepare('UPDATE products SET stock = ? WHERE id = ?').run(newStock, item.productId)

            // Movimiento de inventario por venta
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

      // Cabecera de la venta con nombre del cajero
      const sale = db
        .prepare(
          `SELECT s.id, s.total_usd, s.exchange_rate, s.total_bs, s.created_at,
                  u.username AS cashier_name
           FROM sales s
           JOIN users u ON u.id = s.user_id
           WHERE s.id = ?`
        )
        .get(payload.saleId)

      if (!sale) return { success: false, error: 'Venta no encontrada.' }

      // Ítems de la venta con nombre del producto
      const items = db
        .prepare(
          `SELECT si.quantity, si.price_usd, si.total_usd,
                  p.name AS product_name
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
  // sales:search-products
  // Busca productos por nombre o barcode para el buscador del POS.
  // Retorna solo productos activos y no combos (los combos se buscan por barcode).
  // -------------------------------------------------------------------------
  ipcMain.handle('sales:search-products', (_event, payload) => {
    if (!payload || typeof payload.query !== 'string' || !payload.query.trim()) {
      return { success: false, error: 'El término de búsqueda es requerido.' }
    }

    try {
      const db = databaseManager.getDb()
      const term = `%${payload.query.trim()}%`

      const products = db
        .prepare(
          `
        SELECT p.id, p.name, p.barcode, p.price_usd, p.stock, p.unit_type, p.is_combo,
               c.name AS category_name
        FROM products p
        LEFT JOIN categories c ON c.id = p.category_id
        WHERE p.status = 'active'
          AND (p.name LIKE ? COLLATE NOCASE OR p.barcode LIKE ?)
        ORDER BY p.name ASC
        LIMIT 20
      `
        )
        .all(term, term)

      return { success: true, data: products }
    } catch (error) {
      console.error('[sales:search-products] Error:', error)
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
