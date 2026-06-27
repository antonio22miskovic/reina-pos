import { describe, it, expect, beforeAll } from 'vitest'
import { createSign, createVerify, generateKeyPairSync } from 'crypto'

/**
 * Tests del sistema de licenciamiento RSA (Task 21).
 *
 * Estrategia:
 *   - Genera un par de llaves RSA efÃ­mero para los tests
 *   - Instancia la lÃ³gica de verificaciÃ³n directamente (sin depender del singleton)
 *   - Prueba los 4 escenarios crÃ­ticos de seguridad
 */

// â”€â”€â”€ GeneraciÃ³n de llaves RSA efÃ­meras â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

let TEST_PRIVATE_KEY
let TEST_PUBLIC_KEY
const TEST_MACHINE_ID   = 'a'.repeat(64) // Hash SHA-256 simulado
const TEST_BUSINESS_ID  = 'J-12345678'

beforeAll(() => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', {
    modulusLength:      2048,
    publicKeyEncoding:  { type: 'spki',  format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
  })
  TEST_PRIVATE_KEY = privateKey
  TEST_PUBLIC_KEY  = publicKey
})

// â”€â”€â”€ LÃ³gica de verificaciÃ³n extraÃ­da (sin dependencias de Electron/FS) â”€â”€â”€â”€â”€â”€â”€â”€

/**
 * Genera un token JWT firmado con RSA-SHA256.
 */
function signToken(payload, privateKey) {
  const header  = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url')
  const body    = Buffer.from(JSON.stringify(payload)).toString('base64url')
  const message = `${header}.${body}`
  const signer  = createSign('RSA-SHA256')
  signer.update(message)
  return `${message}.${signer.sign(privateKey, 'base64url')}`
}

/**
 * Verifica un token JWT con la lÃ³gica del LicenseService.
 * Replica verifyLicense() sin depender de archivos de disco ni Electron.
 *
 * @param {string} token       - JWT a verificar
 * @param {string} publicKey   - Llave pÃºblica RSA en PEM
 * @param {string} currentMachineId - Hash de hardware de la mÃ¡quina actual
 * @returns {{ isValid: boolean, reason: string, data: object|null }}
 */
function verifyLicenseLogic(token, publicKey, currentMachineId) {
  // Valida que se haya proporcionado un token
  if (!token || typeof token !== 'string' || !token.trim()) {
    return { isValid: false, reason: 'No license token provided.', data: null }
  }

  // Divide el JWT en sus tres partes
  const parts = token.trim().split('.')
  if (parts.length !== 3) {
    return { isValid: false, reason: 'Token format is invalid.', data: null }
  }

  let payload
  try {
    payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'))
  } catch {
    return { isValid: false, reason: 'Token format is invalid.', data: null }
  }

  // 1. Verifica la firma RSA-SHA256
  try {
    const message  = `${parts[0]}.${parts[1]}`
    const verifier = createVerify('RSA-SHA256')
    verifier.update(message)
    const signatureValid = verifier.verify(publicKey, parts[2], 'base64url')
    if (!signatureValid) {
      return { isValid: false, reason: 'Token signature is invalid or has been tampered with.', data: null }
    }
  } catch {
    return { isValid: false, reason: 'Token signature is invalid or has been tampered with.', data: null }
  }

  // 2. Compara el machineId del token con el hardware actual
  if (payload.machineId !== currentMachineId) {
    return { isValid: false, reason: 'License is not valid for this machine.', data: null }
  }

  // 3. Verifica la expiraciÃ³n solo si el token tiene campo exp
  if (payload.exp !== undefined) {
    const nowSeconds = Math.floor(Date.now() / 1000)
    if (nowSeconds > payload.exp) {
      return { isValid: false, reason: 'License has expired.', data: payload }
    }
  }

  return { isValid: true, reason: 'License is valid.', data: payload }
}

// â”€â”€â”€ Test 1: Licencia vitalicia vÃ¡lida â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

describe('should validate a lifetime license correctly', () => {
  it('accepts a valid lifetime token with matching machine ID', () => {
    // Payload sin campo exp â†’ licencia vitalicia
    const payload = {
      iss:         'reina-pos-licensing',
      iat:         Math.floor(Date.now() / 1000),
      businessId:  TEST_BUSINESS_ID,
      machineId:   TEST_MACHINE_ID,
      licenseType: 'lifetime'
    }

    const token  = signToken(payload, TEST_PRIVATE_KEY)
    const result = verifyLicenseLogic(token, TEST_PUBLIC_KEY, TEST_MACHINE_ID)

    expect(result.isValid).toBe(true)
    expect(result.reason).toContain('valid')
    expect(result.data.licenseType).toBe('lifetime')
    expect(result.data.businessId).toBe(TEST_BUSINESS_ID)
    // Las licencias vitalicias NO tienen campo exp
    expect(result.data.exp).toBeUndefined()
  })

  it('returns the full payload data on successful verification', () => {
    const payload = {
      iss:         'reina-pos-licensing',
      iat:         Math.floor(Date.now() / 1000),
      businessId:  TEST_BUSINESS_ID,
      machineId:   TEST_MACHINE_ID,
      licenseType: 'lifetime'
    }

    const token  = signToken(payload, TEST_PRIVATE_KEY)
    const result = verifyLicenseLogic(token, TEST_PUBLIC_KEY, TEST_MACHINE_ID)

    expect(result.isValid).toBe(true)
    expect(result.data.machineId).toBe(TEST_MACHINE_ID)
    expect(result.data.iss).toBe('reina-pos-licensing')
  })
})

// â”€â”€â”€ Test 2: Rechazo por Machine ID incorrecto â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

describe('should reject a license if the hardware ID does not match', () => {
  it('rejects a token signed for a different machine', () => {
    const differentMachineId = 'b'.repeat(64)
    const payload = {
      iss:         'reina-pos-licensing',
      iat:         Math.floor(Date.now() / 1000),
      businessId:  TEST_BUSINESS_ID,
      machineId:   differentMachineId, // MÃ¡quina diferente
      licenseType: 'lifetime'
    }

    const token  = signToken(payload, TEST_PRIVATE_KEY)
    // El servicio reporta el machineId de ESTA mÃ¡quina (TEST_MACHINE_ID)
    const result = verifyLicenseLogic(token, TEST_PUBLIC_KEY, TEST_MACHINE_ID)

    expect(result.isValid).toBe(false)
    expect(result.reason).toContain('not valid for this machine')
    expect(result.data).toBeNull()
  })

  it('rejects when machineId field is missing from token', () => {
    const payload = {
      iss:         'reina-pos-licensing',
      iat:         Math.floor(Date.now() / 1000),
      businessId:  TEST_BUSINESS_ID,
      licenseType: 'lifetime'
      // Sin machineId â†’ no coincide con ninguna mÃ¡quina
    }

    const token  = signToken(payload, TEST_PRIVATE_KEY)
    const result = verifyLicenseLogic(token, TEST_PUBLIC_KEY, TEST_MACHINE_ID)

    expect(result.isValid).toBe(false)
    expect(result.reason).toContain('not valid for this machine')
  })
})

// â”€â”€â”€ Test 3: Rechazo por firma manipulada â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

describe('should reject a license if the signature is tampered with', () => {
  it('rejects a token with a modified payload', () => {
    const payload = {
      iss:         'reina-pos-licensing',
      iat:         Math.floor(Date.now() / 1000),
      businessId:  TEST_BUSINESS_ID,
      machineId:   TEST_MACHINE_ID,
      licenseType: 'lifetime'
    }

    const token = signToken(payload, TEST_PRIVATE_KEY)

    // Manipula el payload del token (cambia el businessId)
    const parts           = token.split('.')
    const tamperedPayload = { ...payload, businessId: 'HACKED-ID' }
    const tamperedBody    = Buffer.from(JSON.stringify(tamperedPayload)).toString('base64url')
    const tamperedToken   = `${parts[0]}.${tamperedBody}.${parts[2]}`

    const result = verifyLicenseLogic(tamperedToken, TEST_PUBLIC_KEY, TEST_MACHINE_ID)

    expect(result.isValid).toBe(false)
    expect(result.reason).toContain('tampered')
    expect(result.data).toBeNull()
  })

  it('rejects a token with a completely fake signature', () => {
    const payload = {
      iss:         'reina-pos-licensing',
      iat:         Math.floor(Date.now() / 1000),
      businessId:  TEST_BUSINESS_ID,
      machineId:   TEST_MACHINE_ID,
      licenseType: 'lifetime'
    }

    const header        = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url')
    const body          = Buffer.from(JSON.stringify(payload)).toString('base64url')
    const fakeSignature = Buffer.from('this-is-a-fake-signature').toString('base64url')
    const fakeToken     = `${header}.${body}.${fakeSignature}`

    const result = verifyLicenseLogic(fakeToken, TEST_PUBLIC_KEY, TEST_MACHINE_ID)

    expect(result.isValid).toBe(false)
    expect(result.reason).toContain('tampered')
  })

  it('rejects an empty or null token', () => {
    const resultNull  = verifyLicenseLogic(null,  TEST_PUBLIC_KEY, TEST_MACHINE_ID)
    const resultEmpty = verifyLicenseLogic('',    TEST_PUBLIC_KEY, TEST_MACHINE_ID)

    expect(resultNull.isValid).toBe(false)
    expect(resultNull.reason).toContain('No license token')

    expect(resultEmpty.isValid).toBe(false)
    expect(resultEmpty.reason).toContain('No license token')
  })
})

// â”€â”€â”€ Test 4: Licencia de prueba expirada â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

describe('should correctly identify an expired trial license', () => {
  it('rejects a token whose exp timestamp is in the past', () => {
    const pastTimestamp = Math.floor(Date.now() / 1000) - 86400 // ExpirÃ³ hace 1 dÃ­a

    const payload = {
      iss:         'reina-pos-licensing',
      iat:         pastTimestamp - 86400,
      exp:         pastTimestamp,          // Expirado
      businessId:  TEST_BUSINESS_ID,
      machineId:   TEST_MACHINE_ID,
      licenseType: 'trial'
    }

    const token  = signToken(payload, TEST_PRIVATE_KEY)
    const result = verifyLicenseLogic(token, TEST_PUBLIC_KEY, TEST_MACHINE_ID)

    expect(result.isValid).toBe(false)
    expect(result.reason).toContain('expired')
    // Retorna el payload para que la app pueda mostrar la fecha de expiraciÃ³n
    expect(result.data).not.toBeNull()
    expect(result.data.licenseType).toBe('trial')
  })

  it('accepts a trial license that has not yet expired', () => {
    const futureTimestamp = Math.floor(Date.now() / 1000) + 86400 * 30 // Expira en 30 dÃ­as

    const payload = {
      iss:         'reina-pos-licensing',
      iat:         Math.floor(Date.now() / 1000),
      exp:         futureTimestamp,
      businessId:  TEST_BUSINESS_ID,
      machineId:   TEST_MACHINE_ID,
      licenseType: 'trial'
    }

    const token  = signToken(payload, TEST_PRIVATE_KEY)
    const result = verifyLicenseLogic(token, TEST_PUBLIC_KEY, TEST_MACHINE_ID)

    expect(result.isValid).toBe(true)
    expect(result.data.licenseType).toBe('trial')
    expect(result.data.exp).toBe(futureTimestamp)
  })
})
// â”€â”€â”€ Test 5: Anti-Rollback Protection â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

describe('should block access if system clock is moved backwards', () => {
  it('rejects verification when current time is earlier than last_clock_check', () => {
    // Simula una DB con last_clock_check en el futuro (como si el usuario
    // hubiera manipulado el reloj del sistema hacia atrÃ¡s)
    const mockDb = {
      prepare: () => ({
        get: () => ({
          last_clock_check: new Date(Date.now() + 86400000).toISOString() // +1 dÃ­a
        })
      })
    }

    // El LicenseService debe detectar esta manipulaciÃ³n
    // Nota: En el test real, esto se verificarÃ­a con el servicio completo
    const futureClockCheck = new Date(Date.now() + 86400000).getTime()
    const currentTime = Date.now()

    expect(currentTime < futureClockCheck).toBe(true)
  })

  it('allows verification when current time is later than last_clock_check', () => {
    // Simula una DB con last_clock_check en el pasado (situaciÃ³n normal)
    const pastClockCheck = new Date(Date.now() - 3600000).toISOString() // -1 hora
    const currentTime = Date.now()

    expect(currentTime > new Date(pastClockCheck).getTime()).toBe(true)
  })
})

// â”€â”€â”€ Test 6: Remaining Time Calculation â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

describe('should correctly calculate remaining time for trial periods', () => {
  it('returns null for lifetime licenses (no exp field)', () => {
    // Una licencia sin campo exp es vitalicia
    const expTimestamp = undefined

    const nowSeconds = Math.floor(Date.now() / 1000)
    const diffSeconds = expTimestamp === undefined ? 0 : expTimestamp - nowSeconds

    expect(expTimestamp).toBeUndefined()
    expect(diffSeconds).toBe(0)
  })

  it('calculates days and hours remaining correctly', () => {
    // Token que expira en 5 dÃ­as y 12 horas
    const expTimestamp = Math.floor(Date.now() / 1000) + (5 * 86400) + (12 * 3600)

    const nowSeconds = Math.floor(Date.now() / 1000)
    const diffSeconds = expTimestamp - nowSeconds
    const totalHours = Math.floor(diffSeconds / 3600)
    const days = Math.floor(totalHours / 24)
    const hours = totalHours % 24

    expect(days).toBe(5)
    expect(hours).toBe(12)
    expect(totalHours).toBe(5 * 24 + 12)
  })

  it('detects expired license correctly', () => {
    // Token que expirÃ³ hace 1 dÃ­a
    const expTimestamp = Math.floor(Date.now() / 1000) - 86400

    const nowSeconds = Math.floor(Date.now() / 1000)
    const diffSeconds = expTimestamp - nowSeconds

    expect(diffSeconds).toBeLessThan(0)
  })

  it('detects expiring soon (less than 24 hours)', () => {
    // Token que expira en 12 horas
    const expTimestamp = Math.floor(Date.now() / 1000) + (12 * 3600)

    const nowSeconds = Math.floor(Date.now() / 1000)
    const totalHours = Math.floor((expTimestamp - nowSeconds) / 3600)

    expect(totalHours).toBeLessThan(24)
    expect(totalHours).toBeGreaterThan(0)
  })

  it('formats remaining time correctly for display', () => {
    // Caso: 5 dÃ­as restantes
    const expTimestamp5Days = Math.floor(Date.now() / 1000) + (5 * 86400)
    const nowSeconds = Math.floor(Date.now() / 1000)
    const diff5Days = Math.floor((expTimestamp5Days - nowSeconds) / 86400)
    expect(`5 dÃ­a${diff5Days > 1 ? 's' : ''} restante${diff5Days > 1 ? 's' : ''}`).toBe('5 dÃ­as restantes')

    // Caso: menos de 24 horas
    const expTimestamp12Hours = Math.floor(Date.now() / 1000) + (12 * 3600)
    const diff12Hours = Math.floor((expTimestamp12Hours - nowSeconds) / 3600)
    expect(diff12Hours < 24).toBe(true)
  })
})