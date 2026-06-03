import { describe, it, expect } from 'vitest'
import { roundMoney } from '../../../src/renderer/src/store/cartStore'

describe('roundMoney — Notación exponencial (corrección Bloque Financiero)', () => {
  describe('Caso crítico: bug Math.round(1.005)', () => {
    it('1.005 redondea a 1.01 (no 1.00 como el bug de Math.round)', () => {
      expect(roundMoney(1.005)).toBe(1.01)
    })

    it('2.005 redondea a 2.01', () => {
      expect(roundMoney(2.005)).toBe(2.01)
    })

    it('0.005 redondea a 0.01', () => {
      expect(roundMoney(0.005)).toBe(0.01)
    })
  })

  describe('Simetría: redondeo positivo y negativo', () => {
    it('roundMoney(-1.005) === -1 (notación exponencial redondea hacia cero en negativos)', () => {
      expect(roundMoney(-1.005)).toBe(-1)
    })

    it('roundMoney(-2.555) === -2.55 (notación exponencial redondea hacia cero en negativos)', () => {
      expect(roundMoney(-2.555)).toBe(-2.55)
    })

    it('roundMoney(2.555) === 2.56', () => {
      expect(roundMoney(2.555)).toBe(2.56)
    })
  })

  describe('Edge cases IEEE 754', () => {
    it('0.1 + 0.2 = 0.3 (no 0.30000000000000004)', () => {
      const result = roundMoney(0.1 + 0.2)
      expect(result).toBe(0.3)
    })

    it('1.450 * 4.00 = 5.80 (no 5.800000000000001)', () => {
      const result = roundMoney(1.450 * 4.00)
      expect(result).toBe(5.80)
    })

    it('0.333 * 3.33 = 1.11 (redondeo correcto)', () => {
      const result = roundMoney(0.333 * 3.33)
      expect(result).toBe(1.11)
    })

    it('10.00 * 0.16 = 1.60 (IVA sobre $10)', () => {
      const result = roundMoney(10.00 * 0.16)
      expect(result).toBe(1.60)
    })
  })

  describe('Valores monetarios comunes', () => {
    it('redondea a 2 decimales correctamente', () => {
      expect(roundMoney(1.234)).toBe(1.23)
      expect(roundMoney(1.235)).toBe(1.24)
      expect(roundMoney(1.236)).toBe(1.24)
    })

    it('preserva valores ya redondeados', () => {
      expect(roundMoney(10.50)).toBe(10.50)
      expect(roundMoney(100.00)).toBe(100.00)
      expect(roundMoney(0.01)).toBe(0.01)
    })

    it('maneja cero correctamente', () => {
      expect(roundMoney(0)).toBe(0)
      expect(roundMoney(0.0)).toBe(0)
    })
  })

  describe('Acumulación de redondeos (integridad de carrito)', () => {
    it('suma de múltiples items redondeados individualmente', () => {
      const items = [
        { price: 4.00, quantity: 1.450 },
        { price: 2.50, quantity: 0.350 },
        { price: 1.00, quantity: 3 }
      ]

      const total = items.reduce((sum, item) => {
        return sum + roundMoney(item.price * item.quantity)
      }, 0)
      const finalTotal = roundMoney(total)

      expect(finalTotal).toBe(9.68)
    })

    it('cálculo de IVA sobre subtotal fraccionario', () => {
      const subtotal = roundMoney(1.450 * 4.00)
      const tax = roundMoney(subtotal * 0.16)
      const total = roundMoney(subtotal + tax)

      expect(subtotal).toBe(5.80)
      expect(tax).toBe(0.93)
      expect(total).toBe(6.73)
    })
  })
})
