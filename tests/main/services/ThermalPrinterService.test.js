import { describe, it, expect } from 'vitest'
import { buildReceipt, buildReceiptWith, createHelpers } from '../../../src/main/services/ThermalPrinterService'
import iconv from 'iconv-lite'

const BASE_SALE = {
  id: 'abc123',
  invoice_number: 1,
  total_usd: 25.5,
  total_bs: 1193.4,
  exchange_rate: 46.8,
  created_at: '2026-06-05T14:30:00.000Z',
  cashier_name: 'Admin',
  customer_name: null,
  customer_tax_id: null,
  customer_id_number: null,
  is_credit: 0,
  credit_amount_usd: 0
}

const BASE_ITEMS = [
  { product_name: 'Arroz Premium 1kg', quantity: 2, unit_type: 'unit', price_usd: 5.0, total_usd: 10.0 },
  { product_name: 'Harina PAN 1kg', quantity: 3, unit_type: 'unit', price_usd: 2.5, total_usd: 7.5 },
  { product_name: 'Carne de Res (kg)', quantity: 1.5, unit_type: 'kg', price_usd: 8.0, total_usd: 12.0 }
]

const BASE_PAYMENTS = [
  { method: 'CASH_USD', amount_usd: 25.5, amount_bs: 0, reference_code: null },
  { method: 'ZELLE', amount_usd: 5.0, amount_bs: 0, reference_code: 'ZELLE-123' }
]

const BASE_BUSINESS = {
  business_name: 'Mi Negocio C.A.',
  rif: 'J123456780',
  business_address: 'Av. Principal, Local 5, Caracas',
  business_phone: '0212-5555555'
}

/**
 * Ayudante: busca una subcadena textual (UTF-8) dentro de un buffer ESC/POS.
 * El buffer usa CP850, asÃ­ que decodificamos con TextDecoder('utf-8') para strings ASCII/UTF-8,
 * pero para caracteres espaÃ±oles (Ã±) primero decodificamos con CP850.
 */
function bufContainsText(buf, text) {
  const decoded = iconv.decode(Buffer.from(buf), 'CP850')
  return decoded.includes(text)
}

function countLines(buf) {
  const lf = buf.filter((b) => b === 0x0A).length
  return lf
}

describe('buildReceipt', () => {
  it('retorna un Buffer', () => {
    const result = buildReceipt(BASE_SALE, BASE_ITEMS, BASE_PAYMENTS, BASE_BUSINESS)
    expect(result).toBeInstanceOf(Buffer)
  })

  it('empieza con INIT ESC/POS (0x1B 0x40)', () => {
    const result = buildReceipt(BASE_SALE, BASE_ITEMS, BASE_PAYMENTS, BASE_BUSINESS)
    expect(result[0]).toBe(0x1B)
    expect(result[1]).toBe(0x40)
  })

  it('termina con CUT (0x1D 0x56 0x00) precedido de FEED_3', () => {
    const result = buildReceipt(BASE_SALE, BASE_ITEMS, BASE_PAYMENTS, BASE_BUSINESS)
    const len = result.length
    expect(result[len - 3]).toBe(0x1D)
    expect(result[len - 2]).toBe(0x56)
    expect(result[len - 1]).toBe(0x00)
    // FEED_3 son 3 bytes: 0x1B 0x64 0x03
    expect(result[len - 6]).toBe(0x1B)
    expect(result[len - 5]).toBe(0x64)
    expect(result[len - 4]).toBe(0x03)
  })

  it('incluye el nombre del negocio', () => {
    const buf = buildReceipt(BASE_SALE, BASE_ITEMS, BASE_PAYMENTS, BASE_BUSINESS)
    expect(bufContainsText(buf, 'Mi Negocio C.A.')).toBe(true)
  })

  it('formatea el RIF con guiones: J-12345678-0', () => {
    const buf = buildReceipt(BASE_SALE, BASE_ITEMS, BASE_PAYMENTS, BASE_BUSINESS)
    expect(bufContainsText(buf, 'J-12345678-0')).toBe(true)
  })

  it('incluye la direcciÃ³n del negocio', () => {
    const buf = buildReceipt(BASE_SALE, BASE_ITEMS, BASE_PAYMENTS, BASE_BUSINESS)
    expect(bufContainsText(buf, 'Av. Principal, Local 5, Caracas')).toBe(true)
  })

  it('incluye el telÃ©fono del negocio', () => {
    const buf = buildReceipt(BASE_SALE, BASE_ITEMS, BASE_PAYMENTS, BASE_BUSINESS)
    expect(bufContainsText(buf, 'Telf: 0212-5555555')).toBe(true)
  })

  it('incluye nÃºmero de factura secuencial FACT-000001', () => {
    const buf = buildReceipt(BASE_SALE, BASE_ITEMS, BASE_PAYMENTS, BASE_BUSINESS)
    expect(bufContainsText(buf, 'FACT-000001')).toBe(true)
  })

  it('pierde 6 dÃ­gitos para FACT-000042', () => {
    const sale42 = { ...BASE_SALE, invoice_number: 42 }
    const buf = buildReceipt(sale42, BASE_ITEMS, BASE_PAYMENTS, BASE_BUSINESS)
    expect(bufContainsText(buf, 'FACT-000042')).toBe(true)
  })

  it('usa UUID truncado si no hay invoice_number', () => {
    const noInv = { ...BASE_SALE, invoice_number: null }
    const buf = buildReceipt(noInv, BASE_ITEMS, BASE_PAYMENTS, BASE_BUSINESS)
    expect(bufContainsText(buf, '#ABC123')).toBe(true)
  })

  it('incluye nombre del cajero', () => {
    const buf = buildReceipt(BASE_SALE, BASE_ITEMS, BASE_PAYMENTS, BASE_BUSINESS)
    expect(bufContainsText(buf, 'Admin')).toBe(true)
  })

  it('incluye nombres de productos en las lÃ­neas de items', () => {
    const buf = buildReceipt(BASE_SALE, BASE_ITEMS, BASE_PAYMENTS, BASE_BUSINESS)
    expect(bufContainsText(buf, 'Arroz Premium 1kg')).toBe(true)
    expect(bufContainsText(buf, 'Harina PAN 1kg')).toBe(true)
    expect(bufContainsText(buf, 'Carne de Res (kg)')).toBe(true)
  })

  it('incluye cantidades con formato segÃºn unit_type (un)', () => {
    const buf = buildReceipt(BASE_SALE, BASE_ITEMS, BASE_PAYMENTS, BASE_BUSINESS)
    expect(bufContainsText(buf, '2 un')).toBe(true)
    expect(bufContainsText(buf, '3 un')).toBe(true)
    expect(bufContainsText(buf, '1.500 kg')).toBe(true)
  })

  it('incluye precios de items en USD', () => {
    const buf = buildReceipt(BASE_SALE, BASE_ITEMS, BASE_PAYMENTS, BASE_BUSINESS)
    expect(bufContainsText(buf, '$10.00')).toBe(true)
    expect(bufContainsText(buf, '$7.50')).toBe(true)
    expect(bufContainsText(buf, '$12.00')).toBe(true)
  })

  it('incluye TOTAL USD y TOTAL Bs', () => {
    const buf = buildReceipt(BASE_SALE, BASE_ITEMS, BASE_PAYMENTS, BASE_BUSINESS)
    expect(bufContainsText(buf, 'TOTAL USD')).toBe(true)
    expect(bufContainsText(buf, '$25.50')).toBe(true)
    expect(bufContainsText(buf, 'TOTAL Bs')).toBe(true)
    expect(bufContainsText(buf, 'Bs 1193.40')).toBe(true)
  })

  it('incluye la tasa de cambio', () => {
    const buf = buildReceipt(BASE_SALE, BASE_ITEMS, BASE_PAYMENTS, BASE_BUSINESS)
    expect(bufContainsText(buf, 'Bs 46.80 / $1')).toBe(true)
  })

  it('incluye desglose de mÃ©todos de pago con etiquetas en espaÃ±ol', () => {
    const buf = buildReceipt(BASE_SALE, BASE_ITEMS, BASE_PAYMENTS, BASE_BUSINESS)
    expect(bufContainsText(buf, 'Efectivo USD')).toBe(true)
    expect(bufContainsText(buf, 'Zelle')).toBe(true)
  })

  it('incluye referencia de pago cuando existe', () => {
    const buf = buildReceipt(BASE_SALE, BASE_ITEMS, BASE_PAYMENTS, BASE_BUSINESS)
    expect(bufContainsText(buf, 'Ref: ZELLE-123')).toBe(true)
  })

  it('incluye crÃ©dito pendiente cuando is_credit=1', () => {
    const creditSale = {
      ...BASE_SALE,
      is_credit: 1,
      credit_amount_usd: 15.0,
      total_usd: 40.0,
      total_bs: 0
    }
    const buf = buildReceipt(creditSale, BASE_ITEMS, BASE_PAYMENTS, BASE_BUSINESS)
    expect(bufContainsText(buf, 'CREDITO PENDIENTE')).toBe(true)
    expect(bufContainsText(buf, '$15.00')).toBe(true)
  })

  it('incluye datos del cliente cuando customer_name estÃ¡ presente', () => {
    const withCustomer = {
      ...BASE_SALE,
      customer_name: 'Juan PÃ©rez',
      customer_tax_id: 'V12345678'
    }
    const buf = buildReceipt(withCustomer, BASE_ITEMS, BASE_PAYMENTS, BASE_BUSINESS)
    expect(bufContainsText(buf, 'Juan PÃ©rez')).toBe(true)
    expect(bufContainsText(buf, 'V12345678')).toBe(true)
  })

  it('incluye footer legal', () => {
    const buf = buildReceipt(BASE_SALE, BASE_ITEMS, BASE_PAYMENTS, BASE_BUSINESS)
    expect(bufContainsText(buf, 'Gracias por su compra')).toBe(true)
    expect(bufContainsText(buf, 'Factura Simplificada')).toBe(true)
    expect(bufContainsText(buf, 'Conserve su ticket')).toBe(true)
  })

  it('usa defaults si business es null', () => {
    const buf = buildReceipt(BASE_SALE, BASE_ITEMS, BASE_PAYMENTS, null)
    expect(bufContainsText(buf, 'Reina POS')).toBe(true)
    expect(bufContainsText(buf, 'J-00000000-0')).toBe(true)
  })

  it('usa defaults si business estÃ¡ vacÃ­o', () => {
    const buf = buildReceipt(BASE_SALE, BASE_ITEMS, BASE_PAYMENTS, {})
    expect(bufContainsText(buf, 'Reina POS')).toBe(true)
    expect(bufContainsText(buf, 'J-00000000-0')).toBe(true)
  })

  it('codifica caracteres espaÃ±oles en CP850 (Ã±, Ã‘, acentos)', () => {
    const spanishItems = [
      {
        product_name: 'PiÃ±a',
        quantity: 1,
        unit_type: 'unit',
        price_usd: 2.0,
        total_usd: 2.0
      },
      {
        product_name: 'Ã‘oquis',
        quantity: 1,
        unit_type: 'unit',
        price_usd: 3.0,
        total_usd: 3.0
      },
      {
        product_name: 'Ã‰xito',
        quantity: 1,
        unit_type: 'unit',
        price_usd: 5.0,
        total_usd: 5.0
      }
    ]
    const buf = buildReceipt(BASE_SALE, spanishItems, BASE_PAYMENTS, BASE_BUSINESS)

    // VerificaciÃ³n a nivel de buffer: buscamos la representaciÃ³n en CP850
    // Ã‘ mayÃºscula en CP850 = 0xA5, Ã± = 0xA4, Ã© = 0x82, Ã­ = 0xA1
    expect(bufContainsText(buf, 'PiÃ±a')).toBe(true)
    expect(bufContainsText(buf, 'Ã‘oquis')).toBe(true)
    expect(bufContainsText(buf, 'Ã‰xito')).toBe(true)
  })

  it('incluye al menos 20 lÃ­neas (LF = 0x0A) para un ticket normal', () => {
    const buf = buildReceipt(BASE_SALE, BASE_ITEMS, BASE_PAYMENTS, BASE_BUSINESS)
    expect(countLines(buf)).toBeGreaterThanOrEqual(20)
  })

  it('no incluye secciÃ³n de crÃ©dito si is_credit=0', () => {
    const buf = buildReceipt(BASE_SALE, BASE_ITEMS, BASE_PAYMENTS, BASE_BUSINESS)
    expect(bufContainsText(buf, 'CREDITO PENDIENTE')).toBe(false)
  })

  it('no incluye datos de cliente si customer_name es null', () => {
    const buf = buildReceipt(BASE_SALE, BASE_ITEMS, BASE_PAYMENTS, BASE_BUSINESS)
    expect(bufContainsText(buf, 'Cliente:')).toBe(false)
  })

  it('usa unit_type para formatear cantidades (gramo, litro)', () => {
    const variedItems = [
      { product_name: 'Leche', quantity: 2, unit_type: 'L', price_usd: 1.5, total_usd: 3.0 },
      { product_name: 'Queso', quantity: 0.5, unit_type: 'kg', price_usd: 10.0, total_usd: 5.0 }
    ]
    const buf = buildReceipt(BASE_SALE, variedItems, BASE_PAYMENTS, BASE_BUSINESS)
    expect(bufContainsText(buf, '2.000 L')).toBe(true)
    expect(bufContainsText(buf, '0.500 kg')).toBe(true)
  })

  it('trunca nombres de productos largos (>28 chars)', () => {
    const longItem = [
      { product_name: 'JabÃ³n LÃ­quido para Trastes LimÃ³n 500ml Ultra', quantity: 1, unit_type: 'unit', price_usd: 3.5, total_usd: 3.5 }
    ]
    const buf = buildReceipt(BASE_SALE, longItem, BASE_PAYMENTS, BASE_BUSINESS)
    const decoded = iconv.decode(Buffer.from(buf), 'CP850')
    // El nombre se trunca a 25 chars + '...' = 28 chars total
    expect(decoded.includes('JabÃ³n LÃ­quido para Traste...')).toBe(true)
    // El nombre completo NO debe aparecer
    expect(decoded.includes('JabÃ³n LÃ­quido para Trastes LimÃ³n 500ml Ultra')).toBe(false)
  })

  // â”€â”€â”€ Tests de configuraciÃ³n variable â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  describe('paperWidth=32 (58mm)', () => {
    it('produce lÃ­neas de 32 caracteres en sep()', () => {
      const buf = buildReceiptWith(BASE_SALE, BASE_ITEMS, BASE_PAYMENTS, BASE_BUSINESS, { paperWidth: 32 })
      const decoded = iconv.decode(Buffer.from(buf), 'CP850')
      // Buscar la lÃ­nea de separaciÃ³n (---...)
      const lines = decoded.split('\n')
      const sepLines = lines.filter((l) => l.startsWith('---'))
      expect(sepLines.length).toBeGreaterThan(0)
      // Cada lÃ­nea de separaciÃ³n debe tener exactamente 32 guiones
      for (const sl of sepLines) {
        // puede tener espacios por centrado, buscar la parte de guiones
        const dashRun = sl.match(/-+/)?.[0] || ''
        expect(dashRun.length).toBe(32)
      }
    })

    it('itemLine usa maxName=18 para paperWidth=32', () => {
      const longItem = [
        { product_name: 'JabÃ³n LÃ­quido para Trastes 500ml', quantity: 1, unit_type: 'unit', price_usd: 3.5, total_usd: 3.5 }
      ]
      const buf = buildReceiptWith(BASE_SALE, longItem, BASE_PAYMENTS, BASE_BUSINESS, { paperWidth: 32 })
      const decoded = iconv.decode(Buffer.from(buf), 'CP850')
      // maxName = 32-14 = 18. name.slice(0, 15) + '...' â†’ 'JabÃ³n LÃ­quido p...'
      expect(decoded.includes('JabÃ³n LÃ­quido p...')).toBe(true)
    })
  })

  describe('cutType', () => {
    it('standard termina en FEED_3 + CUT (0x1D 0x56 0x00)', () => {
      const buf = buildReceiptWith(BASE_SALE, BASE_ITEMS, BASE_PAYMENTS, BASE_BUSINESS, { cutType: 'standard' })
      const len = buf.length
      expect(buf[len - 3]).toBe(0x1D)
      expect(buf[len - 2]).toBe(0x56)
      expect(buf[len - 1]).toBe(0x00)
    })

    it('partial termina en FEED_3 + CUT parcial (0x1D 0x56 0x01)', () => {
      const buf = buildReceiptWith(BASE_SALE, BASE_ITEMS, BASE_PAYMENTS, BASE_BUSINESS, { cutType: 'partial' })
      const len = buf.length
      expect(buf[len - 3]).toBe(0x1D)
      expect(buf[len - 2]).toBe(0x56)
      expect(buf[len - 1]).toBe(0x01)
    })

    it('none termina solo en FEED_3 sin CUT', () => {
      const buf = buildReceiptWith(BASE_SALE, BASE_ITEMS, BASE_PAYMENTS, BASE_BUSINESS, { cutType: 'none' })
      const len = buf.length
      // Ãšltimos bytes son FEED_3 (0x1B 0x64 0x03), no CUT
      expect(buf[len - 3]).toBe(0x1B)
      expect(buf[len - 2]).toBe(0x64)
      expect(buf[len - 1]).toBe(0x03)
    })
  })

  describe('encoding', () => {
    it('latin1 codifica Ã± como 0xF1', () => {
      const spanishItem = [{
        product_name: 'PiÃ±a', quantity: 1, unit_type: 'unit',
        price_usd: 2, total_usd: 2
      }]
      const buf = buildReceiptWith(BASE_SALE, spanishItem, BASE_PAYMENTS, BASE_BUSINESS, { encoding: 'latin1' })
      // Buscar el byte 0xF1 (Ã± en Latin-1)
      const idx = buf.indexOf(0xF1)
      expect(idx).toBeGreaterThanOrEqual(0)
    })

    it('CP850 codifica Ã± como 0xA4', () => {
      const spanishItem = [{
        product_name: 'PiÃ±a', quantity: 1, unit_type: 'unit',
        price_usd: 2, total_usd: 2
      }]
      const buf = buildReceiptWith(BASE_SALE, spanishItem, BASE_PAYMENTS, BASE_BUSINESS, { encoding: 'CP850' })
      // Buscar el byte 0xA4 (Ã± en CP850)
      const idx = buf.indexOf(0xA4)
      expect(idx).toBeGreaterThanOrEqual(0)
    })
  })

  describe('createHelpers', () => {
    it('retorna helpers que usan el lineW configurado', () => {
      const H = createHelpers({ paperWidth: 32 })
      const sepBuf = H.sep()
      const decoded = iconv.decode(Buffer.from(sepBuf), 'CP850')
      const dashRun = decoded.match(/-+/)?.[0] || ''
      expect(dashRun.length).toBe(32)
    })

    it('retorna helpers que usan el encoding configurado', () => {
      const H = createHelpers({ encoding: 'latin1' })
      const lnBuf = H.ln('Ã‘')
      // latin1: Ã‘ = 0xD1
      expect(lnBuf.includes(0xD1)).toBe(true)
    })
  })
})
