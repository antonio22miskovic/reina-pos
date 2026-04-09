import { describe, it, expect } from 'vitest'
import { isValidVenezuelanRif, isValidPassword } from '../../../src/renderer/src/utils/validators'

// ─── Tests del validador de RIF venezolano ────────────────────────────────────

describe('isValidVenezuelanRif', () => {
  // Casos válidos — deben retornar true

  it('acepta RIF con letra J, 8 dígitos y dígito verificador', () => {
    expect(isValidVenezuelanRif('J-12345678-0')).toBe(true)
  })

  it('acepta RIF con letra V y 8 dígitos sin verificador', () => {
    expect(isValidVenezuelanRif('V-09876543')).toBe(true)
  })

  it('acepta RIF con letra G y 9 dígitos', () => {
    expect(isValidVenezuelanRif('G-123456789')).toBe(true)
  })

  it('acepta RIF con letra E', () => {
    expect(isValidVenezuelanRif('E-12345678-1')).toBe(true)
  })

  it('acepta RIF con letra P', () => {
    expect(isValidVenezuelanRif('P-98765432-3')).toBe(true)
  })

  it('acepta letras en minúscula (normalización)', () => {
    expect(isValidVenezuelanRif('j-12345678-0')).toBe(true)
    expect(isValidVenezuelanRif('v-09876543')).toBe(true)
  })

  // Casos inválidos — deben retornar false

  it('rechaza letra de tipo inválido (A)', () => {
    expect(isValidVenezuelanRif('A-12345678')).toBe(false)
  })

  it('rechaza RIF con menos de 8 dígitos', () => {
    expect(isValidVenezuelanRif('A-123')).toBe(false)
  })

  it('rechaza RIF sin guion separador', () => {
    expect(isValidVenezuelanRif('J12345678')).toBe(false)
  })

  it('rechaza RIF que es solo números', () => {
    expect(isValidVenezuelanRif('12345678')).toBe(false)
  })

  it('rechaza string vacío', () => {
    expect(isValidVenezuelanRif('')).toBe(false)
  })

  it('rechaza null', () => {
    expect(isValidVenezuelanRif(null)).toBe(false)
  })

  it('rechaza undefined', () => {
    expect(isValidVenezuelanRif(undefined)).toBe(false)
  })

  it('rechaza RIF con caracteres especiales en los dígitos', () => {
    expect(isValidVenezuelanRif('J-1234567A')).toBe(false)
  })

  it('rechaza RIF con espacios internos', () => {
    expect(isValidVenezuelanRif('J-1234 5678')).toBe(false)
  })
})

// ─── Tests del validador de contraseña ───────────────────────────────────────

describe('isValidPassword', () => {
  it('acepta contraseña de exactamente 8 caracteres', () => {
    expect(isValidPassword('12345678')).toBe(true)
  })

  it('acepta contraseña de más de 8 caracteres', () => {
    expect(isValidPassword('MiContraseñaSegura123')).toBe(true)
  })

  it('rechaza contraseña de menos de 8 caracteres', () => {
    expect(isValidPassword('1234567')).toBe(false)
  })

  it('rechaza string vacío', () => {
    expect(isValidPassword('')).toBe(false)
  })

  it('rechaza null', () => {
    expect(isValidPassword(null)).toBe(false)
  })
})
