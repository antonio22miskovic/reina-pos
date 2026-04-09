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
 * Valida que una contraseña cumpla los requisitos mínimos de seguridad:
 * al menos 8 caracteres.
 * @param {string} password
 * @returns {boolean}
 */
export function isValidPassword(password) {
  return typeof password === 'string' && password.length >= 8
}
