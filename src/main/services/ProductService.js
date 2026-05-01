import { databaseManager } from '../db/databaseManager'

/**
 * ProductService - Lógica de negocio para productos y ofertas programadas.
 * Maneja el cálculo de descuentos y la búsqueda de ofertas activas.
 */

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
 * Enriches a product with its active offer information.
 * Adds original_price, final_price, has_active_offer, and offer_label.
 *
 * @param {object} product - Product object from database
 * @returns {object} Product with offer information enriched
 */
export function enrichWithOffer(product) {
  if (!product) return null

  const offer = findActiveOffer(product.id)

  if (!offer) {
    return {
      ...product,
      original_price: product.price_usd,
      final_price: product.price_usd,
      has_active_offer: false,
      offer_label: null
    }
  }

  const originalPrice = product.price_usd
  const finalPrice = calculateDiscount(originalPrice, offer)
  const offerLabel = getOfferLabel(offer)

  return {
    ...product,
    original_price: originalPrice,
    final_price: finalPrice,
    has_active_offer: true,
    offer_label: offerLabel
  }
}

/**
 * Enriches a list of products with their active offers.
 *
 * @param {Array} products - Array of product objects
 * @returns {Array} Array of products with offer information enriched
 */
export function enrichProductsWithOffers(products) {
  if (!Array.isArray(products)) return []

  return products.map((product) => enrichWithOffer(product))
}

export const ProductService = {
  calculateDiscount,
  getOfferLabel,
  findActiveOffer,
  enrichWithOffer,
  enrichProductsWithOffers
}

export default ProductService