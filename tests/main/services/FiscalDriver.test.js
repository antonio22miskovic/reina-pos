/**
 * FiscalDriver.test.js
 * 
 * Task 25: Tests del Fiscal Spooler Driver para impresoras The Factory HKA.
 * Tests funcionales REALES que verifican:
 * - Formato de máscara de precio (10 dígitos)
 * - Formato de máscara de cantidad (8 dígitos)
 * - Estructura de comandos con tasas IVA
 * - Flujo de IGTF para pagos en efectivo USD
 * - Integridad de escritura en carpeta del spooler
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import fs from 'fs'
import path from 'path'
import os from 'os'

// Importa las funciones del servicio fiscal
import {
  formatPrice,
  formatQuantity,
  getTaxCode,
  calculateIGTF,
  generateFiscalCommand,
  writeFiscalFile,
  processFiscalPrint,
  TAX_CODE_MAP,
  DEFAULT_SPOOLER_PATH
} from '../../../src/main/services/FiscalPrinterService.js'

describe('FiscalPrinterService - Formatos de Máscara', () => {
  describe('formatPrice', () => {
    // Test de Máscara de Precio: valida que un producto de 5.25 Bs genere exactamente "0000000525"
    it('should format price 5.25 as 10 digits without dots', () => {
      const result = formatPrice(5.25)
      expect(result).toBe('0000000525')
    })

    it('should format price 15.50 correctly', () => {
      const result = formatPrice(15.50)
      expect(result).toBe('0000001550')
    })

    it('should format price 100.00 correctly', () => {
      const result = formatPrice(100)
      expect(result).toBe('0000010000')
    })

    it('should format price 0.01 correctly', () => {
      const result = formatPrice(0.01)
      expect(result).toBe('0000000001')
    })

    it('should handle zero price', () => {
      const result = formatPrice(0)
      expect(result).toBe('0000000000')
    })

    it('should handle negative price as zero', () => {
      const result = formatPrice(-10)
      expect(result).toBe('0000000000')
    })

    it('should handle NaN as zero', () => {
      const result = formatPrice(NaN)
      expect(result).toBe('0000000000')
    })

    it('should round prices correctly', () => {
      expect(formatPrice(5.255)).toBe('0000000526') // Redondea 5.255 -> 5.26
      expect(formatPrice(5.254)).toBe('0000000525') // Redondea 5.254 -> 5.25
    })

    it('should always return exactly 10 digits', () => {
      expect(formatPrice(999999.99).length).toBe(10)
      expect(formatPrice(0.01).length).toBe(10)
      expect(formatPrice(1000).length).toBe(10)
    })
  })

  describe('formatQuantity', () => {
    // Test de Máscara de Cantidad: valida que 2.5 kg genere exactamente "00002500"
    it('should format quantity 2.5 as 8 digits', () => {
      const result = formatQuantity(2.5)
      expect(result).toBe('00002500')
    })

    it('should format quantity 1 as 00001000', () => {
      const result = formatQuantity(1)
      expect(result).toBe('00001000')
    })

    it('should format quantity 0.001 correctly', () => {
      const result = formatQuantity(0.001)
      expect(result).toBe('00000001')
    })

    it('should format quantity 999.999 correctly (max)', () => {
      const result = formatQuantity(999.999)
      expect(result).toBe('00999999')
    })

    it('should handle zero quantity', () => {
      const result = formatQuantity(0)
      expect(result).toBe('00000000')
    })

    it('should handle negative quantity as zero', () => {
      const result = formatQuantity(-5)
      expect(result).toBe('00000000')
    })

    it('should round quantities correctly', () => {
      expect(formatQuantity(1.2345)).toBe('00001235') // 1.2345 -> 1.235
      expect(formatQuantity(1.2344)).toBe('00001234') // 1.2344 -> 1.234
    })

    it('should always return exactly 8 digits', () => {
      expect(formatQuantity(1).length).toBe(8)
      expect(formatQuantity(999.999).length).toBe(8)
      expect(formatQuantity(0.001).length).toBe(8)
    })
  })
})

describe('FiscalPrinterService - Mapeo de Tasas IVA', () => {
  describe('getTaxCode', () => {
    it('should map G (16%) to i01', () => {
      expect(getTaxCode('G')).toBe('i01')
    })

    it('should map R (8%) to i02', () => {
      expect(getTaxCode('R')).toBe('i02')
    })

    it('should map E (0%) to i00', () => {
      expect(getTaxCode('E')).toBe('i00')
    })

    it('should map A (31%) to i03', () => {
      expect(getTaxCode('A')).toBe('i03')
    })

    it('should default to Exento (i00) for unknown tax type', () => {
      expect(getTaxCode('X')).toBe('i00')
      expect(getTaxCode(null)).toBe('i00')
      expect(getTaxCode(undefined)).toBe('i00')
    })

    it('should have correct TAX_CODE_MAP constants', () => {
      expect(TAX_CODE_MAP.G).toBe('i01')
      expect(TAX_CODE_MAP.R).toBe('i02')
      expect(TAX_CODE_MAP.E).toBe('i00')
      expect(TAX_CODE_MAP.A).toBe('i03')
    })
  })
})

describe('FiscalPrinterService - Cálculo de IGTF', () => {
  describe('calculateIGTF', () => {
    it('should calculate 3% IGTF correctly', () => {
      expect(calculateIGTF(100)).toBe(3)
      expect(calculateIGTF(50)).toBe(1.5)
      expect(calculateIGTF(33.33)).toBe(1)
    })

    it('should round IGTF to 2 decimal places', () => {
      expect(calculateIGTF(10.01)).toBe(0.30)  // 0.3003 -> 0.30
      expect(calculateIGTF(10.02)).toBe(0.30)  // 0.3006 -> 0.30
      expect(calculateIGTF(10.03)).toBe(0.30)  // 0.3009 -> 0.30
      expect(calculateIGTF(10.04)).toBe(0.30)  // 0.3012 -> 0.30
      expect(calculateIGTF(10.05)).toBe(0.30)  // 0.3015 -> 0.30
      expect(calculateIGTF(10.10)).toBe(0.30)  // 0.303 -> 0.30
      expect(calculateIGTF(10.11)).toBe(0.30)  // 0.3033 -> 0.30
    })

    it('should return 0 for invalid amounts', () => {
      expect(calculateIGTF(0)).toBe(0)
      expect(calculateIGTF(-10)).toBe(0)
      expect(calculateIGTF(NaN)).toBe(0)
    })
  })
})

describe('FiscalPrinterService - Estructura de Comando', () => {
  // Test de Estructura de Comando: verifica que una venta con IVA General
  // empieze por "i01" y termine con el precio y cantidad en sus posiciones exactas.
  it('should generate command starting with i01 for General IVA', () => {
    const saleData = {
      items: [{
        productName: 'Test Product',
        quantity: 1,
        priceUsd: 10,
        taxType: 'G'  // 16% General
      }],
      payments: [{ method: 'CASH_BS', amountUsd: 10, amountVes: 100 }],
      totals: {
        subtotalUsd: 10,
        taxUsd: 1.60,
        totalUsd: 11.60,
        exchangeRate: 1
      }
    }

    const command = generateFiscalCommand(saleData)
    const lines = command.split('\n')
    
    // El primer ítem debe contener el código de tasa
    const itemLine = lines.find(line => line.startsWith('i01'))
    expect(itemLine).toBeDefined()
    expect(itemLine).toContain('i01')
  })

  it('should format item line with correct structure', () => {
    const saleData = {
      items: [{
        productName: 'Coca Cola',
        quantity: 1,
        priceUsd: 1.50,
        taxType: 'G'
      }],
      payments: [],
      totals: { subtotalUsd: 1.50, taxUsd: 0.24, totalUsd: 1.74, exchangeRate: 1 }
    }

    const command = generateFiscalCommand(saleData)
    const lines = command.split('\n')
    
    // Buscar línea de ítem
    const itemLine = lines.find(line => line.startsWith('i01'))
    expect(itemLine).toBeDefined()
    
    // Formato: CódigoIVA|Cantidad|Price|Descripción
    // i01|00001000|0000000150|Coca Cola
    const parts = itemLine.split('|')
    expect(parts[0]).toBe('i01')        // Código IVA
    expect(parts[1]).toBe('00001000')   // Cantidad
    expect(parts[2]).toBe('0000000150') // Precio
    expect(parts[3]).toContain('Coca')  // Descripción
  })

  it('should include S** for subtotal', () => {
    const saleData = {
      items: [{ productName: 'Test', quantity: 1, priceUsd: 10, taxType: 'G' }],
      payments: [],
      totals: { subtotalUsd: 10, taxUsd: 1.60, totalUsd: 11.60, exchangeRate: 1 }
    }

    const command = generateFiscalCommand(saleData)
    expect(command).toContain('S**0000001000') // Subtotal 10.00 (el servicio guarda el precio sin oferta)
  })

  it('should include T** for tax', () => {
    const saleData = {
      items: [{ productName: 'Test', quantity: 1, priceUsd: 10, taxType: 'G' }],
      payments: [],
      totals: { subtotalUsd: 10, taxUsd: 1.60, totalUsd: 11.60, exchangeRate: 1 }
    }

    const command = generateFiscalCommand(saleData)
    expect(command).toContain('T**0000000160') // Tax 1.60
  })

  it('should end with 101 command', () => {
    const saleData = {
      items: [{ productName: 'Test', quantity: 1, priceUsd: 10, taxType: 'G' }],
      payments: [],
      totals: { subtotalUsd: 10, taxUsd: 1.60, totalUsd: 11.60, exchangeRate: 1 }
    }

    const command = generateFiscalCommand(saleData)
    const lines = command.split('\n')
    
    // La línea con 101 debe estar cerca del final
    const closingLine = lines.find(line => line.startsWith('101|'))
    expect(closingLine).toBeDefined()
    expect(closingLine).toContain('101|')
  })
})

describe('FiscalPrinterService - Flujo IGTF', () => {
  // Test de Flujo IGTF: simula una venta en dólares y verifica que
  // la cadena de texto resultante contenga el comando "D**0300"
  it('should include D**0300 command for CASH_USD payments', () => {
    const saleData = {
      items: [{
        productName: 'Test Product',
        quantity: 1,
        priceUsd: 10,
        taxType: 'G'
      }],
      payments: [
        { method: 'CASH_USD', amountUsd: 10, amountVes: 0 }
      ],
      totals: {
        subtotalUsd: 10,
        taxUsd: 1.60,
        igtfUsd: 0.30,
        totalUsd: 11.90,
        exchangeRate: 1
      }
    }

    const command = generateFiscalCommand(saleData)
    expect(command).toContain('D**0300')
  })

  it('should include I** command for IGTF amount', () => {
    const saleData = {
      items: [{ productName: 'Test', quantity: 1, priceUsd: 10, taxType: 'G' }],
      payments: [{ method: 'CASH_USD', amountUsd: 10, amountVes: 0 }],
      totals: {
        subtotalUsd: 10,
        taxUsd: 1.60,
        igtfUsd: 0.30,
        totalUsd: 11.90,
        exchangeRate: 1
      }
    }

    const command = generateFiscalCommand(saleData)
    expect(command).toContain('I**0000000030') // IGTF 0.30
  })

  it('should NOT include IGTF commands for non-CASH_USD payments', () => {
    const saleData = {
      items: [{ productName: 'Test', quantity: 1, priceUsd: 10, taxType: 'G' }],
      payments: [
        { method: 'CASH_BS', amountUsd: 0, amountVes: 100 },
        { method: 'ZELLE', amountUsd: 10, amountVes: 0 }
      ],
      totals: {
        subtotalUsd: 10,
        taxUsd: 1.60,
        igtfUsd: 0,
        totalUsd: 11.60,
        exchangeRate: 1
      }
    }

    const command = generateFiscalCommand(saleData)
    expect(command).not.toContain('D**0300')
    expect(command).not.toContain('I**')
  })

  it('should include IGTF even with mixed payment methods including CASH_USD', () => {
    const saleData = {
      items: [{ productName: 'Test', quantity: 1, priceUsd: 10, taxType: 'G' }],
      payments: [
        { method: 'CASH_USD', amountUsd: 5, amountVes: 0 },
        { method: 'CARD', amountUsd: 5, amountVes: 0 }
      ],
      totals: {
        subtotalUsd: 10,
        taxUsd: 1.60,
        igtfUsd: 0.15, // 3% of 5 USD
        totalUsd: 11.75,
        exchangeRate: 1
      }
    }

    const command = generateFiscalCommand(saleData)
    expect(command).toContain('D**0300')
  })
})

describe('FiscalPrinterService - Integridad de Archivo', () => {
  // Test de Integridad de Archivo: verifica que el servicio intente
  // escribir en la ruta C:/HKA/IntSpooler/pnd/ y maneje el error si la carpeta no existe.
  
  const testDir = path.join(os.tmpdir(), `nexa-fiscal-test-${Date.now()}`)

  afterEach(() => {
    // Limpia el directorio de prueba después de cada test
    try {
      if (fs.existsSync(testDir)) {
        fs.rmSync(testDir, { recursive: true, force: true })
      }
    } catch (e) {
      // Ignora errores de limpieza
    }
  })

  it('should create directory if it does not exist', async () => {
    const testFile = 'TEST_0001.txt'
    const fiscalCommand = 'H**TEST\n101|0000001000\nEND'
    
    const result = await writeFiscalFile(fiscalCommand, testDir)
    
    expect(result.success).toBe(true)
    expect(result.filePath).toBeDefined()
    expect(fs.existsSync(result.filePath)).toBe(true)
  })

  it('should write correct content to file', async () => {
    const fiscalCommand = 'H**NEXA POS TEST\n101|0000001000\nEND'
    
    const result = await writeFiscalFile(fiscalCommand, testDir)
    
    expect(result.success).toBe(true)
    const content = fs.readFileSync(result.filePath, 'utf8')
    expect(content).toBe(fiscalCommand)
  })

  it('should return file name with timestamp', async () => {
    const fiscalCommand = 'H**TEST\n101|0000001000\nEND'
    
    const result = await writeFiscalFile(fiscalCommand, testDir)
    
    expect(result.success).toBe(true)
    expect(result.fileName).toMatch(/^FISCAL_\d+\.txt$/)
  })

  it('should handle write errors gracefully', async () => {
    // Intenta escribir en una ruta que no existe y no se puede crear
    // Usando una ruta imposible en Windows
    const impossiblePath = 'C:/HKA/IntSpooler/pnd'
    
    // Mock fs.mkdirSync to throw error
    const originalMkdirSync = fs.mkdirSync
    fs.mkdirSync = vi.fn(() => {
      throw new Error('Access denied')
    })
    
    const fiscalCommand = 'H**TEST\n101|0000001000\nEND'
    const result = await writeFiscalFile(fiscalCommand, impossiblePath)
    
    expect(result.success).toBe(false)
    expect(result.error).toBeDefined()
    
    fs.mkdirSync = originalMkdirSync
  })

  it('should use default spooler path constant', () => {
    expect(DEFAULT_SPOOLER_PATH).toBe('C:/HKA/IntSpooler/pnd')
  })
})

describe('FiscalPrinterService - Integración Completa', () => {
  it('should generate complete fiscal command with all components', () => {
    const saleData = {
      items: [
        { productName: 'Coca Cola 350ml', quantity: 2, priceUsd: 1.50, taxType: 'G' },
        { productName: 'Pan', quantity: 1, priceUsd: 0.50, taxType: 'R' }
      ],
      payments: [
        { method: 'CASH_USD', amountUsd: 3.50, amountVes: 0 }
      ],
      totals: {
        subtotalUsd: 3.50,     // (1.50*2) + 0.50
        taxUsd: 0.52,          // (3.00*0.16) + (0.50*0.08) = 0.48 + 0.04
        igtfUsd: 0.11,         // 3.50 * 0.03 = 0.105 -> 0.11
        totalUsd: 4.13,        // 3.50 + 0.52 + 0.11
        exchangeRate: 1
      }
    }

    const command = generateFiscalCommand(saleData)
    const lines = command.split('\n')

    // Verifica estructura
    expect(lines[0]).toContain('H**NEXA POS')
    
    // Verifica ítems (2 líneas)
    expect(lines.some(l => l.startsWith('i01|'))).toBe(true)  // Coca Cola - G
    expect(lines.some(l => l.startsWith('i02|'))).toBe(true)  // Pan - R
    
    // Verifica subtotal
    expect(lines.some(l => l.startsWith('S**'))).toBe(true)
    
    // Verifica impuesto
    expect(lines.some(l => l.startsWith('T**'))).toBe(true)
    
    // Verifica IGTF
    expect(lines.includes('D**0300')).toBe(true)
    expect(lines.some(l => l.startsWith('I**'))).toBe(true)
    
    // Verifica cierre
    expect(lines.some(l => l.startsWith('101|'))).toBe(true)
    
    // Verifica pagos
    expect(lines.some(l => l.startsWith('P**'))).toBe(true)
    
    // Verifica END
    expect(lines[lines.length - 1]).toBe('END')
  })

  it('should handle empty payments array', () => {
    const saleData = {
      items: [{ productName: 'Test', quantity: 1, priceUsd: 10, taxType: 'E' }],
      payments: [],
      totals: { subtotalUsd: 10, taxUsd: 0, totalUsd: 10, exchangeRate: 1 }
    }

    const command = generateFiscalCommand(saleData)
    expect(command).toContain('i00') // Exento
    expect(command).not.toContain('D**0300') // Sin IGTF
  })

  it('should handle multiple items with different tax types', () => {
    const saleData = {
      items: [
        { productName: 'Producto G', quantity: 1, priceUsd: 10, taxType: 'G' },
        { productName: 'Producto R', quantity: 1, priceUsd: 10, taxType: 'R' },
        { productName: 'Producto E', quantity: 1, priceUsd: 10, taxType: 'E' },
        { productName: 'Producto A', quantity: 1, priceUsd: 10, taxType: 'A' }
      ],
      payments: [{ method: 'CASH_BS', amountUsd: 0, amountVes: 100 }],
      totals: {
        subtotalUsd: 40,
        taxUsd: 5.50, // 1.6 + 0.8 + 0 + 3.1
        totalUsd: 45.50,
        exchangeRate: 1
      }
    }

    const command = generateFiscalCommand(saleData)
    expect(command).toContain('i01') // G
    expect(command).toContain('i02') // R
    expect(command).toContain('i00') // E
    expect(command).toContain('i03') // A
  })
})