import { describe, it, expect } from 'vitest'
import { formatUSD, formatVES, toVES, toUSD } from '../../../src/renderer/src/utils/currency'

// ─── Tests de formatUSD ───────────────────────────────────────────────────────

describe('formatUSD', () => {
  it('formatea un monto positivo correctamente', () => {
    expect(formatUSD(10.5)).toBe('$ 10.50')
  })

  it('formatea cero correctamente', () => {
    expect(formatUSD(0)).toBe('$ 0.00')
  })

  it('retorna $ 0.00 para valores no numéricos', () => {
    expect(formatUSD('abc')).toBe('$ 0.00')
    expect(formatUSD(null)).toBe('$ 0.00')
    expect(formatUSD(undefined)).toBe('$ 0.00')
  })

  it('retorna $ 0.00 para Infinity', () => {
    expect(formatUSD(Infinity)).toBe('$ 0.00')
  })
})

// ─── Tests de formatVES ───────────────────────────────────────────────────────

describe('formatVES', () => {
  it('formatea un monto positivo correctamente', () => {
    // Verifica que el resultado termina en " Bs" y contiene el número
    const result = formatVES(365.5)
    expect(result).toContain('Bs')
    expect(result).toContain('365')
  })

  it('retorna 0.00 Bs para valores no numéricos', () => {
    expect(formatVES(null)).toBe('0.00 Bs')
    expect(formatVES(undefined)).toBe('0.00 Bs')
  })
})

// ─── Tests de toVES — precisión de punto flotante ────────────────────────────

describe('toVES', () => {
  it('convierte $10.00 a tasa 36.55 = exactamente 365.50 Bs', () => {
    // Este es el test crítico de redondeo: sin toFixed daría 365.5000000000001
    expect(toVES(10, 36.55)).toBe(365.5)
  })

  it('convierte $1.00 a tasa 36.55 = 36.55 Bs', () => {
    expect(toVES(1, 36.55)).toBe(36.55)
  })

  it('convierte $0.00 = 0 Bs', () => {
    expect(toVES(0, 36.55)).toBe(0)
  })

  it('retorna 0 si la tasa es cero', () => {
    expect(toVES(100, 0)).toBe(0)
  })

  it('retorna 0 si la tasa es negativa', () => {
    expect(toVES(100, -5)).toBe(0)
  })

  it('retorna 0 para inputs no numéricos', () => {
    expect(toVES('10', 36.55)).toBe(0)
    expect(toVES(10, null)).toBe(0)
  })

  it('el resultado es un número con máximo 2 decimales', () => {
    const result = toVES(10, 36.55)
    const decimals = result.toString().split('.')[1]?.length ?? 0
    expect(decimals).toBeLessThanOrEqual(2)
  })
})

// ─── Tests de toUSD ───────────────────────────────────────────────────────────

describe('toUSD', () => {
  it('convierte 365.50 Bs a tasa 36.55 = $10.00', () => {
    expect(toUSD(365.5, 36.55)).toBe(10)
  })

  it('retorna 0 si la tasa es cero', () => {
    expect(toUSD(365.5, 0)).toBe(0)
  })

  it('retorna 0 para inputs no numéricos', () => {
    expect(toUSD(null, 36.55)).toBe(0)
  })
})
