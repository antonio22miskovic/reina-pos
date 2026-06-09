/**
 * Utilidades de cálculo para el modal de pago multimoneda.
 * Todas las operaciones usan redondeo a 2 decimales para evitar
 * errores de punto flotante en JavaScript.
 */

/**
 * Convierte un monto en Bs a USD usando la tasa de cambio.
 * @param {number} amountVes - Monto en bolívares.
 * @param {number} rate - Tasa BCV (Bs por $1 USD).
 * @returns {number} Equivalente en USD redondeado a 2 decimales.
 */
export function vesToUsd(amountVes, rate) {
  if (!rate || rate <= 0) return 0
  return Math.round((amountVes / rate) * 100) / 100
}

/**
 * Convierte un monto en USD a Bs usando la tasa de cambio.
 * @param {number} amountUsd - Monto en dólares.
 * @param {number} rate - Tasa BCV (Bs por $1 USD).
 * @returns {number} Equivalente en Bs redondeado a 2 decimales.
 */
export function usdToVes(amountUsd, rate) {
  return Math.round(amountUsd * rate * 100) / 100
}

/**
 * Calcula el resumen de pago dado un conjunto de métodos y montos.
 * Convierte todos los pagos en VES a USD para comparar con el total.
 *
 * @param {object} inputs - Montos ingresados por el cajero.
 * @param {number} inputs.cashUsd - Efectivo en USD.
 * @param {number} inputs.cashVes - Efectivo en Bs.
 * @param {number} inputs.pagoMovilVes - Pago Móvil en Bs.
 * @param {number} inputs.posVes - Punto de venta (tarjeta) en Bs.
 * @param {number} inputs.casheaVes - Cashea en Bs.
 * @param {number} inputs.cryptoUsd - USDT/Crypto en USD.
 * @param {number} inputs.zelleUsd - Zelle en USD.
 * @param {number} subtotalUsd - Total a cobrar en USD.
 * @param {number} rate - Tasa BCV activa.
 * @returns {{ totalPaidUsd, differenceUsd, changeUsd, changeVes, isPaid }}
 */
export function calculatePaymentSummary(inputs, subtotalUsd, rate) {
  const { cashUsd = 0, cashVes = 0, pagoMovilVes = 0, posVes = 0, casheaVes = 0, zelleUsd = 0, cryptoUsd = 0 } = inputs

  // Suma todos los pagos convertidos a USD
  const totalPaidUsd = Math.round((
    cashUsd +
    zelleUsd +
    cryptoUsd +
    vesToUsd(cashVes, rate) +
    vesToUsd(pagoMovilVes, rate) +
    vesToUsd(posVes, rate) +
    vesToUsd(casheaVes, rate)
  ) * 100) / 100

  // Diferencia: positiva = vuelto, negativa = falta dinero
  const differenceUsd = Math.round((totalPaidUsd - subtotalUsd) * 100) / 100

  const isPaid = differenceUsd >= 0

  // Vuelto en USD y su equivalente en Bs
  const changeUsd = isPaid ? differenceUsd : 0
  const changeVes = isPaid ? usdToVes(changeUsd, rate) : 0

  return {
    totalPaidUsd,
    differenceUsd,
    changeUsd,
    changeVes,
    isPaid
  }
}

/**
 * Construye el array de pagos para el handler IPC sales:process-sale.
 * Filtra los métodos con monto 0 y asigna el método correcto.
 *
 * @param {object} inputs - Montos ingresados.
 * @param {number} rate - Tasa BCV activa.
 * @returns {Array<{ method, amountUsd, amountVes, referenceCode? }>}
 */
export function buildPaymentsArray(inputs, rate) {
  const { cashUsd = 0, cashVes = 0, pagoMovilVes = 0, posVes = 0, casheaVes = 0, zelleUsd = 0, cryptoUsd = 0, pagoMovilRef = '', posRef = '', casheaRef = '', cryptoRef = '' } = inputs
  const payments = []

  if (cashUsd > 0) {
    payments.push({ method: 'CASH_USD', amountUsd: cashUsd, amountVes: usdToVes(cashUsd, rate) })
  }
  if (cashVes > 0) {
    payments.push({ method: 'CASH_BS', amountUsd: vesToUsd(cashVes, rate), amountVes: cashVes })
  }
  if (pagoMovilVes > 0) {
    payments.push({
      method: 'PAGO_MOVIL',
      amountUsd: vesToUsd(pagoMovilVes, rate),
      amountVes: pagoMovilVes,
      referenceCode: pagoMovilRef || null
    })
  }
  if (posVes > 0) {
    payments.push({
      method: 'CARD',
      amountUsd: vesToUsd(posVes, rate),
      amountVes: posVes,
      referenceCode: posRef || null
    })
  }
  if (casheaVes > 0) {
    payments.push({
      method: 'CASHEA',
      amountUsd: vesToUsd(casheaVes, rate),
      amountVes: casheaVes,
      referenceCode: casheaRef || null
    })
  }
  if (cryptoUsd > 0) {
    payments.push({
      method: 'CRYPTO',
      amountUsd: cryptoUsd,
      amountVes: usdToVes(cryptoUsd, rate),
      referenceCode: cryptoRef || null
    })
  }
  if (zelleUsd > 0) {
    payments.push({ method: 'ZELLE', amountUsd: zelleUsd, amountVes: usdToVes(zelleUsd, rate) })
  }

  return payments
}

/**
 * Convierte un string con formato venezolano (1.234,56) a float.
 * Elimina los puntos de miles y reemplaza la coma decimal por punto.
 * Exportada para poder ser testeada de forma aislada.
 * @param {string} str
 * @returns {number}
 */
export function parseVES(str) {
  if (!str) return 0
  // Elimina puntos de miles, reemplaza coma decimal por punto
  const clean = String(str).replace(/\./g, '').replace(',', '.')
  const num = parseFloat(clean)
  return isNaN(num) ? 0 : num
}

/**
 * Formatea un string crudo que escribe el usuario al formato venezolano (1.234,56).
 * Permite solo dígitos y una coma decimal. Aplica puntos de miles a la parte entera.
 * Exportada para poder ser testeada de forma aislada.
 * @param {string} raw
 * @returns {string}
 */
export function formatVESInput(raw) {
  if (!raw) return ''
  // Permite solo digitos y una coma decimal
  let clean = raw.replace(/[^0-9,]/g, '')
  // Solo una coma permitida
  const parts = clean.split(',')
  if (parts.length > 2) clean = parts[0] + ',' + parts.slice(1).join('')
  const [intPart, decPart] = clean.split(',')
  // Aplica puntos de miles a la parte entera
  const intFormatted = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return decPart !== undefined ? `${intFormatted},${decPart}` : intFormatted
}

/**
 * Convierte un float a string con formato venezolano para inyectar en el input.
 * Usado por el botón de auto-fill del modal de pago.
 * Exportada para poder ser testeada de forma aislada.
 * @param {number} amount
 * @returns {string}
 */
export function floatToVESString(amount) {
  if (!amount || amount <= 0) return ''
  // Redondea a 2 decimales y formatea con coma decimal y puntos de miles
  const fixed = (Math.round(amount * 100) / 100).toFixed(2)
  const [intPart, decPart] = fixed.split('.')
  const intFormatted = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return `${intFormatted},${decPart}`
}
