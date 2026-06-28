import { describe, it, expect } from 'vitest'

/**
 * Tests del handler license:verify-only agregado a licenseHandlers.js.
 *
 * Estrategia: mockear el módulo licenseService para no depender del
 * verifyLicense real (que requiere DB). Probamos que el handler:
 *   - Llama al servicio con los parametros correctos
 *   - Mapea correctamente isValid: true/false a success/error
 *   - Maneja excepciones
 *   - Valida inputs basicos
 */

import { vi } from 'vitest'

// Mock del servicio de licenciamiento ANTES de importar el handler
const mockVerifyLicense = vi.fn()
vi.mock('../../../src/main/services/LicenseService', () => ({
  licenseService: {
    verifyLicense: (...args) => mockVerifyLicense(...args)
  }
}))

// Mock del databaseManager (no se usa pero la importación del handler lo carga)
vi.mock('../../../src/main/db/databaseManager', () => ({
  databaseManager: {
    getDb: () => null
  }
}))

// Importar el handler DESPUÉS de los mocks
const { registerLicenseHandlers } = await import('../../../src/main/ipc/licenseHandlers')

// Capturar los handlers registrados
const handlers = {}
import { ipcMain } from 'electron'
vi.mock('electron', () => ({
  ipcMain: {
    handle: (channel, handler) => { handlers[channel] = handler }
  }
}))

describe('licenseHandlers - license:verify-only', () => {
  beforeEach(() => {
    mockVerifyLicense.mockReset()
  })

  it('rechaza payload null', async () => {
    await registerLicenseHandlers()
    const res = await handlers['license:verify-only'](null, null)
    expect(res.success).toBe(false)
    expect(res.error).toMatch(/requerido/)
  })

  it('rechaza payload sin token', async () => {
    await registerLicenseHandlers()
    const res = await handlers['license:verify-only'](null, { rif: 'J-12345678-0' })
    expect(res.success).toBe(false)
    expect(res.error).toMatch(/requerido/)
  })

  it('rechaza payload sin rif', async () => {
    await registerLicenseHandlers()
    const res = await handlers['license:verify-only'](null, { token: 'valid.token.here' })
    expect(res.success).toBe(false)
    expect(res.error).toMatch(/RIF/)
  })

  it('rechaza token con firma manipulada (success: false, reason: INVALID)', async () => {
    mockVerifyLicense.mockResolvedValue({
      isValid: false,
      reason: 'INVALID',
      lifetime: false,
      data: null
    })
    await registerLicenseHandlers()
    const res = await handlers['license:verify-only'](null, {
      token: 'tampered.token.here',
      rif: 'J-12345678-0'
    })
    expect(res.success).toBe(false)
    expect(res.error).toBe('INVALID')
    expect(mockVerifyLicense).toHaveBeenCalledWith(
      'tampered.token.here',
      'J-12345678-0',
      null
    )
  })

  it('rechaza token expirado (success: false, reason: EXPIRED)', async () => {
    mockVerifyLicense.mockResolvedValue({
      isValid: false,
      reason: 'EXPIRED',
      lifetime: false,
      data: null
    })
    await registerLicenseHandlers()
    const res = await handlers['license:verify-only'](null, {
      token: 'expired.token.here',
      rif: 'J-12345678-0'
    })
    expect(res.success).toBe(false)
    expect(res.error).toBe('EXPIRED')
  })

  it('rechaza token con hwId diferente (success: false, reason: HARDWARE_MISMATCH)', async () => {
    mockVerifyLicense.mockResolvedValue({
      isValid: false,
      reason: 'HARDWARE_MISMATCH',
      lifetime: false,
      data: null
    })
    await registerLicenseHandlers()
    const res = await handlers['license:verify-only'](null, {
      token: 'other.machine.token',
      rif: 'J-12345678-0'
    })
    expect(res.success).toBe(false)
    expect(res.error).toBe('HARDWARE_MISMATCH')
  })

  it('acepta token valido (success: true)', async () => {
    mockVerifyLicense.mockResolvedValue({
      isValid: true,
      reason: 'VALID',
      lifetime: true,
      data: { businessId: 'J-12345678-0', hwId: 'a'.repeat(64) }
    })
    await registerLicenseHandlers()
    const res = await handlers['license:verify-only'](null, {
      token: 'valid.token.here',
      rif: 'J-12345678-0'
    })
    expect(res.success).toBe(true)
    expect(res.data).toEqual({ businessId: 'J-12345678-0', hwId: 'a'.repeat(64) })
  })

  it('normaliza el RIF a mayusculas y trim', async () => {
    mockVerifyLicense.mockResolvedValue({
      isValid: true,
      reason: 'VALID',
      lifetime: true,
      data: {}
    })
    await registerLicenseHandlers()
    const res = await handlers['license:verify-only'](null, {
      token: '  token.with.spaces  ',
      rif: '  j-12345678-0  '
    })
    expect(mockVerifyLicense).toHaveBeenCalledWith(
      'token.with.spaces',
      'J-12345678-0',
      null
    )
  })

  it('maneja excepciones del servicio gracefully', async () => {
    mockVerifyLicense.mockRejectedValue(new Error('Boom!'))
    await registerLicenseHandlers()
    const res = await handlers['license:verify-only'](null, {
      token: 'valid.token.here',
      rif: 'J-12345678-0'
    })
    expect(res.success).toBe(false)
    expect(res.error).toBe('Boom!')
  })

  it('llama al servicio con db=null (no persiste nada)', async () => {
    mockVerifyLicense.mockResolvedValue({
      isValid: true,
      reason: 'VALID',
      lifetime: true,
      data: {}
    })
    await registerLicenseHandlers()
    await handlers['license:verify-only'](null, {
      token: 'valid.token.here',
      rif: 'J-12345678-0'
    })
    // El tercer argumento debe ser null (sin DB) para no persistir last_clock_check
    expect(mockVerifyLicense.mock.calls[0][2]).toBe(null)
  })
})
