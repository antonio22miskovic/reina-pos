import { describe, it, expect } from 'vitest'
import { validateInitialConfigPayload } from '../../../src/main/ipc/setupHandlers'

/**
 * Tests del validador de save-initial-config (validateInitialConfigPayload).
 * No requiere DB en memoria: la función es pura y solo valida el payload.
 *
 * Los tests de integración con DB (INSERT real en business_settings y users)
 * viven en databaseManager.test.js y usan el mismo DatabaseManager.
 */

// ─── Tests de validateInitialConfigPayload ───────────────────────────────

describe('validateInitialConfigPayload', () => {
  const validPayload = {
    licenseKey: 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxIn0.sig',
    businessName: 'Mi Empresa C.A.',
    rif: 'J-00000000-0',
    enableCreditSystem: false,
    username: 'admin',
    password: 'password123'
  }

  it('retorna null para un payload válido', () => {
    expect(validateInitialConfigPayload(validPayload)).toBeNull()
  })

  it('rechaza payload null', () => {
    expect(validateInitialConfigPayload(null)).toMatch(/inválido/)
  })

  it('rechaza payload no-objeto', () => {
    expect(validateInitialConfigPayload('string')).toMatch(/inválido/)
    expect(validateInitialConfigPayload(42)).toMatch(/inválido/)
  })

  it('rechaza licenseKey vacío', () => {
    const p = { ...validPayload, licenseKey: '' }
    expect(validateInitialConfigPayload(p)).toMatch(/licencia es requerida/)
  })

  it('rechaza licenseKey con estructura JWT inválida', () => {
    const p = { ...validPayload, licenseKey: 'no-es-jwt' }
    expect(validateInitialConfigPayload(p)).toMatch(/estructura JWT/)
  })

  it('rechaza licenseKey con solo 2 partes', () => {
    const p = { ...validPayload, licenseKey: 'abc.def' }
    expect(validateInitialConfigPayload(p)).toMatch(/estructura JWT/)
  })

  it('rechaza businessName vacío', () => {
    const p = { ...validPayload, businessName: '' }
    expect(validateInitialConfigPayload(p)).toMatch(/negocio es inválido/)
  })

  it('rechaza businessName muy corto (2 chars)', () => {
    const p = { ...validPayload, businessName: 'AB' }
    expect(validateInitialConfigPayload(p)).toMatch(/negocio es inválido/)
  })

  it('rechaza businessName muy largo (101 chars)', () => {
    const p = { ...validPayload, businessName: 'A'.repeat(101) }
    expect(validateInitialConfigPayload(p)).toMatch(/negocio es inválido/)
  })

  it('rechaza businessName con caracteres no permitidos', () => {
    const p = { ...validPayload, businessName: 'Empresa $100' }
    expect(validateInitialConfigPayload(p)).toMatch(/negocio es inválido/)
  })

  it('rechaza RIF con formato inválido', () => {
    const p = { ...validPayload, rif: 'A-123' }
    expect(validateInitialConfigPayload(p)).toMatch(/formato válido/)
  })

  it('acepta RIF con cualquier dígito verificador (ya no se valida SENIAT)', () => {
    // J-12345678-9: check digit calculado es 5 (no 9), pero ya no se valida
    const p = { ...validPayload, rif: 'J-12345678-9' }
    expect(validateInitialConfigPayload(p)).toBeNull()
  })

  it('acepta RIF sin dígito verificador declarado', () => {
    const p = { ...validPayload, rif: 'V-12345678' }
    expect(validateInitialConfigPayload(p)).toBeNull()
  })

  it('rechaza enableCreditSystem no-booleano', () => {
    const p = { ...validPayload, enableCreditSystem: 'yes' }
    expect(validateInitialConfigPayload(p)).toMatch(/booleano/)
  })

  it('rechaza username muy corto', () => {
    const p = { ...validPayload, username: 'ab' }
    expect(validateInitialConfigPayload(p)).toMatch(/usuario es inválido/)
  })

  it('rechaza username con caracteres no permitidos', () => {
    const p = { ...validPayload, username: 'user admin' }
    expect(validateInitialConfigPayload(p)).toMatch(/usuario es inválido/)
  })

  it('rechaza password muy corto', () => {
    const p = { ...validPayload, password: '1234567' }
    expect(validateInitialConfigPayload(p)).toMatch(/al menos 8/)
  })

  it('acepta password de exactamente 8 caracteres', () => {
    const p = { ...validPayload, password: '12345678' }
    expect(validateInitialConfigPayload(p)).toBeNull()
  })
})
