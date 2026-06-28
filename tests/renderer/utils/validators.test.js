import { describe, it, expect } from 'vitest'
import {
  isValidVenezuelanRif,
  isValidRifCheckDigit,
  isValidJwtStructure,
  isValidJwtAlgorithm,
  decodeJwtHeader,
  decodeJwtPayload,
  normalizeRif,
  isValidBusinessName,
  isValidUsername,
  isValidPassword,
  passwordStrength,
  formatRif
} from '../../../src/renderer/src/utils/validators'

// ─── Tests del validador de RIF venezolano ────────────────────────────────────

describe('isValidVenezuelanRif', () => {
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

// ─── Tests de formatRif (auto-formato visual) ─────────────────────────────

describe('formatRif', () => {
  it('retorna string vacío para input vacío', () => {
    expect(formatRif('')).toBe('')
  })

  it('retorna string vacío para input solo con caracteres especiales', () => {
    expect(formatRif('.-_!@#$%^&*()')).toBe('')
  })

  it('retorna string vacío para null/undefined', () => {
    expect(formatRif(null)).toBe('')
    expect(formatRif(undefined)).toBe('')
  })

  it('agrega dash después de la primera letra: "j" → "J-"', () => {
    expect(formatRif('j')).toBe('J-')
  })

  it('preserva el dash existente: "J-123" → "J-123"', () => {
    expect(formatRif('J-123')).toBe('J-123')
  })

  it('cap en 9 dígitos: "j1234567890" → "J-12345678-9"', () => {
    expect(formatRif('j1234567890')).toBe('J-12345678-9')
  })

  it('formatea con check digit: "v123456780" → "V-12345678-0"', () => {
    expect(formatRif('v123456780')).toBe('V-12345678-0')
  })

  it('elimina caracteres especiales: "J-12 34 5-6.78" → "J-12345678"', () => {
    expect(formatRif('J-12 34 5-6.78')).toBe('J-12345678')
  })

  it('acepta pasted text con formato parcial: "J-12345-678" → "J-12345678"', () => {
    expect(formatRif('J-12345-678')).toBe('J-12345678')
  })

  it('auto-uppercase: "v8765432" → "V-8765432"', () => {
    expect(formatRif('v8765432')).toBe('V-8765432')
  })

  it('NO filtra letras inválidas: "x12345678" → "X-12345678" (validador rechaza después)', () => {
    expect(formatRif('x12345678')).toBe('X-12345678')
  })
})

// ─── Tests de decodeJwtPayload ────────────────────────────────────────────

describe('decodeJwtPayload', () => {
  const validPayload = { businessId: 'J-12345678-0', hwId: 'abc123', iat: 1234567890, exp: 9999999999 }
  const validPayloadB64 = btoa(JSON.stringify(validPayload))
    .replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_')
  const validToken = `eyJhbGciOiJSUzI1NiJ9.${validPayloadB64}.signature`

  it('decodifica businessId, hwId, iat, exp', () => {
    const result = decodeJwtPayload(validToken)
    expect(result).toEqual(validPayload)
  })

  it('decodifica correctamente sin exp (token lifetime)', () => {
    const lifetimePayload = { businessId: 'J-123', hwId: 'abc', iat: 123 }
    const b64 = btoa(JSON.stringify(lifetimePayload))
      .replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_')
    const token = `eyJhbGciOiJSUzI1NiJ9.${b64}.signature`
    const result = decodeJwtPayload(token)
    expect(result.exp).toBeUndefined()
  })

  it('retorna null para token con menos de 3 partes', () => {
    expect(decodeJwtPayload('abc.def')).toBe(null)
  })

  it('retorna null para token con payload corrupto', () => {
    expect(decodeJwtPayload('eyJhbGciOiJSUzI1NiJ9.!!!invalid!!!.sig')).toBe(null)
  })

  it('retorna null para null/undefined/no-string', () => {
    expect(decodeJwtPayload(null)).toBe(null)
    expect(decodeJwtPayload(undefined)).toBe(null)
    expect(decodeJwtPayload(123)).toBe(null)
  })
})

// ─── Tests de isValidJwtAlgorithm ──────────────────────────────────────────

describe('isValidJwtAlgorithm', () => {
  it('acepta JWT con alg RS256', () => {
    expect(isValidJwtAlgorithm('eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxIn0.sig')).toBe(true)
  })

  it('rechaza JWT con alg HS256', () => {
    // header = {"alg":"HS256","typ":"JWT"}
    expect(isValidJwtAlgorithm('eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig')).toBe(false)
  })

  it('rechaza JWT sin alg', () => {
    // header = {"typ":"JWT"} (sin alg)
    expect(isValidJwtAlgorithm('eyJ0eXAiOiJKV1QifQ.eyJzdWIiOiIxIn0.sig')).toBe(false)
  })

  it('rechaza token sin estructura JWT válida', () => {
    expect(isValidJwtAlgorithm('not-a-jwt')).toBe(false)
    expect(isValidJwtAlgorithm('')).toBe(false)
  })
})

// ─── Tests de normalizeRif ─────────────────────────────────────────────────

describe('normalizeRif', () => {
  it('uppercase + strip dashes: "j-12345" → "J12345"', () => {
    expect(normalizeRif('j-12345')).toBe('J12345')
  })

  it('strip dashes: "J-12345-6" → "J123456"', () => {
    expect(normalizeRif('J-12345-6')).toBe('J123456')
  })

  it('trim espacios: " J-12345 " → "J12345"', () => {
    expect(normalizeRif(' J-12345 ')).toBe('J12345')
  })

  it('retorna "" para null/undefined', () => {
    expect(normalizeRif(null)).toBe('')
    expect(normalizeRif(undefined)).toBe('')
  })

  it('no-string retorna ""', () => {
    expect(normalizeRif(123)).toBe('')
    expect(normalizeRif({})).toBe('')
  })

  it('compara RIFs con/sin guiones como iguales', () => {
    expect(normalizeRif('J-00000000-0')).toBe(normalizeRif('J000000000'))
    expect(normalizeRif('V-12345678')).toBe(normalizeRif('v12345678'))
  })
})

// ─── Tests del validador de dígito verificador del RIF (mod 11 SENIAT) ──────

describe('isValidRifCheckDigit', () => {
  it('rechaza RIF con formato inválido (pasa a isValidVenezuelanRif)', () => {
    expect(isValidRifCheckDigit('A-123')).toBe(false)
    expect(isValidRifCheckDigit('J12345678')).toBe(false)
  })

  it('acepta RIF sin dígito verificador declarado (8 dígitos)', () => {
    expect(isValidRifCheckDigit('V-12345678')).toBe(true)
    expect(isValidRifCheckDigit('J-09876543')).toBe(true)
  })

  it('acepta RIF de 9 dígitos sin dígito verificador', () => {
    expect(isValidRifCheckDigit('G-123456789')).toBe(true)
  })

  it('rechaza RIF con dígito verificador claramente incorrecto', () => {
    // J-12345678-9: cuerpo 12345678, weights [3,2,7,6,5,4,3,2]
    // sum = 1*3+2*2+3*7+4*6+5*5+6*4+7*3+8*2 = 3+4+21+24+25+24+21+16 = 138
    // 138 % 11 = 6, check digit = 11 - 6 = 5
    // Por lo tanto -9 NO es válido
    expect(isValidRifCheckDigit('J-12345678-9')).toBe(false)
  })

  it('acepta RIF con todos los dígitos cero y check 0', () => {
    expect(isValidRifCheckDigit('J-00000000-0')).toBe(true)
  })

  it('rechaza null/undefined/empty', () => {
    expect(isValidRifCheckDigit(null)).toBe(false)
    expect(isValidRifCheckDigit(undefined)).toBe(false)
    expect(isValidRifCheckDigit('')).toBe(false)
  })
})

// ─── Tests de isValidJwtStructure ────────────────────────────────────────────

describe('isValidJwtStructure', () => {
  it('acepta JWT con 3 partes base64url separadas por puntos', () => {
    expect(isValidJwtStructure('eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxIn0.signature')).toBe(true)
  })

  it('acepta JWT con base64url (caracteres - y _)', () => {
    expect(isValidJwtStructure('abc-_-.def-ghi.jkl-mno')).toBe(true)
  })

  it('rechaza token con menos de 3 partes', () => {
    expect(isValidJwtStructure('abc.def')).toBe(false)
    expect(isValidJwtStructure('abc')).toBe(false)
  })

  it('rechaza token con más de 3 partes', () => {
    expect(isValidJwtStructure('a.b.c.d')).toBe(false)
  })

  it('rechaza parte con caracteres no base64url (+, /, =)', () => {
    expect(isValidJwtStructure('abc.def.g+h')).toBe(false)
    expect(isValidJwtStructure('abc.def.g/h')).toBe(false)
    expect(isValidJwtStructure('abc.def.g=h')).toBe(false)
  })

  it('rechaza string vacío', () => {
    expect(isValidJwtStructure('')).toBe(false)
  })

  it('rechaza null/undefined', () => {
    expect(isValidJwtStructure(null)).toBe(false)
    expect(isValidJwtStructure(undefined)).toBe(false)
  })

  it('rechaza partes vacías (ej: "a..b")', () => {
    expect(isValidJwtStructure('a..b')).toBe(false)
  })

  it('trimea whitespace antes de validar', () => {
    expect(isValidJwtStructure('  eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxIn0.signature  ')).toBe(true)
  })
})

// ─── Tests de decodeJwtHeader ────────────────────────────────────────────────

describe('decodeJwtHeader', () => {
  it('decodifica header RS256 estándar', () => {
    // header = {"alg":"RS256","typ":"JWT"} -> base64url = eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9
    const result = decodeJwtHeader('eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxIn0.sig')
    expect(result).toEqual({ alg: 'RS256', typ: 'JWT' })
  })

  it('decodifica header HS256', () => {
    // header = {"alg":"HS256","typ":"JWT"} -> eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9
    const result = decodeJwtHeader('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxIn0.sig')
    expect(result).toEqual({ alg: 'HS256', typ: 'JWT' })
  })

  it('retorna null para token con menos de 3 partes', () => {
    expect(decodeJwtHeader('abc.def')).toBe(null)
  })

  it('retorna null para token con header corrupto', () => {
    expect(decodeJwtHeader('!!!invalid.eyJzdWIiOiIxIn0.sig')).toBe(null)
  })

  it('retorna null para null/undefined', () => {
    expect(decodeJwtHeader(null)).toBe(null)
    expect(decodeJwtHeader(undefined)).toBe(null)
  })

  it('maneja caracteres URL-safe (- y _) en base64url', () => {
    // header = {"alg":"RS256","kid":"abc-123"} -> eyJhbGciOiJSUzI1NiIsImtpZCI6ImFiYy0xMjMifQ
    const result = decodeJwtHeader('eyJhbGciOiJSUzI1NiIsImtpZCI6ImFiYy0xMjMifQ.sig.sig')
    expect(result.kid).toBe('abc-123')
  })
})

// ─── Tests de isValidBusinessName ────────────────────────────────────────────

describe('isValidBusinessName', () => {
  it('acepta "Mi Empresa C.A."', () => {
    expect(isValidBusinessName('Mi Empresa C.A.')).toBe(true)
  })

  it('acepta nombres con acentos y ñ', () => {
    expect(isValidBusinessName('Panadería La Arepa')).toBe(true)
    expect(isValidBusinessName('Año Nuevo C.A.')).toBe(true)
  })

  it('acepta "Distribuidora XYZ, S.A."', () => {
    expect(isValidBusinessName('Distribuidora XYZ, S.A.')).toBe(true)
  })

  it('acepta nombres con & y apostrofes', () => {
    expect(isValidBusinessName("Joe's Pizza & Pasta")).toBe(true)
  })

  it('rechaza nombre de 2 caracteres', () => {
    expect(isValidBusinessName('AB')).toBe(false)
  })

  it('rechaza nombre de 101 caracteres', () => {
    const long = 'A'.repeat(101)
    expect(isValidBusinessName(long)).toBe(false)
  })

  it('acepta nombre de exactamente 100 caracteres', () => {
    const max = 'A'.repeat(100)
    expect(isValidBusinessName(max)).toBe(true)
  })

  it('acepta nombre de exactamente 3 caracteres', () => {
    expect(isValidBusinessName('ABC')).toBe(true)
  })

  it('rechaza caracteres no permitidos ($, %, @, #)', () => {
    expect(isValidBusinessName('Empresa $100')).toBe(false)
    expect(isValidBusinessName('Café@Noche')).toBe(false)
    expect(isValidBusinessName('Bar #1')).toBe(false)
  })

  it('rechaza string vacío', () => {
    expect(isValidBusinessName('')).toBe(false)
  })

  it('rechaza null/undefined', () => {
    expect(isValidBusinessName(null)).toBe(false)
    expect(isValidBusinessName(undefined)).toBe(false)
  })

  it('rechaza string solo con espacios', () => {
    expect(isValidBusinessName('   ')).toBe(false)
  })
})

// ─── Tests de isValidUsername ────────────────────────────────────────────────

describe('isValidUsername', () => {
  it('acepta "admin"', () => {
    expect(isValidUsername('admin')).toBe(true)
  })

  it('acepta "user_123"', () => {
    expect(isValidUsername('user_123')).toBe(true)
  })

  it('acepta "cajero-01"', () => {
    expect(isValidUsername('cajero-01')).toBe(true)
  })

  it('acepta exactamente 30 caracteres', () => {
    const max = 'a'.repeat(30)
    expect(isValidUsername(max)).toBe(true)
  })

  it('rechaza username de 2 caracteres', () => {
    expect(isValidUsername('ab')).toBe(false)
  })

  it('rechaza username de 31 caracteres', () => {
    const tooLong = 'a'.repeat(31)
    expect(isValidUsername(tooLong)).toBe(false)
  })

  it('rechaza username con espacios', () => {
    expect(isValidUsername('user admin')).toBe(false)
  })

  it('rechaza username con caracteres especiales', () => {
    expect(isValidUsername('user@admin')).toBe(false)
    expect(isValidUsername('user.admin')).toBe(false)
    expect(isValidUsername('user!admin')).toBe(false)
  })

  it('rechaza string vacío', () => {
    expect(isValidUsername('')).toBe(false)
  })

  it('rechaza null/undefined', () => {
    expect(isValidUsername(null)).toBe(false)
    expect(isValidUsername(undefined)).toBe(false)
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

// ─── Tests de passwordStrength ───────────────────────────────────────────────

describe('passwordStrength', () => {
  it('retorna 0 para contraseña vacía', () => {
    expect(passwordStrength('')).toBe(0)
  })

  it('retorna 0 para contraseña de 7 caracteres', () => {
    expect(passwordStrength('1234567')).toBe(0)
  })

  it('retorna 0 para null/undefined', () => {
    expect(passwordStrength(null)).toBe(0)
    expect(passwordStrength(undefined)).toBe(0)
  })

  // Score base = 1 cuando cumple el mínimo de 8 caracteres
  it('retorna 2 para contraseña de 8+ caracteres con 1 categoría', () => {
    // Solo dígitos
    expect(passwordStrength('12345678')).toBe(2)
    // Solo minúsculas
    expect(passwordStrength('aaaaaaaa')).toBe(2)
    // Solo mayúsculas
    expect(passwordStrength('AAAAAAAA')).toBe(2)
  })

  it('retorna 3 con dos categorías (mayúscula + minúscula)', () => {
    expect(passwordStrength('Aaaaaaaa')).toBe(3)
  })

  it('retorna 3 con dos categorías (mayúscula + número)', () => {
    expect(passwordStrength('AAAAAAA1')).toBe(3)
  })

  it('retorna 4 con tres categorías (mayúscula + minúscula + número)', () => {
    expect(passwordStrength('Aa12345678')).toBe(4)
  })

  it('retorna 5 con cuatro categorías (mayúscula + minúscula + número + símbolo)', () => {
    expect(passwordStrength('Aa12345678!')).toBe(5)
    expect(passwordStrength('MiPass123!')).toBe(5)
    expect(passwordStrength('Aa1!aaaa')).toBe(5)
  })

  it('retorna valor máximo 5', () => {
    const veryStrong = 'Aa1!Bb2@Cc3#Dd4$'
    expect(passwordStrength(veryStrong)).toBe(5)
  })
})
