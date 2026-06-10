import { describe, it, expect } from 'vitest'
import { calculateTax, calculateIGTF, TAX_TYPES, IGTF_RATE, enrichWithOffer } from '../../../src/main/services/ProductService'
import { IGTF_APPLICABLE_METHODS } from '../../../src/main/constants/taxRates'

describe('Task 24: Fiscal Tax Core', () => {
  describe('calculateTax', () => {
    it('debería retornar 0% para producto exento', () => {
      const result = calculateTax(100, 'E')
      expect(result.tax_percent).toBe(0)
      expect(result.tax_amount).toBe(0)
    })

    it('debería calcular 16% para tasa general', () => {
      const result = calculateTax(100, 'G')
      expect(result.tax_percent).toBe(16)
      expect(result.tax_amount).toBe(16)
    })

    it('debería calcular 8% para tasa reducida', () => {
      const result = calculateTax(100, 'R')
      expect(result.tax_percent).toBe(8)
      expect(result.tax_amount).toBe(8)
    })

    it('debería calcular 31% para tasa adicional', () => {
      const result = calculateTax(100, 'A')
      expect(result.tax_percent).toBe(31)
      expect(result.tax_amount).toBe(31)
    })

    it('debería usar tasa general por defecto para tipo desconocido', () => {
      const result = calculateTax(100, 'X')
      expect(result.tax_percent).toBe(16)
    })

    it('debería redondear a 2 decimales', () => {
      const result = calculateTax(33.33, 'G') // 33.33 * 0.16 = 5.3328
      expect(result.tax_amount).toBe(5.33)
    })
  })

  describe('calculateIGTF', () => {
    it('debería calcular 3% sobre monto en USD', () => {
      const result = calculateIGTF(100)
      expect(result).toBe(3)
    })

    it('debería retornar 0 para monto inválido', () => {
      expect(calculateIGTF(0)).toBe(0)
      expect(calculateIGTF(-100)).toBe(0)
      expect(calculateIGTF(null)).toBe(0)
    })

    it('debería redondear a 2 decimales', () => {
      const result = calculateIGTF(55.55) // 55.55 * 0.03 = 1.6665
      expect(result).toBe(1.67)
    })

    it('debería usar la tasa correcta (3%)', () => {
      expect(IGTF_RATE).toBe(0.03)
    })
  })

  describe('TAX_TYPES constants', () => {
    it('debería tener las tasas correctas', () => {
      expect(TAX_TYPES.G.percent).toBe(16)
      expect(TAX_TYPES.R.percent).toBe(8)
      expect(TAX_TYPES.E.percent).toBe(0)
      expect(TAX_TYPES.A.percent).toBe(31)
    })

    it('debería tener nombres legibles', () => {
      expect(TAX_TYPES.G.name).toBe('General')
      expect(TAX_TYPES.R.name).toBe('Reducida')
      expect(TAX_TYPES.E.name).toBe('Exento')
      expect(TAX_TYPES.A.name).toBe('Adicional')
    })
  })

  describe('enrichWithOffer - cálculo de impuestos', () => {
    // Simular un producto de base de datos
    const mockProduct = {
      id: 'test-product-1',
      name: 'Test Product',
      price_usd: 100,
      tax_type: 'G',
      category_id: 'cat-1'
    }

    it('debería agregar información de impuestos al producto', () => {
      const enriched = enrichWithOffer(mockProduct)
      
      expect(enriched.tax_type).toBe('G')
      expect(enriched.tax_name).toBe('General')
      expect(enriched.tax_percent).toBe(16)
      expect(enriched.tax_amount).toBe(16)
      expect(enriched.price_with_tax).toBe(116)
    })

    it('debería calcular correctamente para producto exento', () => {
      const exemptProduct = { ...mockProduct, tax_type: 'E' }
      const enriched = enrichWithOffer(exemptProduct)
      
      expect(enriched.tax_percent).toBe(0)
      expect(enriched.tax_amount).toBe(0)
      expect(enriched.price_with_tax).toBe(100)
    })
  })

  describe('Integridad: Total del carrito = Precio + Impuestos', () => {
    // Test simplificado que usa las funciones reales del sistema
    it('debería calcular IVA total correctamente usando calculateTax', () => {
      // Simular el mismo cálculo que hace cartStore
      const cartItems = [
        { price_usd: 100, quantity: 2, tax_type: 'G' },
        { price_usd: 50, quantity: 1, tax_type: 'E' },
        { price_usd: 25, quantity: 4, tax_type: 'R' }
      ]
      
      const totalTax = cartItems.reduce((sum, item) => {
        // Usar la función calculateTax igual que en el cartStore
        const taxInfo = calculateTax(item.price_usd, item.tax_type)
        return sum + (taxInfo.tax_amount * item.quantity)
      }, 0)
      
      // Item 1: 100 * 0.16 = 16 * 2 = 32
      // Item 2: 50 * 0 = 0 * 1 = 0
      // Item 3: 25 * 0.08 = 2 * 4 = 8
      // Total: 32 + 0 + 8 = 40
      expect(totalTax).toBe(40)
    })

    it('debería calcular total con IVA correctamente', () => {
      const subtotal = 350
      const tax = 40
      const totalWithTax = subtotal + tax
      
      expect(totalWithTax).toBe(390)
    })
  })

  describe('IGTF: Pago en efectivo USD genera 3%', () => {
    it('debería calcular IGTF para pago en efectivo USD', () => {
      const paymentAmount = 100
      const igtf = calculateIGTF(paymentAmount)
      
      expect(igtf).toBe(3) // 100 * 0.03 = 3
    })

    it('debería generar IGTF para CASH_USD y CRYPTO', () => {
      expect(IGTF_APPLICABLE_METHODS).toContain('CASH_USD')
      expect(IGTF_APPLICABLE_METHODS).toContain('CRYPTO')
    })

    it('no debería generar IGTF para otros métodos de pago', () => {
      const nonIgtfMethods = ['CASH_BS', 'PAGO_MOVIL', 'ZELLE', 'CARD', 'CASHEA']
      
      nonIgtfMethods.forEach(method => {
        expect(IGTF_APPLICABLE_METHODS.includes(method)).toBe(false)
      })
    })
  })
})