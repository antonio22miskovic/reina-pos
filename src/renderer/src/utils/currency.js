/**
 * Utilidades de formateo y conversión de moneda para Nexa POS.
 * Todas las operaciones usan parseFloat + toFixed(2) para evitar
 * errores de punto flotante en operaciones monetarias.
 */

/**
 * Formatea un monto en dólares americanos.
 * @param {number} amount - Monto a formatear.
 * @returns {string} Ej: "$ 10.50"
 */
export function formatUSD(amount) {
  if (typeof amount !== 'number' || !isFinite(amount)) return '$ 0.00'
  return `$ ${parseFloat(amount.toFixed(2)).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`
}

/**
 * Formatea un monto en bolívares venezolanos.
 * @param {number} amount - Monto a formatear.
 * @returns {string} Ej: "365.50 Bs"
 */
export function formatVES(amount) {
  if (typeof amount !== 'number' || !isFinite(amount)) return '0.00 Bs'
  return `${parseFloat(amount.toFixed(2)).toLocaleString('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })} Bs`
}

/**
 * Convierte un monto en USD a bolívares usando la tasa de cambio dada.
 * Aplica toFixed(2) para evitar errores de punto flotante.
 * @param {number} usdAmount - Monto en dólares.
 * @param {number} rate - Tasa de cambio BCV (Bs por $1).
 * @returns {number} Monto en bolívares redondeado a 2 decimales.
 */
export function toVES(usdAmount, rate) {
  if (
    typeof usdAmount !== 'number' ||
    typeof rate !== 'number' ||
    !isFinite(usdAmount) ||
    !isFinite(rate) ||
    rate <= 0
  ) {
    return 0
  }
  // parseFloat elimina ceros innecesarios pero mantiene la precisión de 2 decimales
  return parseFloat((usdAmount * rate).toFixed(2))
}

/**
 * Convierte un monto en bolívares a USD usando la tasa de cambio dada.
 * @param {number} vesAmount - Monto en bolívares.
 * @param {number} rate - Tasa de cambio BCV (Bs por $1).
 * @returns {number} Monto en dólares redondeado a 2 decimales.
 */
export function toUSD(vesAmount, rate) {
  if (
    typeof vesAmount !== 'number' ||
    typeof rate !== 'number' ||
    !isFinite(vesAmount) ||
    !isFinite(rate) ||
    rate <= 0
  ) {
    return 0
  }
  return parseFloat((vesAmount / rate).toFixed(2))
}
