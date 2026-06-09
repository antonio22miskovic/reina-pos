import { ipcMain } from 'electron'
import { v4 as uuidv4 } from 'uuid'
import { databaseManager } from '../db/databaseManager'

/**
 * Registra todos los handlers IPC para la gestión de clientes (CRM).
 * Debe llamarse una sola vez desde el proceso principal.
 */
export function registerCustomerHandlers() {
  // -------------------------------------------------------------------------
  // customers:get-by-tax-id
  // Busca un cliente por su cédula/RIF (tax_id).
  // Retorna el cliente con su saldo actual o null si no existe.
  // -------------------------------------------------------------------------
  ipcMain.handle('customers:get-by-tax-id', (_event, payload) => {
    if (!payload || typeof payload.taxId !== 'string' || !payload.taxId.trim()) {
      return { success: false, error: 'El taxId es requerido.' }
    }

    try {
      const db = databaseManager.getDb()
      const normalized = payload.taxId.trim().toUpperCase()

      const customer = db
        .prepare(
          `SELECT id, tax_id, full_name AS name, phone, email,
                  ROUND(balance, 2) AS balance, created_at, blocked
           FROM customers
           WHERE tax_id = ? OR identification_number = ?`
        )
        .get(normalized, normalized)

      return { success: true, data: customer ?? null }
    } catch (error) {
      console.error('[customers:get-by-tax-id] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // customers:search-debtors
  // Busca clientes con saldo pendiente (balance > 0) por nombre, cédula o teléfono.
  // Retorna máximo 20 resultados ordenados alfabéticamente.
  // -------------------------------------------------------------------------
  ipcMain.handle('customers:search-debtors', (_event, payload) => {
    if (!payload || typeof payload.query !== 'string' || !payload.query.trim()) {
      return { success: false, error: 'El query es requerido.' }
    }

    try {
      const db = databaseManager.getDb()
      const q = `%${payload.query.trim()}%`

      const customers = db
        .prepare(
          `SELECT id, tax_id, identification_number, full_name AS name,
                  phone, ROUND(balance, 2) AS balance, blocked
           FROM customers
           WHERE balance > 0
             AND (full_name LIKE ? COLLATE NOCASE
               OR tax_id LIKE ?
               OR identification_number LIKE ?
               OR phone LIKE ?)
           ORDER BY full_name ASC
           LIMIT 20`
        )
        .all(q, q, q, q)

      return { success: true, data: customers }
    } catch (error) {
      console.error('[customers:search-debtors] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // customers:list
  // Retorna clientes paginados con filtros por nombre y tax_id.
  // -------------------------------------------------------------------------
  ipcMain.handle('customers:list', (_event, payload) => {
    const page     = Math.max(1, payload?.page ?? 1)
    const pageSize = Math.min(Math.max(1, payload?.pageSize ?? 20), 100)
    const offset   = (page - 1) * pageSize
    const filters  = payload?.filters ?? {}

    try {
      const db = databaseManager.getDb()

      const conditions = []
      const params = []

      if (filters.name && filters.name.trim()) {
        conditions.push('full_name LIKE ? COLLATE NOCASE')
        params.push(`%${filters.name.trim()}%`)
      }
      if (filters.taxId && filters.taxId.trim()) {
        conditions.push('(tax_id LIKE ? OR identification_number LIKE ?)')
        params.push(`%${filters.taxId.trim()}%`, `%${filters.taxId.trim()}%`)
      }
      // Filtro por teléfono (búsqueda parcial)
      if (filters.phone && filters.phone.trim()) {
        conditions.push('phone LIKE ?')
        params.push(`%${filters.phone.trim()}%`)
      }
      // Filtro por estado de saldo: 'pending' = deben, 'current' = al día
      if (filters.balanceStatus === 'pending') {
        conditions.push('balance > 0')
      } else if (filters.balanceStatus === 'current') {
        conditions.push('balance <= 0')
      }
      // Filtro por estado de bloqueo
      if (filters.blockedStatus === 'blocked') {
        conditions.push('blocked = 1')
      } else if (filters.blockedStatus === 'active') {
        conditions.push('blocked = 0')
      }

      const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''

      const { total } = db
        .prepare(`SELECT COUNT(*) AS total FROM customers ${where}`)
        .get(...params)

      const customers = db
        .prepare(
          `SELECT id, tax_id, identification_number, full_name AS name,
                  phone, email, ROUND(balance, 2) AS balance, created_at, blocked
           FROM customers
           ${where}
           ORDER BY full_name ASC
           LIMIT ? OFFSET ?`
        )
        .all(...params, pageSize, offset)

      return { success: true, data: { customers, total, page, pageSize } }
    } catch (error) {
      console.error('[customers:list] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // customers:upsert
  // Crea un cliente nuevo o actualiza uno existente por tax_id.
  // Si el cliente ya existe (mismo tax_id), actualiza nombre, teléfono y email.
  // -------------------------------------------------------------------------
  ipcMain.handle('customers:upsert', (_event, payload) => {
    const err = validateCustomerPayload(payload)
    if (err) return { success: false, error: err }

    try {
      const db = databaseManager.getDb()
      const normalized = payload.taxId.trim().toUpperCase()
      const now = new Date().toISOString()

      // Busca si ya existe por tax_id o identification_number
      const existing = db
        .prepare('SELECT id FROM customers WHERE tax_id = ? OR identification_number = ?')
        .get(normalized, normalized)

      if (existing) {
        // Actualiza los campos editables sin tocar el balance
        db.prepare(
          `UPDATE customers
           SET full_name = ?, phone = ?, email = ?, tax_id = ?
           WHERE id = ?`
        ).run(
          payload.name.trim(),
          payload.phone?.trim() ?? null,
          payload.email?.trim() ?? null,
          normalized,
          existing.id
        )

        const updated = db
          .prepare(
             `SELECT id, tax_id, full_name AS name, phone, email,
                     ROUND(balance, 2) AS balance, created_at, blocked
             FROM customers WHERE id = ?`
          )
          .get(existing.id)

        return { success: true, data: updated }
      }

      // Crea el cliente nuevo
      const id = uuidv4()
      db.prepare(
        `INSERT INTO customers
           (id, identification_number, tax_id, full_name, phone, email, balance, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, ?)`
      ).run(
        id,
        normalized,
        normalized,
        payload.name.trim(),
        payload.phone?.trim() ?? null,
        payload.email?.trim() ?? null,
        now
      )

      return {
        success: true,
        data: {
          id,
          tax_id: normalized,
          name: payload.name.trim(),
          phone: payload.phone?.trim() ?? null,
          email: payload.email?.trim() ?? null,
          balance: 0,
          created_at: now
        }
      }
    } catch (error) {
      // Captura violación de UNIQUE en identification_number
      if (error.message?.includes('UNIQUE')) {
        return { success: false, error: 'Ya existe un cliente con esa Cédula/RIF.' }
      }
      console.error('[customers:upsert] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // customers:toggle-block
  // Alterna el estado blocked de un cliente (0→1 o 1→0).
  // Retorna el nuevo estado.
  // -------------------------------------------------------------------------
  ipcMain.handle('customers:toggle-block', (_event, payload) => {
    if (!payload || typeof payload.customerId !== 'string' || !payload.customerId.trim()) {
      return { success: false, error: 'El customerId es requerido.' }
    }

    try {
      const db = databaseManager.getDb()

      const customer = db.prepare('SELECT id, blocked FROM customers WHERE id = ?').get(payload.customerId)
      if (!customer) return { success: false, error: 'Cliente no encontrado.' }

      const newBlocked = customer.blocked ? 0 : 1
      db.prepare('UPDATE customers SET blocked = ? WHERE id = ?').run(newBlocked, payload.customerId)

      return { success: true, data: { blocked: !!newBlocked } }
    } catch (error) {
      console.error('[customers:toggle-block] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // customers:get-sales
  // Retorna las ventas asociadas a un cliente (estado de cuenta).
  // -------------------------------------------------------------------------
  ipcMain.handle('customers:get-sales', (_event, payload) => {
    if (!payload || typeof payload.customerId !== 'string' || !payload.customerId.trim()) {
      return { success: false, error: 'El customerId es requerido.' }
    }

    try {
      const db = databaseManager.getDb()

      const sales = db
        .prepare(
          `SELECT s.id, s.total_usd, s.total_bs, s.is_credit,
                  s.credit_amount_usd, s.status, s.created_at,
                  u.username AS cashier_name
           FROM sales s
           JOIN users u ON u.id = s.user_id
           WHERE s.customer_id = ?
           ORDER BY s.created_at DESC
           LIMIT 50`
        )
        .all(payload.customerId)

      // Items de cada venta (productos comprados)
      const saleIds = sales.map((s) => s.id)
      const itemsMap = {}
      if (saleIds.length > 0) {
        const placeholders = saleIds.map(() => '?').join(',')
        const items = db
          .prepare(
            `SELECT si.sale_id, si.product_id, si.quantity, si.price_usd,
                    si.total_usd, p.name AS product_name, p.unit_type
             FROM sale_items si
             JOIN products p ON p.id = si.product_id
             WHERE si.sale_id IN (${placeholders})
             ORDER BY p.name ASC`
          )
          .all(...saleIds)
        for (const item of items) {
          if (!itemsMap[item.sale_id]) itemsMap[item.sale_id] = []
          itemsMap[item.sale_id].push(item)
        }
      }

      const salesWithItems = sales.map((s) => ({
        ...s,
        items: itemsMap[s.id] || []
      }))

      // Saldo pendiente total del cliente
      const customer = db
        .prepare('SELECT full_name AS name, ROUND(balance, 2) AS balance, blocked FROM customers WHERE id = ?')
        .get(payload.customerId)

      // Historial de abonos (customer_ledger)
      const payments = db
        .prepare(
          `SELECT cl.id, cl.type, cl.amount_usd, cl.amount_bs,
                  cl.exchange_rate, cl.payment_method, cl.reference_code,
                  cl.created_at, u.username AS cashier_name
           FROM customer_ledger cl
           LEFT JOIN users u ON u.id = cl.user_id
           WHERE cl.customer_id = ?
           ORDER BY cl.created_at DESC`
        )
        .all(payload.customerId)

      return { success: true, data: { customer, sales: salesWithItems, payments } }
    } catch (error) {
      console.error('[customers:get-sales] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // customers:get-credit-detail
  // Retorna todo lo necesario para la vista de crédito de un cliente:
  // - Datos del cliente con saldo actual
  // - Ventas a crédito con sus items
  // - Historial de abonos (customer_ledger)
  // -------------------------------------------------------------------------
  ipcMain.handle('customers:get-credit-detail', (_event, payload) => {
    if (!payload || typeof payload.customerId !== 'string' || !payload.customerId.trim()) {
      return { success: false, error: 'El customerId es requerido.' }
    }

    try {
      const db = databaseManager.getDb()

      const customer = db
        .prepare(
          `SELECT id, tax_id, full_name AS name, phone, email,
                  ROUND(balance, 2) AS balance, blocked
           FROM customers WHERE id = ?`
        )
        .get(payload.customerId)

      if (!customer) return { success: false, error: 'Cliente no encontrado.' }

      const creditSales = db
        .prepare(
          `SELECT s.id AS sale_id, s.total_usd, s.credit_amount_usd,
                  s.created_at, s.status
           FROM sales s
           WHERE s.customer_id = ? AND s.is_credit = 1
           ORDER BY s.created_at DESC`
        )
        .all(payload.customerId)

      // Items de cada venta a crédito
      const creditSaleIds = creditSales.map((s) => s.sale_id)
      const itemsMap = {}
      if (creditSaleIds.length > 0) {
        const placeholders = creditSaleIds.map(() => '?').join(',')
        const items = db
          .prepare(
            `SELECT si.sale_id, si.product_id, si.quantity, si.price_usd,
                    si.total_usd, p.name AS product_name, p.unit_type
             FROM sale_items si
             JOIN products p ON p.id = si.product_id
             WHERE si.sale_id IN (${placeholders})
             ORDER BY p.name ASC`
          )
          .all(...creditSaleIds)
        for (const item of items) {
          if (!itemsMap[item.sale_id]) itemsMap[item.sale_id] = []
          itemsMap[item.sale_id].push(item)
        }
      }

      const payments = db
        .prepare(
          `SELECT cl.id, cl.type, cl.amount_usd, cl.amount_bs,
                  cl.exchange_rate, cl.payment_method, cl.reference_code,
                  cl.created_at, u.username AS cashier_name
           FROM customer_ledger cl
           LEFT JOIN users u ON u.id = cl.user_id
           WHERE cl.customer_id = ?
           ORDER BY cl.created_at DESC`
        )
        .all(payload.customerId)

      return {
        success: true,
        data: {
          customer,
          creditSales: creditSales.map((s) => ({
            ...s,
            items: itemsMap[s.sale_id] || []
          })),
          payments
        }
      }
    } catch (error) {
      console.error('[customers:get-credit-detail] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // customers:pay-credit
  // Registra un abono al crédito de un cliente con soporte multi-método.
  // Acepta el mismo formato de payments que sales:process-sale.
  // -------------------------------------------------------------------------
  ipcMain.handle('customers:pay-credit', (_event, payload) => {
    if (!payload || typeof payload.customerId !== 'string' || !payload.customerId.trim()) {
      return { success: false, error: 'El customerId es requerido.' }
    }
    if (typeof payload.userId !== 'string' || !payload.userId.trim()) {
      return { success: false, error: 'El userId es requerido.' }
    }
    if (!Array.isArray(payload.payments) || payload.payments.length === 0) {
      return { success: false, error: 'Debe haber al menos un método de pago.' }
    }
    if (typeof payload.exchangeRate !== 'number' || payload.exchangeRate <= 0) {
      return { success: false, error: 'La tasa de cambio debe ser mayor que cero.' }
    }

    try {
      const db = databaseManager.getDb()

      const customer = db
        .prepare('SELECT id, balance FROM customers WHERE id = ?')
        .get(payload.customerId)
      if (!customer) return { success: false, error: 'Cliente no encontrado.' }

      const totalPaidUsd = Math.round(
        payload.payments.reduce((sum, p) => {
          if (p.method === 'CASH_USD' || p.method === 'ZELLE' || p.method === 'CRYPTO') {
            return sum + (p.amountUsd || 0)
          }
          return sum + ((p.amountVes || 0) / payload.exchangeRate)
        }, 0) * 100
      ) / 100

      if (totalPaidUsd <= 0) {
        return { success: false, error: 'El total a abonar debe ser mayor que cero.' }
      }

      if (totalPaidUsd > customer.balance) {
        return { success: false, error: `El abono no puede exceder el saldo pendiente de ${customer.balance.toFixed(2)} USD.` }
      }

      const payCredit = db.transaction(() => {
        for (const payment of payload.payments) {
          const amountUsd = payment.method === 'CASH_USD' || payment.method === 'ZELLE' || payment.method === 'CRYPTO'
            ? (payment.amountUsd || 0)
            : Math.round(((payment.amountVes || 0) / payload.exchangeRate) * 100) / 100
          const amountVes = payment.method === 'CASH_BS' || payment.method === 'PAGO_MOVIL' || payment.method === 'CARD' || payment.method === 'CASHEA'
            ? (payment.amountVes || 0)
            : Math.round((payment.amountUsd || 0) * payload.exchangeRate * 100) / 100

          db.prepare(
            `INSERT INTO customer_ledger
               (id, customer_id, user_id, type, amount_usd, exchange_rate,
                payment_method, reference_code, amount_bs, created_at)
             VALUES (?, ?, ?, 'PAYMENT', ?, ?, ?, ?, ?, ?)`
          ).run(
            uuidv4(),
            payload.customerId,
            payload.userId,
            amountUsd,
            payload.exchangeRate,
            payment.method,
            payment.referenceCode || null,
            amountVes,
            new Date().toISOString()
          )
        }

        db.prepare('UPDATE customers SET balance = ROUND(balance - ?, 2) WHERE id = ?').run(
          totalPaidUsd,
          payload.customerId
        )
      })

      payCredit()

      return { success: true, data: { customerId: payload.customerId, amountPaid: totalPaidUsd } }
    } catch (error) {
      console.error('[customers:pay-credit] Error:', error)
      return { success: false, error: error.message }
    }
  })
}

// ─── Utilidades exportadas ────────────────────────────────────────────────────

/**
 * Valida el payload de customers:upsert.
 * @param {unknown} payload
 * @returns {string|null}
 */
export function validateCustomerPayload(payload) {
  if (!payload || typeof payload !== 'object') return 'El payload es inválido.'
  if (typeof payload.taxId !== 'string' || !payload.taxId.trim()) {
    return 'La Cédula/RIF es requerida.'
  }
  if (typeof payload.name !== 'string' || !payload.name.trim()) {
    return 'El nombre del cliente es requerido.'
  }
  if (payload.email && typeof payload.email === 'string' && payload.email.trim()) {
    // Validación básica de formato de email
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email.trim())) {
      return 'El formato del email no es válido.'
    }
  }
  return null
}
