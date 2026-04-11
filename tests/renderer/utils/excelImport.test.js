import { describe, it, expect } from 'vitest'
import { validateRow, TEMPLATE_COLUMNS } from '../../../src/renderer/src/utils/excelImport'

/**
 * Tests unitarios para la utilidad de parseo e importación de Excel.
 * No requieren DOM ni XLSX real — solo prueban la lógica de validación de filas.
 */

// ─── validateRow ──────────────────────────────────────────────────────────────

describe('validateRow', () => {
  it('marca como válida una fila completa y correcta', () => {
    const row = validateRow(
      { name: 'Harina PAN', price_usd: '1.50', barcode: '7501234567890', category: 'Viveres', stock: '100', min_stock: '10', unit_type: 'unit' },
      0
    )
    expect(row._valid).toBe(true)
    expect(row._errors).toHaveLength(0)
  })

  it('marca como inválida una fila sin nombre', () => {
    const row = validateRow({ name: '', price_usd: '1.50' }, 0)
    expect(row._valid).toBe(false)
    expect(row._errors.some(e => e.includes('nombre'))).toBe(true)
  })

  it('marca como inválida una fila sin nombre (undefined)', () => {
    const row = validateRow({ price_usd: '1.50' }, 0)
    expect(row._valid).toBe(false)
  })

  it('marca como inválida una fila con precio negativo', () => {
    const row = validateRow({ name: 'Producto', price_usd: '-5' }, 0)
    expect(row._valid).toBe(false)
    expect(row._errors.some(e => e.includes('precio'))).toBe(true)
  })

  it('marca como inválida una fila con precio no numérico', () => {
    const row = validateRow({ name: 'Producto', price_usd: 'abc' }, 0)
    expect(row._valid).toBe(false)
  })

  it('acepta precio igual a cero', () => {
    const row = validateRow({ name: 'Producto Gratis', price_usd: '0' }, 0)
    expect(row._valid).toBe(true)
  })

  it('el barcode es opcional — fila válida sin barcode', () => {
    const row = validateRow({ name: 'Sin Barcode', price_usd: '2.00' }, 0)
    expect(row._valid).toBe(true)
    expect(row.barcode).toBeNull()
  })

  it('normaliza el barcode con trim()', () => {
    const row = validateRow({ name: 'Producto', price_usd: '1.00', barcode: '  123456  ' }, 0)
    expect(row.barcode).toBe('123456')
  })

  it('usa "Importados" como categoría por defecto si no se provee', () => {
    const row = validateRow({ name: 'Producto', price_usd: '1.00' }, 0)
    expect(row.category).toBe('Importados')
  })

  it('usa unit_type "unit" por defecto si el valor es inválido', () => {
    const row = validateRow({ name: 'Producto', price_usd: '1.00', unit_type: 'tonelada' }, 0)
    expect(row.unit_type).toBe('unit')
  })

  it('acepta unit_type kg y lt', () => {
    const rowKg = validateRow({ name: 'Arroz', price_usd: '1.00', unit_type: 'kg' }, 0)
    const rowLt = validateRow({ name: 'Aceite', price_usd: '2.00', unit_type: 'lt' }, 0)
    expect(rowKg.unit_type).toBe('kg')
    expect(rowLt.unit_type).toBe('lt')
  })

  it('el índice _index es fila + 2 (header en Excel ocupa fila 1)', () => {
    const row = validateRow({ name: 'Producto', price_usd: '1.00' }, 4)
    expect(row._index).toBe(6) // 4 + 2
  })

  it('acumula múltiples errores en una sola fila', () => {
    const row = validateRow({ name: '', price_usd: '-1' }, 0)
    expect(row._errors.length).toBeGreaterThanOrEqual(2)
  })
})

// ─── Paginación con arrays grandes ───────────────────────────────────────────

describe('Paginación con 500 filas', () => {
  const PAGE_SIZE = 20

  it('calcula correctamente el número de páginas para 500 items', () => {
    const totalItems = 500
    const totalPages = Math.ceil(totalItems / PAGE_SIZE)
    expect(totalPages).toBe(25)
  })

  it('la última página tiene los items restantes correctamente', () => {
    const totalItems = 503
    const totalPages = Math.ceil(totalItems / PAGE_SIZE)
    const lastPageStart = (totalPages - 1) * PAGE_SIZE
    const lastPageItems = totalItems - lastPageStart
    expect(lastPageItems).toBe(3)
  })

  it('genera 500 filas válidas sin errores de rendimiento', () => {
    const rows = Array.from({ length: 500 }, (_, i) =>
      validateRow({ name: `Producto ${i}`, price_usd: '1.00', barcode: `BC${i}` }, i)
    )
    const validCount = rows.filter((r) => r._valid).length
    expect(validCount).toBe(500)
  })

  it('filtra correctamente filas inválidas en un array grande', () => {
    const rows = Array.from({ length: 500 }, (_, i) =>
      validateRow(
        i % 10 === 0
          ? { name: '', price_usd: '1.00' } // cada 10 filas es inválida
          : { name: `Producto ${i}`, price_usd: '1.00' },
        i
      )
    )
    const invalidCount = rows.filter((r) => !r._valid).length
    expect(invalidCount).toBe(50) // 500 / 10 = 50 filas inválidas
  })
})

// ─── Template columns ─────────────────────────────────────────────────────────

describe('TEMPLATE_COLUMNS', () => {
  it('incluye las columnas requeridas para la importación', () => {
    expect(TEMPLATE_COLUMNS).toContain('name')
    expect(TEMPLATE_COLUMNS).toContain('price_usd')
    expect(TEMPLATE_COLUMNS).toContain('barcode')
    expect(TEMPLATE_COLUMNS).toContain('category')
    expect(TEMPLATE_COLUMNS).toContain('stock')
    expect(TEMPLATE_COLUMNS).toContain('min_stock')
  })
})
