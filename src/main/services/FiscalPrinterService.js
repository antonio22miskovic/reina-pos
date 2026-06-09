/**
 * FiscalPrinterService.js
 * 
 * Task 25: Fiscal Spooler Driver para impresoras The Factory HKA.
 * Traduce las ventas de Nexa POS a comandos de texto (.txt) para el Spooler.
 * 
 * Formato de comandos:
 * - Precios: 10 dígitos, sin puntos, ceros a la izquierda (15.50 -> 0000001550)
 * - Cantidad: 8 dígitos (5 enteros, 3 decimales) (1 -> 00001000, 2.5 -> 00002500)
 * - Tasas IVA: G(16%)->i01, R(8%)->i02, E(0%)->i00, A(31%)->i03
 * - IGTF (3%): comando D**0300 para pagos CASH_USD
 */

import fs from 'fs'
import path from 'path'
import { v4 as uuidv4 } from 'uuid'

// Constantes de formato
const PRICE_DIGITS = 10    // 10 dígitos para precios
const QTY_DIGITS = 8       // 8 dígitos para cantidad (5 enteros, 3 decimales)
const IGTF_RATE = 0.03     // 3% IGTF

// Ruta del spooler HKA (configurable)
export const DEFAULT_SPOOLER_PATH = 'C:/HKA/IntSpooler/pnd'

// Mapeo de tasas de IVA a códigos del spooler
export const TAX_CODE_MAP = {
  'G': 'i01',  // General 16%
  'R': 'i02',  // Reducida 8%
  'E': 'i00',  // Exento 0%
  'A': 'i03'   // Adicional 31%
}

// Métodos de pago que generan IGTF
const IGTF_APPLICABLE_METHODS = ['CASH_USD', 'CRYPTO']

/**
 * Formatea un precio a 10 dígitos sin puntos ni comas.
 * Ejemplo: 15.50 -> "0000001550"
 * @param {number} price - Precio en formato decimal
 * @returns {string} Precio formateado con 10 dígitos
 */
export function formatPrice(price) {
  if (typeof price !== 'number' || isNaN(price) || price < 0) {
    return '0'.repeat(PRICE_DIGITS)
  }
  // Convierte a centavos (multiplica por 100 y redondea)
  const cents = Math.round(price * 100)
  const formatted = cents.toString().padStart(PRICE_DIGITS, '0')
  return formatted.slice(-PRICE_DIGITS) // Asegura exactamente 10 dígitos
}

/**
 * Formatea una cantidad a 8 dígitos (5 enteros, 3 decimales).
 * Ejemplo: 1 -> "00001000", 2.5 -> "00002500"
 * @param {number} quantity - Cantidad del producto
 * @returns {string} Cantidad formateada con 8 dígitos
 */
export function formatQuantity(quantity) {
  if (typeof quantity !== 'number' || isNaN(quantity) || quantity < 0) {
    return '0'.repeat(QTY_DIGITS)
  }
  // Multiplica por 1000 para obtener 3 decimales y redondea
  const scaled = Math.round(quantity * 1000)
  const formatted = scaled.toString().padStart(QTY_DIGITS, '0')
  return formatted.slice(-QTY_DIGITS) // Asegura exactamente 8 dígitos
}

/**
 * Obtiene el código de tasa IVA para el spooler.
 * @param {string} taxType - Tipo de IVA (G, R, E, A)
 * @returns {string} Código de tasa para el spooler
 */
export function getTaxCode(taxType) {
  return TAX_CODE_MAP[taxType] || TAX_CODE_MAP['E'] // Default: Exento
}

/**
 * Calcula el monto de IGTF (3%) sobre el monto en USD.
 * @param {number} amountUsd - Monto en dólares
 * @returns {number} Monto de IGTF redondeado a 2 decimales
 */
export function calculateIGTF(amountUsd) {
  if (typeof amountUsd !== 'number' || isNaN(amountUsd) || amountUsd <= 0) {
    return 0
  }
  return Math.round(amountUsd * IGTF_RATE * 100) / 100
}

/**
 * Genera la cadena de comandos para el spooler HKA.
 * @param {Object} saleData - Datos de la venta
 * @param {Array} saleData.items - Ítems de la venta [{productName, quantity, priceUsd, taxType, ...}]
 * @param {Array} saleData.payments - Pagos [{method, amountUsd, amountVes, ...}]
 * @param {Object} saleData.totals - Totales {subtotalUsd, taxUsd, totalUsd, totalVes, exchangeRate}
 * @returns {string} Cadena de comandos para el spooler
 */
export function generateFiscalCommand(saleData) {
  const lines = []
  
  // Encabezado de la factura
  lines.push('H**NEXA POS - FACTURA FISCAL')
  lines.push(`F**${new Date().toISOString().split('T')[0].replace(/-/g, '')}`)
  lines.push('')

  // Ítems de la venta
  for (const item of saleData.items) {
    const taxCode = getTaxCode(item.taxType || 'G')
    const qtyFormatted = formatQuantity(item.quantity)
    const priceFormatted = formatPrice(item.priceUsd || 0)
    
    // Formato: CódigoIVA|Cantidad|Price|Descripción
    // Ejemplo: i01|00001000|0000001550|Coca Cola 350ml
    const description = (item.productName || 'Producto').substring(0, 30).padEnd(30)
    lines.push(`${taxCode}|${qtyFormatted}|${priceFormatted}|${description}`)
  }

  lines.push('')

  // Subtotal
  const subtotalFormatted = formatPrice(saleData.totals?.subtotalUsd || 0)
  lines.push(`S**${subtotalFormatted}`)

  // Impuestos IVA
  if (saleData.totals?.taxUsd && saleData.totals.taxUsd > 0) {
    const taxFormatted = formatPrice(saleData.totals.taxUsd)
    lines.push(`T**${taxFormatted}`)
  }

  // IGTF: si hay pagos en efectivo USD, agregar recargo del 3%
  const hasUsdCash = saleData.payments?.some(p => IGTF_APPLICABLE_METHODS.includes(p.method))
  if (hasUsdCash) {
    const igtfAmount = saleData.totals?.igtfUsd || 0
    if (igtfAmount > 0) {
      const igtfFormatted = formatPrice(igtfAmount)
      lines.push('D**0300') // Comando de recargo IGTF 3%
      lines.push(`I**${igtfFormatted}`) // Monto IGTF
    }
  }

  lines.push('')

  // Total
  const totalFormatted = formatPrice(saleData.totals?.totalUsd || 0)
  lines.push(`101|${totalFormatted}`) // 101 = Comando de cierre

  // Pagos
  for (const payment of saleData.payments || []) {
    const methodCode = payment.method || 'CASH_BS'
    const amountFormatted = formatPrice(payment.amountUsd || payment.amountVes || 0)
    lines.push(`P**${methodCode}|${amountFormatted}`)
  }

  lines.push('')
  lines.push('END')

  return lines.join('\n')
}

/**
 * Escribe el archivo de comandos en la carpeta del spooler HKA.
 * @param {string} fiscalCommand - Cadena de comandos generada
 * @param {string} spoolerPath - Ruta del spooler (opcional)
 * @returns {Promise<{success: boolean, filePath?: string, error?: string}>}
 */
export async function writeFiscalFile(fiscalCommand, spoolerPath = DEFAULT_SPOOLER_PATH) {
  try {
    // Verifica que la ruta del spooler existe
    if (!fs.existsSync(spoolerPath)) {
      // Intenta crear la carpeta si no existe
      try {
        fs.mkdirSync(spoolerPath, { recursive: true })
      } catch (mkdirError) {
        return {
          success: false,
          error: `Carpeta del spooler no encontrada: ${spoolerPath}. Error: ${mkdirError.message}`
        }
      }
    }

    // Genera nombre de archivo único
    const timestamp = Date.now()
    const fileName = `FISCAL_${timestamp}.txt`
    const filePath = path.join(spoolerPath, fileName)

    // Escribe el archivo
    fs.writeFileSync(filePath, fiscalCommand, 'utf8')

    return {
      success: true,
      filePath,
      fileName
    }
  } catch (error) {
    return {
      success: false,
      error: `Error al escribir archivo fiscal: ${error.message}`
    }
  }
}

/**
 * Procesa una venta completa: genera comandos y guarda archivo.
 * @param {Object} saleDetails - Detalles completos de la venta desde la DB
 * @param {Object} saleDetails.sale - Cabecera de la venta
 * @param {Array} saleDetails.items - Ítems de la venta
 * @param {Array} saleDetails.payments - Pagos de la venta
 * @param {Object} options - Opciones adicionales
 * @param {string} options.spoolerPath - Ruta del spooler (opcional)
 * @returns {Promise<{success: boolean, filePath?: string, fileName?: string, error?: string}>}
 */
export async function processFiscalPrint(saleDetails, options = {}) {
  // Enriquecer items con información de tasa IVA desde la DB
  const db = require('../db/databaseManager').databaseManager.getDb()
  
  // Obtener información de productos para saber su tax_type
  const itemsWithTax = []
  for (const item of saleDetails.items) {
    let taxType = 'G' // Default: General
    let productName = item.product_name
    
    try {
      const product = db.prepare('SELECT tax_type, name FROM products WHERE id = ?').get(item.product_id)
      if (product) {
        taxType = product.tax_type || 'G'
        productName = product.name
      }
    } catch (e) {
      // Si falla, usar valores por defecto
    }

    itemsWithTax.push({
      productId: item.product_id,
      productName: productName,
      quantity: item.quantity,
      priceUsd: item.price_usd,
      taxType: taxType
    })
  }

  // Calcular totales
  const subtotalUsd = itemsWithTax.reduce((sum, item) => sum + (item.priceUsd * item.quantity), 0)
  
  // Calcular IVA por item
  let totalTaxUsd = 0
  for (const item of itemsWithTax) {
    const taxRate = getTaxRate(item.taxType)
    const itemSubtotal = item.priceUsd * item.quantity
    totalTaxUsd += itemSubtotal * taxRate
  }
  totalTaxUsd = Math.round(totalTaxUsd * 100) / 100

  // Calcular IGTF si hay pago en efectivo USD
  let totalIgtfUsd = 0
  const hasUsdCash = saleDetails.payments?.some(p => IGTF_APPLICABLE_METHODS.includes(p.method))
  if (hasUsdCash) {
    const totalPaidUsd = saleDetails.payments.reduce((sum, p) => sum + (p.amount_usd || 0), 0)
    totalIgtfUsd = calculateIGTF(totalPaidUsd)
  }

  const totalUsd = subtotalUsd + totalTaxUsd + totalIgtfUsd

  const saleData = {
    items: itemsWithTax,
    payments: saleDetails.payments.map(p => ({
      method: p.method,
      amountUsd: p.amount_usd,
      amountVes: p.amount_bs
    })),
    totals: {
      subtotalUsd,
      taxUsd: totalTaxUsd,
      igtfUsd: totalIgtfUsd,
      totalUsd,
      exchangeRate: saleDetails.sale?.exchange_rate || 1
    }
  }

  // Generar comandos fiscales
  const fiscalCommand = generateFiscalCommand(saleData)

  // Escribir archivo
  return writeFiscalFile(fiscalCommand, options.spoolerPath || DEFAULT_SPOOLER_PATH)
}

/**
 * Obtiene la tasa de IVA decimal a partir del tipo.
 * @param {string} taxType - Tipo de IVA (G, R, E, A)
 * @returns {number} Tasa decimal del IVA
 */
function getTaxRate(taxType) {
  const rates = {
    'G': 0.16,  // General 16%
    'R': 0.08,  // Reducida 8%
    'E': 0.00,  // Exento 0%
    'A': 0.31   // Adicional 31%
  }
  return rates[taxType] || 0.16
}

/**
 * Genera comando de Reporte X (lectura sin cierre).
 * Comando HKA: I0X - Imprime reporte de ventas del día sin cerrar el turno.
 * @param {Object} summaryData - Datos del resumen del turno
 * @returns {string} Comando fiscal para Reporte X
 */
export function generateXReportCommand(summaryData) {
  const lines = []
  const now = new Date()
  const dateStr = now.toISOString().split('T')[0].replace(/-/g, '')
  const timeStr = now.toTimeString().substring(0, 5).replace(':', '')

  lines.push('I0X') // Comando de Reporte X
  lines.push(`H**NEXA POS - REPORTE X (LECTURA)`)
  lines.push(`F**${dateStr}`)
  lines.push(`T**${timeStr}`)

  // Resumen de ventas
  if (summaryData.totalSalesUsd) {
    const totalFormatted = formatPrice(summaryData.totalSalesUsd)
    lines.push(`S**${totalFormatted}`) // Subtotal
    lines.push(`T**${formatPrice(summaryData.totalTaxUsd || 0)}`) // IVA
    lines.push(`101|${formatPrice(summaryData.totalSalesUsd)}`) // Total
  }

  // Conteo de transacciones
  lines.push(`N**${String(summaryData.totalTransactions || 0).padStart(6, '0')}`)

  lines.push('END')

  return lines.join('\n')
}

/**
 * Genera comando de Reporte Z (cierre definitivo de jornada).
 * Comando HKA: I0Z - Cierra el día fiscal y emite reporte Z.
 * @param {Object} summaryData - Datos del resumen del turno
 * @param {number} zReportNumber - Número secuencial del Reporte Z
 * @returns {string} Comando fiscal para Reporte Z
 */
export function generateZReportCommand(summaryData, zReportNumber) {
  const lines = []
  const now = new Date()
  const dateStr = now.toISOString().split('T')[0].replace(/-/g, '')
  const timeStr = now.toTimeString().substring(0, 5).replace(':', '')

  lines.push('I0Z') // Comando de Reporte Z (CIERRE DEFINITIVO)
  lines.push(`H**NEXA POS - REPORTE Z (CIERRE)`)
  lines.push(`F**${dateStr}`)
  lines.push(`T**${timeStr}`)
  lines.push(`Z**${String(zReportNumber).padStart(4, '0')}`) // Número de Z

  // Resumen de ventas
  if (summaryData.totalSalesUsd) {
    const totalFormatted = formatPrice(summaryData.totalSalesUsd)
    lines.push(`S**${totalFormatted}`) // Subtotal
    lines.push(`T**${formatPrice(summaryData.totalTaxUsd || 0)}`) // IVA
    lines.push(`101|${formatPrice(summaryData.totalSalesUsd)}`) // Total
  }

  // Conteo de transacciones
  lines.push(`N**${String(summaryData.totalTransactions || 0).padStart(6, '0')}`)

  // Desglose por método de pago
  if (summaryData.paymentsByMethod) {
    for (const pm of summaryData.paymentsByMethod) {
      const methodCode = pm.method || 'CASH_BS'
      const amountFormatted = formatPrice(pm.totalUsd || 0)
      lines.push(`P**${methodCode}|${amountFormatted}`)
    }
  }

  lines.push('END')

  return lines.join('\n')
}

/**
 * Procesa el cierre fiscal (Report Z).
 * @param {Object} summaryData - Datos del resumen del turno
 * @param {number} zReportNumber - Número secuencial del Reporte Z
 * @param {string} spoolerPath - Ruta del spooler (opcional)
 * @returns {Promise<{success: boolean, filePath?: string, fileName?: string, error?: string, zReportNumber?: number}>}
 */
export async function processFiscalClosure(summaryData, zReportNumber, spoolerPath = DEFAULT_SPOOLER_PATH) {
  const fiscalCommand = generateZReportCommand(summaryData, zReportNumber)
  const result = await writeFiscalFile(fiscalCommand, spoolerPath)

  if (result.success) {
    return {
      ...result,
      zReportNumber,
      command: fiscalCommand
    }
  }

  return {
    success: false,
    error: result.error || 'Error al generar Reporte Z',
    zReportNumber
  }
}

/**
 * Procesa el Reporte X (lectura sin cierre).
 * @param {Object} summaryData - Datos del resumen del turno
 * @param {string} spoolerPath - Ruta del spooler (opcional)
 * @returns {Promise<{success: boolean, filePath?: string, fileName?: string, error?: string}>}
 */
export async function processFiscalXReport(summaryData, spoolerPath = DEFAULT_SPOOLER_PATH) {
  const fiscalCommand = generateXReportCommand(summaryData)
  return writeFiscalFile(fiscalCommand, spoolerPath)
}

export default {
  formatPrice,
  formatQuantity,
  getTaxCode,
  calculateIGTF,
  generateFiscalCommand,
  generateXReportCommand,
  generateZReportCommand,
  processFiscalClosure,
  processFiscalXReport,
  writeFiscalFile,
  processFiscalPrint,
  TAX_CODE_MAP,
  DEFAULT_SPOOLER_PATH
}