/**
 * Validadores compartidos para formularios de Reina POS.
 *
 * Se usan tanto en el frontend (SetupWizard, LicenseLockScreen) como en
 * el backend (setupHandlers) para defensa en profundidad.
 *
 * Convenciones:
 *   - Todas las funciones retornan boolean o número (passwordStrength).
 *   - Ninguna lanza excepciones; entrada inválida → false (o 0).
 *   - Los strings se trimean antes de validar formato.
 */

// ─── RIF venezolano ─────────────────────────────────────────────────────────

/**
 * Valida el formato del RIF venezolano.
 * Formatos aceptados:
 *   J-12345678-0  → letra + guion + 8 dígitos + guion + 1 dígito verificador
 *   V-12345678    → letra + guion + 8 dígitos
 *   J-123456789   → letra + guion + 9 dígitos
 * Letras válidas: V, J, G, E, P (mayúsculas o minúsculas)
 *
 * @param {string} rif - Valor a validar
 * @returns {boolean} true si el formato es válido
 */
export function isValidVenezuelanRif(rif) {
  if (typeof rif !== 'string') return false
  return /^[VJGEPvjgep]-\d{8,9}(-\d)?$/.test(rif.trim())
}

/**
 * Formatea visualmente un RIF mientras el usuario escribe.
 *
 * Reglas:
 *   - Solo permite letras (A-Z) y dígitos (0-9); descarta todo lo demás
 *   - Convierte a mayúsculas
 *   - Inserta un guion después de la primera letra
 *   - Si hay 9+ dígitos, inserta un segundo guion antes del último (check digit)
 *   - NO valida que la letra sea una válida (J/V/G/E/P); eso es trabajo del validador
 *   - NO valida el dígito verificador; eso es trabajo de isValidRifCheckDigit
 *   - Limita a 9 dígitos totales (8 + check)
 *
 * @param {string} raw - Texto crudo del input
 * @returns {string} RIF formateado (puede ser parcial durante typing)
 */
export function formatRif(raw) {
  if (typeof raw !== 'string') return ''

  // 1. Limpiar: solo letras y dígitos, uppercase
  const cleaned = raw.toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (cleaned.length === 0) return ''

  // 2. Primera posición es la letra
  const letter = cleaned[0]
  const digits = cleaned.slice(1)
  if (digits.length === 0) return letter + '-'

  // 3. Si hay 9+ dígitos: 8 + check digit con dash
  if (digits.length >= 9) {
    return letter + '-' + digits.slice(0, 8) + '-' + digits.slice(8, 9)
  }

  // 4. 1-8 dígitos: solo con primer dash
  return letter + '-' + digits
}

/**
 * Valida el dígito verificador del RIF usando el algoritmo mod 11 del SENIAT.
 *
 * Solo se valida cuando el RIF tiene la forma `L-NNNNNNNN-D` (8 dígitos + check digit).
 * En cualquier otro formato (8 dígitos sin check, 9 dígitos sin check), retorna `true`
 * porque no hay dígito verificador explícito que validar.
 *
 * Pesos aplicados: [3, 2, 7, 6, 5, 4, 3, 2] de izquierda a derecha sobre
 * los 8 dígitos del cuerpo.
 *
 * Algoritmo:
 *   1. Sumar digit[i] × weights[i] para cada posición
 *   2. Calcular resto = suma % 11
 *   3. Si resto < 2 → dígito verificador = resto
 *      Si resto >= 2 → dígito verificador = 11 - resto
 *   4. Comparar con el dígito declarado en el RIF
 *
 * @param {string} rif - RIF con formato válido (usar isValidVenezuelanRif primero)
 * @returns {boolean} true si el dígito verificador es correcto o no existe
 */
export function isValidRifCheckDigit(rif) {
  if (!isValidVenezuelanRif(rif)) return false

  // Solo validar check digit cuando el formato es L-NNNNNNNN-D (8 + 1)
  const hasCheckDigit = /^[VJGEPvjgep]-\d{8}-\d$/.test(rif.trim())
  if (!hasCheckDigit) return true

  const digits = rif.replace(/[^0-9]/g, '')
  const body = digits.slice(0, -1)
  const checkDigit = parseInt(digits[digits.length - 1], 10)

  // Pesos SENIAT aplicados de izquierda a derecha
  const weights = [3, 2, 7, 6, 5, 4, 3, 2]
  let sum = 0
  for (let i = 0; i < body.length && i < weights.length; i++) {
    sum += parseInt(body[i], 10) * weights[i]
  }

  const remainder = sum % 11
  const calculated = remainder < 2 ? remainder : 11 - remainder

  return calculated === checkDigit
}

// ─── JWT ────────────────────────────────────────────────────────────────────

/**
 * Valida la estructura de un JWT (3 partes base64url separadas por puntos).
 * NO verifica la firma — solo valida que el formato sea parseable.
 *
 * @param {string} token - Token JWT a validar
 * @returns {boolean} true si tiene estructura JWT válida
 */
export function isValidJwtStructure(token) {
  if (typeof token !== 'string') return false
  const parts = token.trim().split('.')
  if (parts.length !== 3) return false
  const base64url = /^[A-Za-z0-9_-]+$/
  return parts.every((p) => p.length > 0 && base64url.test(p))
}

/**
 * Decodifica el header de un JWT sin verificar la firma.
 * Retorna el objeto del header (típicamente { alg, typ }) o null si falla.
 *
 * @param {string} token - Token JWT con estructura válida
 * @returns {object|null} Header decodificado o null
 */
export function decodeJwtHeader(token) {
  try {
    if (typeof token !== 'string') return null
    const parts = token.trim().split('.')
    if (parts.length !== 3) return null
    const headerJson = atob(parts[0].replace(/-/g, '+').replace(/_/g, '/'))
    return JSON.parse(headerJson)
  } catch {
    return null
  }
}

/**
 * Decodifica el payload de un JWT sin verificar la firma.
 * Retorna el objeto del payload (espera: { businessId, hwId, iat, exp })
 * o null si falla.
 *
 * @param {string} token - Token JWT con estructura válida
 * @returns {object|null} Payload decodificado o null
 */
export function decodeJwtPayload(token) {
  try {
    if (typeof token !== 'string') return null
    const parts = token.trim().split('.')
    if (parts.length !== 3) return null
    const payloadJson = atob(parts[1].replace(/-/g, '+').replace(/_/g, '/'))
    return JSON.parse(payloadJson)
  } catch {
    return null
  }
}

/**
 * Valida que el header del JWT use el algoritmo RS256 (firma RSA).
 *
 * @param {string} token - Token JWT con estructura válida
 * @returns {boolean} true si alg es RS256
 */
export function isValidJwtAlgorithm(token) {
  if (!isValidJwtStructure(token)) return false
  const header = decodeJwtHeader(token)
  return header?.alg === 'RS256'
}

/**
 * Normaliza un RIF para comparación consistente:
 * mayúsculas, sin guiones, sin espacios.
 *
 * @param {string} rif
 * @returns {string} RIF normalizado
 */
export function normalizeRif(rif) {
  if (typeof rif !== 'string') return ''
  return rif.replace(/[\s-]/g, '').toUpperCase()
}

// ─── Nombre del negocio ─────────────────────────────────────────────────────

/**
 * Valida el nombre del negocio.
 * Reglas: 3-100 caracteres después de trim, solo letras (incluye acentos),
 * números, espacios y puntuación común (.,&'()-).
 *
 * @param {string} name - Nombre a validar
 * @returns {boolean}
 */
export function isValidBusinessName(name) {
  if (typeof name !== 'string') return false
  const trimmed = name.trim()
  if (trimmed.length < 3 || trimmed.length > 100) return false
  return /^[A-Za-zÀ-ÿ0-9 .,&'()-]+$/.test(trimmed)
}

// ─── Username ───────────────────────────────────────────────────────────────

/**
 * Valida un nombre de usuario.
 * Reglas: 3-30 caracteres, alfanumérico + guion bajo + guion medio.
 * Sin espacios ni caracteres especiales.
 *
 * @param {string} username
 * @returns {boolean}
 */
export function isValidUsername(username) {
  if (typeof username !== 'string') return false
  return /^[A-Za-z0-9_-]{3,30}$/.test(username.trim())
}

// ─── Contraseña ─────────────────────────────────────────────────────────────

/**
 * Valida que una contraseña cumpla los requisitos mínimos de seguridad:
 * al menos 8 caracteres.
 *
 * @param {string} password
 * @returns {boolean}
 */
export function isValidPassword(password) {
  return typeof password === 'string' && password.length >= 8
}

/**
 * Evalúa la fortaleza de una contraseña en una escala de 0 a 5.
 *   0 = inválida (vacía o menos de 8 caracteres)
 *   1 = cumple el mínimo (8+ chars sin variedad)
 *   2-5 = suma +1 por cada categoría presente:
 *     - Mayúsculas (A-Z)
 *     - Minúsculas (a-z)
 *     - Números (0-9)
 *     - Símbolos (no alfanumérico)
 *
 * Se usa solo para feedback visual (barra de fuerza). NO reemplaza
 * isValidPassword como criterio de aceptación.
 *
 * @param {string} password
 * @returns {number} 0-5
 */
export function passwordStrength(password) {
  if (typeof password !== 'string' || password.length < 8) return 0
  let score = 1
  if (/[A-Z]/.test(password)) score++
  if (/[a-z]/.test(password)) score++
  if (/[0-9]/.test(password)) score++
  if (/[^A-Za-z0-9]/.test(password)) score++
  return score
}
