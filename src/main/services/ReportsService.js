/**
 * ReportsService.js
 * 
 * Task 26: Unified Fiscal Audit & Reporting - Generador de Reportes Legales.
 * 
 * Este servicio genera reportes contables y fiscales requeridos por la normativa venezolana:
 * - Libro de Ventas (CSV/Excel) con columnas legales SENIAT
 * - Resumenes de cierre fiscal
 * 
 * Columnas del Libro de Ventas (Venezuela - SENIAT):
 * 1. Fecha (dd/mm/aaaa)
 * 2. RIF Cliente (Formato: J-XXXXXXXX-X)
 * 3. Nombre Cliente (Razón social o nombre completo)
 * 4. Número de Factura Fiscal (UUID truncado a 8 chars)
 * 5. Número de Reporte Z (número secuencial del cierre)
 * 6. Base Imponible (monto sin IVA)
 * 7. Monto IVA Tasa General (16%)
 * 8. Monto IVA Tasa Reducida (8%)
 * 9. Monto IVA Tasa Adicional (31%)
 * 10. Monto Exento (0%)
 * 11. IGTF (3% sobre pagos en efectivo USD)
 * 12. Total Factura (incluye IVA + IGTF)
 * 13. Método de Pago Principal
 */

import { databaseManager } from '../db/databaseManager'

// Tasas de IVA definidas por la ley venezolana
export const IVA_RATES = {
  'G': 0.16,  // General 16%
  'R': 0.08,  // Reducida 8%
  'A': 0.31,  // Adicional 31%
  'E': 0.00   // Exento 0%
}

// Tasa de IGTF (3% para pagos en efectivo USD)
export const IGTF_RATE = 0.03

/**
 * Obtiene el libro de ventas filtrado por rango de fechas.
 * Genera un reporte CSV con las columnas legales exigidas por SENIAT.
 * 
 * @param {Object} params - Parámetros de consulta
 * @param {string} params.dateFrom - Fecha inicio (ISO 8601)
 * @param {string} params.dateTo - Fecha fin (ISO 8601)
 * @returns {Promise<{success: boolean, data?: Array, error?: string}>}
 */
export async function getSalesBook({ dateFrom, dateTo }) {
  if (!dateFrom || !dateTo) {
    return { success: false, error: 'dateFrom y dateTo son requeridos.' }
  }

  try {
    const db = databaseManager.getDb()

    // Query principal: ventas con items, pagos y datos del cliente
    const sales = db
      .prepare(
        `
        SELECT 
          s.id AS sale_id,
          s.created_at,
          s.total_usd,
          s.total_bs,
          s.exchange_rate,
          s.status,
          s.shift_id,
          cs.z_report_number,
          u.username AS cashier_name,
          c.id AS customer_id,
          c.full_name AS customer_name,
          c.tax_id AS customer_rif,
          c.identification_number AS customer_id_number
        FROM sales s
        JOIN users u ON u.id = s.user_id
        LEFT JOIN cash_shifts cs ON cs.id = s.shift_id
        LEFT JOIN customers c ON c.id = s.customer_id
        WHERE s.created_at >= ? AND s.created_at < ?
          AND s.status = 'completed'
        ORDER BY s.created_at ASC
        `
      )
      .all(dateFrom, dateTo)

    // Obtener items de venta con información de IVA
    const salesWithItems = await Promise.all(
      sales.map(async (sale) => {
        // Obtener items con tax_type del producto
        const items = db
          .prepare(
            `
            SELECT 
              si.quantity,
              si.price_usd,
              si.total_usd,
              p.name AS product_name,
              p.tax_type
            FROM sale_items si
            JOIN products p ON p.id = si.product_id
            WHERE si.sale_id = ?
            `
          )
          .all(sale.sale_id)

        // Obtener pagos
        const payments = db
          .prepare(
            `
            SELECT method, amount_usd, amount_bs, igtf_amount
            FROM sale_payments
            WHERE sale_id = ?
            `
          )
          .all(sale.sale_id)

        // Calcular breakdown de IVA
        const ivaBreakdown = calculateIVABreakdown(items)

        // Calcular IGTF total de la venta
        const totalIGTF = payments.reduce((sum, p) => sum + (p.igtf_amount || 0), 0)

        return {
          ...sale,
          items,
          payments,
          ivaBreakdown,
          totalIGTF
        }
      })
    )

    // Formatear para CSV
    const csvData = salesWithItems.map(formatSaleForCSV)

    return { success: true, data: csvData }
  } catch (error) {
    console.error('[getSalesBook] Error:', error)
    return { success: false, error: error.message }
  }
}

/**
 * Calcula el desglose de IVA por tasa para una venta.
 * @param {Array} items - Ítems de la venta
 * @returns {Object} { baseImponible, ivaG, ivaR, ivaA, montoExento }
 */
function calculateIVABreakdown(items) {
  let baseImponible = 0
  let ivaG = 0      // General 16%
  let ivaR = 0      // Reducida 8%
  let ivaA = 0      // Adicional 31%
  let montoExento = 0

  for (const item of items) {
    const subtotal = item.total_usd || 0
    const taxType = item.tax_type || 'G'
    const rate = IVA_RATES[taxType] || 0

    if (taxType === 'E') {
      // Exento
      montoExento += subtotal
    } else {
      // Gravado
      baseImponible += subtotal
      const iva = subtotal * rate
      if (taxType === 'G') ivaG += iva
      else if (taxType === 'R') ivaR += iva
      else if (taxType === 'A') ivaA += iva
    }
  }

  return {
    baseImponible: Math.round(baseImponible * 100) / 100,
    ivaG: Math.round(ivaG * 100) / 100,
    ivaR: Math.round(ivaR * 100) / 100,
    ivaA: Math.round(ivaA * 100) / 100,
    montoExento: Math.round(montoExento * 100) / 100
  }
}

/**
 * Formatea una venta para el formato CSV del Libro de Ventas.
 * @param {Object} sale - Venta con items y pagos
 * @returns {Object} Objeto formateado para CSV
 */
function formatSaleForCSV(sale) {
  // Formatear fecha dd/mm/aaaa
  const date = new Date(sale.created_at)
  const formattedDate = `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}/${date.getFullYear()}`

  // RIF del cliente (normalizar formato)
  const customerRIF = sale.customer_rif || sale.customer_id_number || 'SIN RIF'

  // Nombre del cliente
  const customerName = sale.customer_name || 'CONSUMIDOR FINAL'

  // Número de factura (8 primeros caracteres del UUID)
  const invoiceNumber = sale.sale_id.substring(0, 8).toUpperCase()

  // Número de Reporte Z
  const zReportNumber = sale.z_report_number || 'N/A'
  const totalInvoice = sale.total_usd || 0

  // Método de pago principal
  const mainPayment = sale.payments?.[0]?.method || 'N/A'
  const paymentLabel = getPaymentLabel(mainPayment)

  return {
    fecha: formattedDate,
    rifCliente: customerRIF,
    nombreCliente: customerName,
    numeroFactura: invoiceNumber,
    numeroReporteZ: zReportNumber,
    baseImponible: sale.ivaBreakdown.baseImponible,
    ivaG: sale.ivaBreakdown.ivaG,
    ivaR: sale.ivaBreakdown.ivaR,
    ivaA: sale.ivaBreakdown.ivaA,
    montoExento: sale.ivaBreakdown.montoExento,
    igtf: sale.totalIGTF,
    totalFactura: totalInvoice,
    metodoPago: paymentLabel
  }
}

/**
 * Obtiene etiqueta legible para método de pago.
 * @param {string} method - Código del método
 * @returns {string} Etiqueta legible
 */
function getPaymentLabel(method) {
  const labels = {
    'CASH_USD': 'Efectivo USD',
    'CASH_BS': 'Efectivo Bs',
    'PAGO_MOVIL': 'Pago Móvil',
    'ZELLE': 'Zelle',
    'CARD': 'Tarjeta Débito/Crédito',
    'CASHEA': 'Cashea',
    'CRYPTO': 'USDT / Crypto'
  }
  return labels[method] || method
}

/**
 * Escapa un valor para CSV (maneja comas, comillas y caracteres especiales)
 * @param {string|number} value
 * @returns {string}
 */
function escapeCSVField(value) {
  if (value === null || value === undefined) return ''
  const str = String(value)
  // Si contiene coma, comilla o salto de línea, envolver en comillas y escapar comillas
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return '"' + str.replace(/"/g, '""') + '"'
  }
  return str
}

/**
 * Genera el contenido CSV del Libro de Ventas.
 * Usa UTF-8 con BOM para compatibilidad con Excel y caracteres especiales.
 * @param {Array} data - Datos formateados
 * @returns {string} Contenido CSV con UTF-8 BOM
 */
export function generateSalesBookCSV(data) {
  const headers = [
    'Fecha',
    'RIF Cliente',
    'Nombre Cliente',
    'Numero de Factura',
    'Numero de Reporte Z',
    'Base Imponible',
    'IVA Tasa General (16%)',
    'IVA Tasa Reducida (8%)',
    'IVA Tasa Adicional (31%)',
    'Monto Exento',
    'IGTF (3%)',
    'Total Factura',
    'Metodo de Pago Principal'
  ]

  const rows = data.map(row => [
    escapeCSVField(row.fecha),
    escapeCSVField(row.rifCliente),
    escapeCSVField(row.nombreCliente),
    escapeCSVField(row.numeroFactura),
    escapeCSVField(row.numeroReporteZ),
    row.baseImponible.toFixed(2),
    row.ivaG.toFixed(2),
    row.ivaR.toFixed(2),
    row.ivaA.toFixed(2),
    row.montoExento.toFixed(2),
    row.igtf.toFixed(2),
    row.totalFactura.toFixed(2),
    escapeCSVField(row.metodoPago)
  ])

  // Calcular totales
  const totals = data.reduce(
    (acc, row) => ({
      baseImponible: acc.baseImponible + row.baseImponible,
      ivaG: acc.ivaG + row.ivaG,
      ivaR: acc.ivaR + row.ivaR,
      ivaA: acc.ivaA + row.ivaA,
      montoExento: acc.montoExento + row.montoExento,
      igtf: acc.igtf + row.igtf,
      totalFactura: acc.totalFactura + row.totalFactura
    }),
    { baseImponible: 0, ivaG: 0, ivaR: 0, ivaA: 0, montoExento: 0, igtf: 0, totalFactura: 0 }
  )

  const totalRow = [
    'TOTALES',
    '',
    '',
    '',
    '',
    totals.baseImponible.toFixed(2),
    totals.ivaG.toFixed(2),
    totals.ivaR.toFixed(2),
    totals.ivaA.toFixed(2),
    totals.montoExento.toFixed(2),
    totals.igtf.toFixed(2),
    totals.totalFactura.toFixed(2),
    ''
  ]

  // Construir CSV
  const csvContent = [
    headers.join(','),
    ...rows.map(row => row.join(',')),
    '',
    totalRow.join(',')
  ].join('\n')

  return csvContent
}

/**
 * Obtiene el resumen de ventas por período para auditoría.
 * @param {string} dateFrom - Fecha inicio
 * @param {string} dateTo - Fecha fin
 * @returns {Promise<{success: boolean, data?: Object, error?: string}>}
 */
export async function getSalesSummary({ dateFrom, dateTo }) {
  if (!dateFrom || !dateTo) {
    return { success: false, error: 'dateFrom y dateTo son requeridos.' }
  }

  try {
    const db = databaseManager.getDb()

    // Totales generales
    const totals = db
      .prepare(
        `
        SELECT 
          COUNT(*) AS totalTransactions,
          ROUND(COALESCE(SUM(total_usd), 0), 2) AS totalUsd,
          ROUND(COALESCE(SUM(total_bs), 0), 2) AS totalBs,
          ROUND(COALESCE(AVG(total_usd), 0), 2) AS averageSale
        FROM sales
        WHERE created_at >= ? AND created_at < ?
          AND status = 'completed'
        `
      )
      .get(dateFrom, dateTo)

    // Desglose por método de pago
    const paymentsByMethod = db
      .prepare(
        `
        SELECT 
          sp.method,
          ROUND(COALESCE(SUM(sp.amount_usd), 0), 2) AS totalUsd,
          ROUND(COALESCE(SUM(sp.amount_bs), 0), 2) AS totalBs,
          ROUND(COALESCE(SUM(sp.igtf_amount), 0), 2) AS totalIgtf
        FROM sale_payments sp
        JOIN sales s ON s.id = sp.sale_id
        WHERE s.created_at >= ? AND s.created_at < ?
          AND s.status = 'completed'
        GROUP BY sp.method
        `
      )
      .all(dateFrom, dateTo)

    // Desglose por tasa IVA
    const ivaByType = db
      .prepare(
        `
        SELECT 
          p.tax_type,
          ROUND(COALESCE(SUM(si.total_usd), 0), 2) AS baseImponible,
          ROUND(COALESCE(SUM(si.total_usd * 
            CASE p.tax_type 
              WHEN 'G' THEN 0.16 
              WHEN 'R' THEN 0.08 
              WHEN 'A' THEN 0.31 
              ELSE 0 
            END), 0), 2) AS ivaMonto
        FROM sale_items si
        JOIN products p ON p.id = si.product_id
        JOIN sales s ON s.id = si.sale_id
        WHERE s.created_at >= ? AND s.created_at < ?
          AND s.status = 'completed'
        GROUP BY p.tax_type
        `
      )
      .all(dateFrom, dateTo)

    // Total IGTF del período
    const igtfTotal = db
      .prepare(
        `
        SELECT ROUND(COALESCE(SUM(sp.igtf_amount), 0), 2) AS totalIgtf
        FROM sale_payments sp
        JOIN sales s ON s.id = sp.sale_id
        WHERE s.created_at >= ? AND s.created_at < ?
          AND s.status = 'completed'
          AND sp.method = 'CASH_USD'
        `
      )
      .get(dateFrom, dateTo)

    return {
      success: true,
      data: {
        totals,
        paymentsByMethod,
        ivaByType,
        igtfTotal: igtfTotal.totalIgtf
      }
    }
  } catch (error) {
    console.error('[getSalesSummary] Error:', error)
    return { success: false, error: error.message }
  }
}

/**
 * Obtiene datos diarios de ventas para gráficos de tendencia.
 * @param {string} dateFrom - Fecha inicio
 * @param {string} dateTo - Fecha fin
 * @returns {Promise<{success: boolean, data?: Array, error?: string}>}
 */
export async function getDailySalesData({ dateFrom, dateTo }) {
  if (!dateFrom || !dateTo) {
    return { success: false, error: 'dateFrom y dateTo son requeridos.' }
  }

  try {
    const db = databaseManager.getDb()

    // Obtener datos diarios de IVA e IGTF
    const dailyData = db
      .prepare(
        `
        SELECT 
          DATE(s.created_at) AS date,
          ROUND(COALESCE(SUM(
            CASE p.tax_type 
              WHEN 'G' THEN si.total_usd * 0.16
              WHEN 'R' THEN si.total_usd * 0.08
              WHEN 'A' THEN si.total_usd * 0.31
              ELSE 0
            END
          ), 0), 2) AS iva,
          ROUND(COALESCE(SUM(sp.igtf_amount), 0), 2) AS igtf
        FROM sales s
        JOIN sale_items si ON si.sale_id = s.id
        JOIN products p ON p.id = si.product_id
        LEFT JOIN sale_payments sp ON sp.sale_id = s.id
        WHERE s.created_at >= ? AND s.created_at < ?
          AND s.status = 'completed'
        GROUP BY DATE(s.created_at)
        ORDER BY date ASC
        `
      )
      .all(dateFrom, dateTo)

    return {
      success: true,
      data: dailyData
    }
  } catch (error) {
    console.error('[getDailySalesData] Error:', error)
    return { success: false, error: error.message }
  }
}

/**
 * Obtiene el número secuencial del próximo Reporte Z.
 * @returns {Promise<number>} Número de Z secuencial
 */
export async function getNextZReportNumber() {
  try {
    const db = databaseManager.getDb()

    // Cuenta turnos cerrados con z_report_number
    const result = db
      .prepare(
        `SELECT MAX(z_report_number) AS lastZ FROM cash_shifts WHERE z_report_number IS NOT NULL`
      )
      .get()

    const lastZ = result?.lastZ || 0
    return lastZ + 1
  } catch (error) {
    console.error('[getNextZReportNumber] Error:', error)
    return 1 // Valor por defecto si falla
  }
}

export default {
  getSalesBook,
  generateSalesBookCSV,
  getSalesSummary,
  getDailySalesData,
  getNextZReportNumber,
  IVA_RATES,
  IGTF_RATE
}