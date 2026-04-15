import { describe, it, expect } from 'vitest'
import {
  vesToUsd,
  usdToVes,
  calculatePaymentSummary,
  buildPaymentsArray
} from '../../../src/renderer/src/utils/paymentCalculator'

// ─── vesToUsd ─────────────────────────────────────────────────────────────────

describe('vesToUsd', () => {
  it('convierte Bs a USD con redondeo a 2 decimales', () => {
    // 100 Bs ÷ 40 = $2.50
    expect(vesToUsd(100, 40)).toBe(2.5)
  })

  it('redondea correctamente para evitar errores de punto flotante', () => {
    // 1 Bs ÷ 3 = 0.333... → debe redondear a 0.33
    expect(vesToUsd(1, 3)).toBe(0.33)
  })

  it('retorna 0 si la tasa es 0', () => {
    expect(vesToUsd(100, 0)).toBe(0)
  })

  it('retorna 0 si la tasa es negativa', () => {
    expect(vesToUsd(100, -5)).toBe(0)
  })

  it('retorna 0 si la tasa es null', () => {
    expect(vesToUsd(100, null)).toBe(0)
  })
})

// ─── usdToVes ─────────────────────────────────────────────────────────────────

describe('usdToVes', () => {
  it('convierte USD a Bs con redondeo a 2 decimales', () => {
    // $10 × 36.55 = 365.50
    expect(usdToVes(10, 36.55)).toBe(365.5)
  })

  it('redondea correctamente para evitar errores de punto flotante', () => {
    // $1 × 47.15 = 47.15 exacto
    expect(usdToVes(1, 47.15)).toBe(47.15)
  })

  it('retorna 0 si el monto es 0', () => {
    expect(usdToVes(0, 40)).toBe(0)
  })

  it('precision: $0.01 × 40 = 0.40', () => {
    expect(usdToVes(0.01, 40)).toBe(0.4)
  })
})

// ─── calculatePaymentSummary ──────────────────────────────────────────────────

describe('calculatePaymentSummary', () => {
  const rate = 40 // Bs por $1 USD (tasa simple para tests)

  it('pago exacto en USD: isPaid=true, changeUsd=0', () => {
    const inputs = { cashUsd: 10, cashVes: 0, pagoMovilVes: 0, posVes: 0, zelleUsd: 0 }
    const result = calculatePaymentSummary(inputs, 10, rate)

    expect(result.isPaid).toBe(true)
    expect(result.changeUsd).toBe(0)
    expect(result.changeVes).toBe(0)
    expect(result.totalPaidUsd).toBe(10)
    expect(result.differenceUsd).toBe(0)
  })

  it('pago con vuelto: cliente paga $20 por una compra de $10', () => {
    const inputs = { cashUsd: 20, cashVes: 0, pagoMovilVes: 0, posVes: 0, zelleUsd: 0 }
    const result = calculatePaymentSummary(inputs, 10, rate)

    expect(result.isPaid).toBe(true)
    expect(result.changeUsd).toBe(10)
    expect(result.changeVes).toBe(400) // $10 × 40 = 400 Bs
    expect(result.differenceUsd).toBe(10)
  })

  it('pago insuficiente: falta dinero', () => {
    const inputs = { cashUsd: 5, cashVes: 0, pagoMovilVes: 0, posVes: 0, zelleUsd: 0 }
    const result = calculatePaymentSummary(inputs, 10, rate)

    expect(result.isPaid).toBe(false)
    expect(result.changeUsd).toBe(0)
    expect(result.differenceUsd).toBe(-5)
  })

  it('pago mixto USD + Bs: convierte Bs a USD correctamente', () => {
    // $5 USD + 200 Bs (= $5 USD a tasa 40) = $10 total → pago exacto
    const inputs = { cashUsd: 5, cashVes: 200, pagoMovilVes: 0, posVes: 0, zelleUsd: 0 }
    const result = calculatePaymentSummary(inputs, 10, rate)

    expect(result.isPaid).toBe(true)
    expect(result.totalPaidUsd).toBe(10)
    expect(result.changeUsd).toBe(0)
  })

  it('pago mixto con todos los metodos', () => {
    // $2 cash + $1 zelle + 40 Bs pago movil (=$1) + 40 Bs pos (=$1) + 200 Bs cash (=$5) = $10
    const inputs = {
      cashUsd: 2,
      zelleUsd: 1,
      pagoMovilVes: 40,
      posVes: 40,
      cashVes: 200
    }
    const result = calculatePaymentSummary(inputs, 10, rate)

    expect(result.isPaid).toBe(true)
    expect(result.totalPaidUsd).toBe(10)
  })

  it('pago mixto con vuelto en Bs', () => {
    // $5 + 240 Bs (=$6) = $11 por compra de $10 → vuelto $1 = 40 Bs
    const inputs = { cashUsd: 5, cashVes: 240, pagoMovilVes: 0, posVes: 0, zelleUsd: 0 }
    const result = calculatePaymentSummary(inputs, 10, rate)

    expect(result.isPaid).toBe(true)
    expect(result.changeUsd).toBe(1)
    expect(result.changeVes).toBe(40)
  })

  it('inputs vacios equivalen a pago de $0', () => {
    const result = calculatePaymentSummary({}, 10, rate)

    expect(result.isPaid).toBe(false)
    expect(result.totalPaidUsd).toBe(0)
    expect(result.differenceUsd).toBe(-10)
  })
})

// ─── buildPaymentsArray ───────────────────────────────────────────────────────

describe('buildPaymentsArray', () => {
  const rate = 40

  it('filtra metodos con monto 0', () => {
    const inputs = { cashUsd: 10, cashVes: 0, pagoMovilVes: 0, posVes: 0, zelleUsd: 0 }
    const payments = buildPaymentsArray(inputs, rate)

    expect(payments).toHaveLength(1)
    expect(payments[0].method).toBe('CASH_USD')
  })

  it('incluye todos los metodos con monto > 0', () => {
    const inputs = {
      cashUsd: 5,
      cashVes: 100,
      pagoMovilVes: 50,
      posVes: 80,
      zelleUsd: 2
    }
    const payments = buildPaymentsArray(inputs, rate)

    expect(payments).toHaveLength(5)
    const methods = payments.map((p) => p.method)
    expect(methods).toContain('CASH_USD')
    expect(methods).toContain('CASH_BS')
    expect(methods).toContain('PAGO_MOVIL')
    expect(methods).toContain('CARD')
    expect(methods).toContain('ZELLE')
  })

  it('asigna amountUsd y amountVes correctamente para pagos en Bs', () => {
    const inputs = { cashVes: 200, cashUsd: 0, pagoMovilVes: 0, posVes: 0, zelleUsd: 0 }
    const payments = buildPaymentsArray(inputs, rate)

    expect(payments[0].method).toBe('CASH_BS')
    expect(payments[0].amountVes).toBe(200)
    expect(payments[0].amountUsd).toBe(5) // 200 / 40 = $5
  })

  it('incluye referenceCode para Pago Movil', () => {
    const inputs = { pagoMovilVes: 100, pagoMovilRef: 'REF-001', cashUsd: 0, cashVes: 0, posVes: 0, zelleUsd: 0 }
    const payments = buildPaymentsArray(inputs, rate)

    const pm = payments.find((p) => p.method === 'PAGO_MOVIL')
    expect(pm).toBeDefined()
    expect(pm.referenceCode).toBe('REF-001')
  })

  it('incluye referenceCode para Punto de Venta', () => {
    const inputs = { posVes: 150, posRef: 'POS-XYZ', cashUsd: 0, cashVes: 0, pagoMovilVes: 0, zelleUsd: 0 }
    const payments = buildPaymentsArray(inputs, rate)

    const card = payments.find((p) => p.method === 'CARD')
    expect(card).toBeDefined()
    expect(card.referenceCode).toBe('POS-XYZ')
  })

  it('referenceCode es null si el campo esta vacio', () => {
    const inputs = { pagoMovilVes: 100, pagoMovilRef: '', cashUsd: 0, cashVes: 0, posVes: 0, zelleUsd: 0 }
    const payments = buildPaymentsArray(inputs, rate)

    const pm = payments.find((p) => p.method === 'PAGO_MOVIL')
    expect(pm.referenceCode).toBeNull()
  })

  it('retorna array vacio si todos los montos son 0', () => {
    const inputs = { cashUsd: 0, cashVes: 0, pagoMovilVes: 0, posVes: 0, zelleUsd: 0 }
    const payments = buildPaymentsArray(inputs, rate)

    expect(payments).toHaveLength(0)
  })
})

// ─── parseVES ─────────────────────────────────────────────────────────────────

import { parseVES, formatVESInput, floatToVESString } from '../../../src/renderer/src/utils/paymentCalculator'

describe('parseVES', () => {
  it('convierte formato venezolano con coma decimal a float', () => {
    expect(parseVES('1.234,56')).toBe(1234.56)
  })

  it('convierte numero sin decimales', () => {
    expect(parseVES('1.000')).toBe(1000)
  })

  it('convierte numero simple sin formato', () => {
    expect(parseVES('47')).toBe(47)
  })

  it('retorna 0 para string vacio', () => {
    expect(parseVES('')).toBe(0)
  })

  it('retorna 0 para null o undefined', () => {
    expect(parseVES(null)).toBe(0)
    expect(parseVES(undefined)).toBe(0)
  })

  it('retorna 0 para texto no numerico', () => {
    expect(parseVES('abc')).toBe(0)
  })

  it('maneja montos grandes correctamente', () => {
    expect(parseVES('1.234.567,89')).toBe(1234567.89)
  })
})

// ─── formatVESInput ───────────────────────────────────────────────────────────

describe('formatVESInput', () => {
  it('agrega punto de miles al escribir 4 digitos', () => {
    expect(formatVESInput('1234')).toBe('1.234')
  })

  it('agrega puntos de miles correctamente para 7 digitos', () => {
    expect(formatVESInput('1234567')).toBe('1.234.567')
  })

  it('preserva la coma decimal al escribir', () => {
    expect(formatVESInput('1234,56')).toBe('1.234,56')
  })

  it('retorna string vacio para input vacio', () => {
    expect(formatVESInput('')).toBe('')
  })

  it('elimina caracteres no numericos excepto la coma', () => {
    expect(formatVESInput('12.34')).toBe('1.234')
  })

  it('permite solo una coma decimal', () => {
    // Segunda coma debe ignorarse
    expect(formatVESInput('12,34,56')).toBe('12,3456')
  })
})

// ─── floatToVESString ─────────────────────────────────────────────────────────

describe('floatToVESString', () => {
  it('convierte float a formato venezolano con 2 decimales', () => {
    expect(floatToVESString(1234.56)).toBe('1.234,56')
  })

  it('agrega ceros decimales si el numero es entero', () => {
    expect(floatToVESString(1000)).toBe('1.000,00')
  })

  it('redondea a 2 decimales', () => {
    expect(floatToVESString(47.155)).toBe('47,16')
  })

  it('retorna string vacio para 0', () => {
    expect(floatToVESString(0)).toBe('')
  })

  it('retorna string vacio para valores negativos', () => {
    expect(floatToVESString(-5)).toBe('')
  })

  it('maneja montos grandes correctamente', () => {
    expect(floatToVESString(1234567.89)).toBe('1.234.567,89')
  })
})
