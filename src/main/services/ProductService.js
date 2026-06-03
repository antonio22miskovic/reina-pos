import { databaseManager } from '../db/databaseManager'

/**
 * ProductService - Lógica de negocio para productos y ofertas programadas.
 * Maneja el cálculo de descuentos y la búsqueda de ofertas activas.
 */

// Task 24: Alícuotas de IVA según tipo de producto
export const TAX_TYPES = {
  G: { name: 'General', percent: 16 },      // 16%
  R: { name: 'Reducida', percent: 8 },      // 8%
  E: { name: 'Exento', percent: 0 },        // 0%
  A: { name: 'Adicional', percent: 31 }     // 31%
}

// Task 24: IGTF (Impuesto sobre Grandes Transacciones Financieras)
// Aplica solo en pagos en efectivo USD o criptomonedas
export const IGTF_RATE = 0.03 // 3%

/**
 * Calcula el monto de IVA para un producto.
 * 
 * @param {number} price - Precio base del producto (sin IVA)
 * @param {string} taxType - Tipo de IVA ('G', 'R', 'E', 'A')
 * @returns {object} Objeto con base, tax_percent y tax_amount
 */
export function calculateTax(price, taxType) {
  const taxConfig = TAX_TYPES[taxType] || TAX_TYPES.G
  const taxPercent = taxConfig.percent
  const taxAmount = Math.round(price * (taxPercent / 100) * 100) / 100
  
  return {
    base: price,
    tax_percent: taxPercent,
    tax_amount: taxAmount
  }
}

/**
 * Calcula el monto de IGTF sobre un pago en efectivo USD o crypto.
 * 
 * @param {number} amount - Monto del pago en USD
 * @returns {number} Monto de IGTF calculado (redondeado a 2 decimales)
 */
export function calculateIGTF(amount) {
  if (!amount || amount <= 0) return 0
  return Math.round(amount * IGTF_RATE * 100) / 100
}

/**
 * Calcula el precio final aplicando una oferta programada.
 * Usa redondeo a 2 decimales para evitar errores de punto flotante de JS.
 *
 * @param {number} originalPrice - Precio original del producto en USD
 * @param {object} offer - Objeto de oferta con discount_type y discount_value
 * @returns {number} Precio final con descuento aplicado
 */
export function calculateDiscount(originalPrice, offer) {
  if (!offer || typeof offer !== 'object') {
    return Math.round(originalPrice * 100) / 100
  }

  const { discount_type, discount_value } = offer

  if (discount_type === 'percentage') {
    // Descuento porcentual: price * (1 - value / 100)
    const discount = originalPrice * (1 - discount_value / 100)
    return Math.round(discount * 100) / 100
  } else if (discount_type === 'fixed') {
    // Descuento fijo: price - value (no puede ser menor a 0)
    const finalPrice = originalPrice - discount_value
    return Math.round(Math.max(0, finalPrice) * 100) / 100
  }

  return Math.round(originalPrice * 100) / 100
}

/**
 * Genera la etiqueta de descuento para mostrar en la UI.
 *
 * @param {object} offer - Objeto de oferta
 * @returns {string} Etiqueta formateada (ej: "-20%" o "-$5")
 */
export function getOfferLabel(offer) {
  if (!offer) return null

  const { discount_type, discount_value } = offer

  if (discount_type === 'percentage') {
    return `-${Math.round(discount_value)}%`
  } else if (discount_type === 'fixed') {
    return `-$${Math.round(discount_value * 100) / 100}`
  }

  return null
}

/**
 * Busca una oferta activa para un producto específico.
 * Consulta la tabla 'product_offers' buscando donde:
 * - is_active = 1
 * - La fecha actual está entre start_date y end_date
 * Si hay múltiples ofertas, prioriza la que tenga la end_date más cercana.
 *
 * @param {string} productId - ID del producto
 * @returns {object|null} La oferta activa encontrada o null
 */
export function findActiveOffer(productId) {
  if (!productId) return null

  try {
    const db = databaseManager.getDb()
    const now = new Date().toISOString()

    // Busca ofertas activas donde la fecha actual está dentro del rango
    // Ordena por end_date ASC para priorizar la que termina más pronto
    const offers = db
      .prepare(
        `SELECT * FROM product_offers
         WHERE product_id = ?
           AND is_active = 1
           AND start_date <= ?
           AND end_date >= ?
         ORDER BY end_date ASC
         LIMIT 1`
      )
      .all(productId, now, now)

    return offers.length > 0 ? offers[0] : null
  } catch (error) {
    // Si la tabla no existe (migración pendiente), retorna null
    console.warn('[ProductService] Tabla product_offers no encontrada:', error.message)
    return null
  }
}

/**
 * Enriches a product with its active offer information and tax data.
 * Adds original_price, final_price, has_active_offer, offer_label, and tax info.
 *
 * @param {object} product - Product object from database
 * @returns {object} Product with offer and tax information enriched
 */
export function enrichWithOffer(product) {
  if (!product) return null

  // Task 24: Calcular información de impuestos
  const taxType = product.tax_type || 'G'
  const basePrice = product.price_usd
  const taxInfo = calculateTax(basePrice, taxType)

  // Buscar oferta activa
  const offer = findActiveOffer(product.id)

  if (!offer) {
    return {
      ...product,
      original_price: basePrice,
      final_price: basePrice,
      has_active_offer: false,
      offer_label: null,
      // Task 24: Información de impuestos
      tax_type: taxType,
      tax_name: TAX_TYPES[taxType]?.name || 'General',
      tax_percent: taxInfo.tax_percent,
      tax_amount: taxInfo.tax_amount,
      price_with_tax: Math.round((basePrice + taxInfo.tax_amount) * 100) / 100
    }
  }

  // Aplicar descuento de oferta
  const originalPrice = basePrice
  const finalPrice = calculateDiscount(originalPrice, offer)
  const offerLabel = getOfferLabel(offer)

  // Recalcular impuestos sobre el precio con descuento
  const taxAfterDiscount = calculateTax(finalPrice, taxType)

  return {
    ...product,
    original_price: originalPrice,
    final_price: finalPrice,
    has_active_offer: true,
    offer_label: offerLabel,
    // Task 24: Información de impuestos
    tax_type: taxType,
    tax_name: TAX_TYPES[taxType]?.name || 'General',
    tax_percent: taxAfterDiscount.tax_percent,
    tax_amount: taxAfterDiscount.tax_amount,
    price_with_tax: Math.round((finalPrice + taxAfterDiscount.tax_amount) * 100) / 100
  }
}

/**
 * Busca ofertas activas para múltiples productos en una sola consulta batch.
 * Elimina el problema N+1 usando IN (?, ?, ...) en lugar de queries individuales.
 *
 * @param {Array<string>} productIds - Array de IDs de productos
 * @returns {Map<string, object>} Map de productId → oferta activa (o undefined si no tiene)
 */
export function findActiveOffersBatch(productIds) {
  if (!Array.isArray(productIds) || productIds.length === 0) {
    return new Map()
  }

  try {
    const db = databaseManager.getDb()
    const now = new Date().toISOString()

    // Construye placeholders dinámicos: (?, ?, ?, ...)
    const placeholders = productIds.map(() => '?').join(', ')

    // Consulta batch: trae todas las ofertas activas para los productos en una sola query
    const offers = db
      .prepare(
        `SELECT * FROM product_offers
         WHERE product_id IN (${placeholders})
           AND is_active = 1
           AND start_date <= ?
           AND end_date >= ?
         ORDER BY product_id, end_date ASC`
      )
      .all(...productIds, now, now)

    // Agrupa por product_id y selecciona la primera (end_date más cercana)
    const offersMap = new Map()
    for (const offer of offers) {
      if (!offersMap.has(offer.product_id)) {
        offersMap.set(offer.product_id, offer)
      }
    }

    return offersMap
  } catch (error) {
    console.warn('[ProductService] Tabla product_offers no encontrada:', error.message)
    return new Map()
  }
}

/**
 * Enriches a list of products with their active offers.
 * Usa consulta batch para eliminar el problema N+1.
 *
 * @param {Array} products - Array of product objects
 * @returns {Array} Array of products with offer information enriched
 */
export function enrichProductsWithOffers(products) {
  if (!Array.isArray(products) || products.length === 0) return []

  // Batch query: una sola consulta para todos los productos
  const productIds = products.map((p) => p.id)
  const offersMap = findActiveOffersBatch(productIds)

  // Enriquece cada producto con su oferta (si existe)
  return products.map((product) => {
    const taxType = product.tax_type || 'G'
    const basePrice = product.price_usd
    const taxInfo = calculateTax(basePrice, taxType)

    const offer = offersMap.get(product.id)

    if (!offer) {
      return {
        ...product,
        original_price: basePrice,
        final_price: basePrice,
        has_active_offer: false,
        offer_label: null,
        tax_type: taxType,
        tax_name: TAX_TYPES[taxType]?.name || 'General',
        tax_percent: taxInfo.tax_percent,
        tax_amount: taxInfo.tax_amount,
        price_with_tax: Math.round((basePrice + taxInfo.tax_amount) * 100) / 100
      }
    }

    const finalPrice = calculateDiscount(basePrice, offer)
    const offerLabel = getOfferLabel(offer)
    const taxAfterDiscount = calculateTax(finalPrice, taxType)

    return {
      ...product,
      original_price: basePrice,
      final_price: finalPrice,
      has_active_offer: true,
      offer_label: offerLabel,
      tax_type: taxType,
      tax_name: TAX_TYPES[taxType]?.name || 'General',
      tax_percent: taxAfterDiscount.tax_percent,
      tax_amount: taxAfterDiscount.tax_amount,
      price_with_tax: Math.round((finalPrice + taxAfterDiscount.tax_amount) * 100) / 100
    }
  })
}

export const ProductService = {
  calculateDiscount,
  getOfferLabel,
  findActiveOffer,
  findActiveOffersBatch,
  enrichWithOffer,
  enrichProductsWithOffers,
  calculateTax,
  calculateIGTF,
  TAX_TYPES,
  IGTF_RATE
}

export default ProductService