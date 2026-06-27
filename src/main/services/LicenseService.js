import { createVerify } from 'crypto'
import { existsSync, readFileSync } from 'fs'
import { join } from 'path'
import { app } from 'electron'
import { getHardwareFingerprint } from '../utils/hardware'

/**
 * CÃ³digos de razÃ³n estructurados para la pantalla de bloqueo.
 * El renderer los usa para mostrar mensajes dinÃ¡micos al usuario.
 */
export const LICENSE_REASON_CODES = {
  VALID:                 'VALID',
  NOT_FOUND:             'NOT_FOUND',             // No hay token guardado en la DB
  EXPIRED:               'EXPIRED',               // El token tiene exp y ya pasÃ³
  HARDWARE_MISMATCH:     'HARDWARE_MISMATCH',     // El hwId no coincide con este hardware
  BUSINESS_ID_MISMATCH:  'BUSINESS_ID_MISMATCH',  // El businessId no coincide con el rif del negocio
  CLOCK_MANIPULATION:    'CLOCK_MANIPULATION',    // Reloj del sistema manipulado hacia atrÃ¡s
  INVALID:               'INVALID',               // Firma manipulada, formato invÃ¡lido, etc.
  NO_PUBLIC_KEY:         'NO_PUBLIC_KEY'          // Falta la llave pÃºblica en resources/keys/
}

/**
 * Normaliza un RIF para comparaciÃ³n consistente.
 * Elimina guiones y convierte a mayÃºsculas.
 * @param {string} rif
 * @returns {string} RIF normalizado
 */
function normalizeRif(rif) {
  if (!rif) return ''
  return rif.replace(/-/g, '').toUpperCase()
}

/**
 * LicenseService â€” Servicio de verificaciÃ³n de licencias RSA para Reina POS.
 *
 * IMPORTANTE: Este servicio es SOLO de verificaciÃ³n.
 * La generaciÃ³n de licencias y llaves vive en reina-admin-tool (proyecto separado).
 *
 * Flujo de verificaciÃ³n:
 *   1. Lee la public.key desde resources/keys/ (NUNCA genera llaves)
 *   2. Verifica la firma RSA-SHA256 del token JWT
 *   3. Valida el businessId contra el RIF del negocio
 *   4. Compara el hwId del token con el hardware actual
 *   5. Verifica anti-rollback (reloj del sistema)
 *   6. Si el token tiene exp, verifica que no haya expirado
 *   7. Si no tiene exp â†’ licencia vitalicia (lifetime: true)
 */
class LicenseService {
  constructor() {
    /**
     * Ruta a la llave pÃºblica.
     * Maneja tanto desarrollo como producciÃ³n (empaquetado en ASAR).
     * - Desarrollo: app.getAppPath() + /resources/keys/public.key
     * - ProducciÃ³n: process.resourcesPath + /keys/public.key
     */
    this._publicKeyPath = app.isPackaged
      ? join(process.resourcesPath, 'keys', 'public.key')
      : join(app.getAppPath(), 'resources', 'keys', 'public.key')

    // Cache de la llave pÃºblica para evitar lecturas repetidas de disco
    this._publicKey = null
  }

  /**
   * Carga la llave pÃºblica desde disco.
   * Solo lee â€” NUNCA genera ni escribe llaves.
   * @returns {string} Contenido de la llave pÃºblica en formato PEM
   * @throws {Error} Si el archivo no existe
   */
  _loadPublicKey() {
    if (this._publicKey) return this._publicKey

    if (!existsSync(this._publicKeyPath)) {
      throw new Error(LICENSE_REASON_CODES.NO_PUBLIC_KEY)
    }

    this._publicKey = readFileSync(this._publicKeyPath, 'utf8')
    return this._publicKey
  }

  /**
   * Decodifica un JWT sin verificar la firma (solo parsea el payload).
   * @param {string} token - JWT en formato header.payload.signature
   * @returns {{ payload: object, raw: { header: string, body: string }, signature: string }}
   * @throws {Error} Si el formato es invÃ¡lido
   */
  _decodeToken(token) {
    const parts = token.split('.')
    if (parts.length !== 3) throw new Error(LICENSE_REASON_CODES.INVALID)

    try {
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'))
      return { payload, signature: parts[2], raw: { header: parts[0], body: parts[1] } }
    } catch {
      throw new Error(LICENSE_REASON_CODES.INVALID)
    }
  }

  /**
   * Verifica la firma RSA-SHA256 del token usando la llave pÃºblica.
   * @param {string} message   - Parte firmada del JWT (header.payload)
   * @param {string} signature - Firma en Base64URL
   * @param {string} publicKey - Llave pÃºblica en formato PEM
   * @returns {boolean} true si la firma es vÃ¡lida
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
   * Retorna un objeto con cÃ³digo de razÃ³n estructurado para la UI.
   *
   * @param {string} token               - JWT de licencia
   * @param {string} [expectedBusinessId] - RIF esperado del negocio (opcional, para validaciÃ³n multi-tenant)
   * @param {object} [db]                - Instancia de la base de datos (inyectada para tests)
   * @returns {Promise<{
   *   isValid: boolean,
   *   reason: string,        // CÃ³digo de LICENSE_REASON_CODES
   *   lifetime: boolean,     // true si no tiene campo exp
   *   data: object|null
   * }>}
   */
  async verifyLicense(token, expectedBusinessId = null, db = null) {
    // Valida que se haya proporcionado un token
    if (!token || typeof token !== 'string' || !token.trim()) {
      return { isValid: false, reason: LICENSE_REASON_CODES.NOT_FOUND, lifetime: false, data: null }
    }

    try {
      // Carga la llave pÃºblica â€” lanza NOT_FOUND si no existe
      const publicKey = this._loadPublicKey()

      // Decodifica el token sin verificar la firma aÃºn
      const { payload, signature, raw } = this._decodeToken(token.trim())
      const message = `${raw.header}.${raw.body}`

      // 1. Verifica la firma RSA-SHA256
      const signatureValid = this._verifySignature(message, signature, publicKey)
      if (!signatureValid) {
        return { isValid: false, reason: LICENSE_REASON_CODES.INVALID, lifetime: false, data: null }
      }

      // 2. Valida el businessId contra el RIF del negocio (si se proporciona)
      // Normaliza ambos para comparaciÃ³n consistente (sin guiones, mayÃºsculas)
      const normalizedExpected = normalizeRif(expectedBusinessId)
      const normalizedPayload = normalizeRif(payload.businessId)
      if (normalizedExpected && normalizedPayload !== normalizedExpected) {
        return { isValid: false, reason: LICENSE_REASON_CODES.BUSINESS_ID_MISMATCH, lifetime: false, data: null }
      }

      // 3. Compara el hwId del token con el hardware actual
      const currentMachineId = await getHardwareFingerprint()
      if (payload.hwId !== currentMachineId) {
        return { isValid: false, reason: LICENSE_REASON_CODES.HARDWARE_MISMATCH, lifetime: false, data: null }
      }

      // 4. Anti-rollback: verifica que el reloj del sistema no haya sido manipulado hacia atrÃ¡s
      // Si last_clock_check existe en la DB y es posterior a la hora actual, es manipulaciÃ³n
      if (db) {
        const clockRow = db.prepare('SELECT last_clock_check FROM business_settings LIMIT 1').get()
        if (clockRow?.last_clock_check) {
          const lastCheck = new Date(clockRow.last_clock_check).getTime()
          const now = Date.now()
          if (now < lastCheck) {
            return { isValid: false, reason: LICENSE_REASON_CODES.CLOCK_MANIPULATION, lifetime: false, data: null }
          }
        }
      }

      // 5. Verifica la expiraciÃ³n solo si el token tiene campo exp
      const isLifetime = payload.exp === undefined
      if (!isLifetime) {
        const nowSeconds = Math.floor(Date.now() / 1000)
        if (nowSeconds > payload.exp) {
          return { isValid: false, reason: LICENSE_REASON_CODES.EXPIRED, lifetime: false, data: payload }
        }
      }

      // 6. Actualiza last_clock_check con la hora actual (si hay DB)
      if (db) {
        const nowISO = new Date().toISOString()
        db.prepare('UPDATE business_settings SET last_clock_check = ? WHERE id = (SELECT id FROM business_settings LIMIT 1)').run(nowISO)
      }

      // Licencia vÃ¡lida â€” incluye flag lifetime para la UI
      return {
        isValid:  true,
        reason:   LICENSE_REASON_CODES.VALID,
        lifetime: isLifetime,
        data:     payload
      }
    } catch (error) {
      // Mapea el error al cÃ³digo de razÃ³n correspondiente
      const reason = error.message === LICENSE_REASON_CODES.NO_PUBLIC_KEY
        ? LICENSE_REASON_CODES.NO_PUBLIC_KEY
        : error.message === LICENSE_REASON_CODES.INVALID
          ? LICENSE_REASON_CODES.INVALID
          : LICENSE_REASON_CODES.INVALID

      console.error('[LicenseService] Error al verificar licencia:', error.message)
      return { isValid: false, reason, lifetime: false, data: null }
    }
  }
}

// Exporta el singleton â€” Ãºnica instancia en todo el proceso principal
export const licenseService = new LicenseService()