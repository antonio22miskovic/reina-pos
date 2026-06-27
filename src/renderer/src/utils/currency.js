/**
 * Utilidades de formateo y conversiÃ³n de moneda para Reina POS.
 * Todas las operaciones usan parseFloat + toFixed(2) para evitar
 * errores de punto flotante en operaciones monetarias.
 */

/**
 * Formatea un monto en dÃ³lares americanos.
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
 * Formatea un monto en bolÃ­vares venezolanos.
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
 * Convierte un monto en USD a bolÃ­vares usando la tasa de cambio dada.
 * Aplica toFixed(2) para evitar errores de punto flotante.
 * @param {number} usdAmount - Monto en dÃ³lares.
 * @param {number} rate - Tasa de cambio BCV (Bs por $1).
 * @returns {number} Monto en bolÃ­vares redondeado a 2 decimales.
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
  // parseFloat elimina ceros innecesarios pero mantiene la precisiÃ³n de 2 decimales
  return parseFloat((usdAmount * rate).toFixed(2))
}

/**
 * Convierte un monto en bolÃ­vares a USD usando la tasa de cambio dada.
 * @param {number} vesAmount - Monto en bolÃ­vares.
 * @param {number} rate - Tasa de cambio BCV (Bs por $1).
 * @returns {number} Monto en dÃ³lares redondeado a 2 decimales.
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
