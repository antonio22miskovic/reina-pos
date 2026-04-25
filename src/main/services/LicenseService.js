import { createVerify } from 'crypto'
import { existsSync, readFileSync } from 'fs'
import { join } from 'path'
import { getHardwareFingerprint } from '../utils/hardware'

/**
 * Razones de rechazo de licencia — constantes para evitar strings mágicos.
 */
export const LICENSE_REASONS = {
  VALID:              'License is valid.',
  MISSING_TOKEN:      'No license token provided.',
  INVALID_FORMAT:     'Token format is invalid.',
  INVALID_SIGNATURE:  'Token signature is invalid or has been tampered with.',
  MACHINE_MISMATCH:   'License is not valid for this machine.',
  EXPIRED:            'License has expired.',
  MISSING_PUBLIC_KEY: 'Public key file not found.',
  UNKNOWN_ERROR:      'An unexpected error occurred during license verification.'
}

/**
 * LicenseService — Servicio de verificación de licencias RSA para Nexa POS.
 *
 * Flujo de verificación:
 *   1. Carga la llave pública desde resources/keys/public.key
 *   2. Verifica la firma RSA-SHA256 del token JWT
 *   3. Compara el machineId del token con el hardware actual
 *   4. Si el token tiene exp, verifica que no haya expirado
 */
class LicenseService {
  constructor() {
    // Ruta a la llave pública — se carga una sola vez al instanciar
    this._publicKeyPath = join(__dirname, '..', '..', '..', 'resources', 'keys', 'public.key')
    this._publicKey     = null
  }

  /**
   * Carga la llave pública desde disco.
   * Lanza un error si el archivo no existe.
   * @returns {string} Contenido de la llave pública en formato PEM
   * @throws {Error} Si el archivo no existe
   */
  _loadPublicKey() {
    if (this._publicKey) return this._publicKey

    if (!existsSync(this._publicKeyPath)) {
      throw new Error(`${LICENSE_REASONS.MISSING_PUBLIC_KEY} Path: ${this._publicKeyPath}`)
    }

    this._publicKey = readFileSync(this._publicKeyPath, 'utf8')
    return this._publicKey
  }

  /**
   * Decodifica un JWT sin verificar la firma (solo parsea el payload).
   * @param {string} token - JWT en formato header.payload.signature
   * @returns {{ header: object, payload: object, signature: string }}
   * @throws {Error} Si el formato es inválido
   */
  _decodeToken(token) {
    const parts = token.split('.')
    if (parts.length !== 3) {
      throw new Error(LICENSE_REASONS.INVALID_FORMAT)
    }

    try {
      const header    = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'))
      const payload   = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'))
      const signature = parts[2]
      return { header, payload, signature, raw: { header: parts[0], body: parts[1] } }
    } catch {
      throw new Error(LICENSE_REASONS.INVALID_FORMAT)
    }
  }

  /**
   * Verifica la firma RSA-SHA256 del token usando la llave pública.
   * @param {string} message   - Parte firmada del JWT (header.payload)
   * @param {string} signature - Firma en Base64URL
   * @param {string} publicKey - Llave pública en formato PEM
   * @returns {boolean} true si la firma es válida
   */
  _verifySignature(message, signature, publicKey) {
    try {
      const verifier = createVerify('RSA-SHA256')
      verifier.update(message)
      return verifier.verify(publicKey, signature, 'base64url')
    } catch {
      return false
    }
  }

  /**
   * Verifica una licencia JWT completa.
   * Realiza tres comprobaciones en orden:
   *   1. Firma RSA válida
   *   2. machineId coincide con el hardware actual
   *   3. Token no expirado (solo si tiene campo exp)
   *
   * @param {string} token - JWT de licencia generado por license-gen.js
   * @returns {Promise<{ isValid: boolean, reason: string, data: object|null }>}
   */
  async verifyLicense(token) {
    // Valida que se haya proporcionado un token
    if (!token || typeof token !== 'string' || !token.trim()) {
      return { isValid: false, reason: LICENSE_REASONS.MISSING_TOKEN, data: null }
    }

    try {
      // Carga la llave pública (lanza si no existe)
      const publicKey = this._loadPublicKey()

      // Decodifica el token sin verificar la firma aún
      const { payload, signature, raw } = this._decodeToken(token.trim())
      const message = `${raw.header}.${raw.body}`

      // 1. Verifica la firma RSA-SHA256
      const signatureValid = this._verifySignature(message, signature, publicKey)
      if (!signatureValid) {
        return { isValid: false, reason: LICENSE_REASONS.INVALID_SIGNATURE, data: null }
      }

      // 2. Compara el machineId del token con el hardware actual
      const currentMachineId = await getHardwareFingerprint()
      if (payload.machineId !== currentMachineId) {
        return { isValid: false, reason: LICENSE_REASONS.MACHINE_MISMATCH, data: null }
      }

      // 3. Verifica la expiración solo si el token tiene campo exp
      if (payload.exp !== undefined) {
        const nowSeconds = Math.floor(Date.now() / 1000)
        if (nowSeconds > payload.exp) {
          return { isValid: false, reason: LICENSE_REASONS.EXPIRED, data: payload }
        }
      }

      // Licencia válida — retorna el payload completo para uso en la app
      return { isValid: true, reason: LICENSE_REASONS.VALID, data: payload }
    } catch (error) {
      // Captura errores de llave pública faltante o formato inválido
      const reason = error.message.includes(LICENSE_REASONS.MISSING_PUBLIC_KEY)
        ? LICENSE_REASONS.MISSING_PUBLIC_KEY
        : error.message.includes(LICENSE_REASONS.INVALID_FORMAT)
          ? LICENSE_REASONS.INVALID_FORMAT
          : LICENSE_REASONS.UNKNOWN_ERROR

      console.error('[LicenseService] Error al verificar licencia:', error.message)
      return { isValid: false, reason, data: null }
    }
  }
}

// Exporta una instancia singleton del servicio
export const licenseService = new LicenseService()
