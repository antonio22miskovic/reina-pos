/**
 * Validadores compartidos para el proceso principal.
 *
 * Réplica de las funciones críticas de src/renderer/src/utils/validators.js
 * para uso en el backend (handlers IPC) como defensa en profundidad.
 *
 * Si modificas la lógica de validación, mantén ambas copias sincronizadas.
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
 * Valida el dígito verificador del RIF usando el algoritmo mod 11 del SENIAT.
 * Solo se valida cuando el RIF tiene la forma `L-NNNNNNNN-D` (8 + check).
 * En otros formatos, retorna `true` (no hay check digit explícito).
 *
 * @param {string} rif - RIF con formato válido
 * @returns {boolean}
 */
export function isValidRifCheckDigit(rif) {
  if (!isValidVenezuelanRif(rif)) return false

  const hasCheckDigit = /^[VJGEPvjgep]-\d{8}-\d$/.test(rif.trim())
  if (!hasCheckDigit) return true

  const digits = rif.replace(/[^0-9]/g, '')
  const body = digits.slice(0, -1)
  const checkDigit = parseInt(digits[digits.length - 1], 10)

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
 * NO verifica la firma.
 *
 * @param {string} token
 * @returns {boolean}
 */
export function isValidJwtStructure(token) {
  if (typeof token !== 'string') return false
  const parts = token.trim().split('.')
  if (parts.length !== 3) return false
  const base64url = /^[A-Za-z0-9_-]+$/
  return parts.every((p) => p.length > 0 && base64url.test(p))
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
 * Valida que una contraseña cumpla los requisitos mínimos:
 * al menos 8 caracteres.
 *
 * @param {string} password
 * @returns {boolean}
 */
export function isValidPassword(password) {
  return typeof password === 'string' && password.length >= 8
}
