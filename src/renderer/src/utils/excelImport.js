import * as XLSX from 'xlsx'

/**
 * Columnas requeridas en el archivo Excel/CSV para que una fila sea válida.
 * barcode es opcional pero name y price_usd son obligatorios.
 */
export const REQUIRED_COLUMNS = ['name', 'price_usd']

/**
 * Columnas del template CSV que se descarga como plantilla.
 */
export const TEMPLATE_COLUMNS = ['barcode', 'name', 'price_usd', 'category', 'stock', 'min_stock', 'unit_type']

/**
 * Parsea un archivo Excel o CSV y retorna las filas con validación.
 * Cada fila incluye un campo `_valid` (boolean) y `_errors` (array de strings).
 *
 * @param {File} file - Objeto File del input HTML
 * @returns {Promise<Array<ParsedRow>>}
 */
export async function parseExcelFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()

    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target.result)
        const workbook = XLSX.read(data, { type: 'array' })

        // Usa la primera hoja del libro
        const sheetName = workbook.SheetNames[0]
        const sheet = workbook.Sheets[sheetName]

        // Convierte a array de objetos usando la primera fila como headers
        const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' })

        // Normaliza los headers a minúsculas y sin espacios
        const normalized = rows.map((row) => {
          const clean = {}
          for (const key of Object.keys(row)) {
            clean[key.toLowerCase().trim().replace(/\s+/g, '_')] = row[key]
          }
          return clean
        })

        // Valida cada fila y agrega metadatos de error
        const validated = normalized.map((row, index) => validateRow(row, index))

        resolve(validated)
      } catch (err) {
        reject(new Error(`Error al leer el archivo: ${err.message}`))
      }
    }

    reader.onerror = () => reject(new Error('No se pudo leer el archivo.'))
    reader.readAsArrayBuffer(file)
  })
}

/**
 * Valida una fila individual del Excel.
 * @param {object} row - Fila normalizada
 * @param {number} index - Índice de la fila (para referencia en errores)
 * @returns {object} Fila con campos _valid y _errors
 */
export function validateRow(row, index) {
  const errors = []

  // Nombre es obligatorio
  if (!row.name || String(row.name).trim().length === 0) {
    errors.push('El nombre es requerido.')
  }

  // price_usd debe ser un número >= 0
  const price = parseFloat(row.price_usd)
  if (isNaN(price) || price < 0) {
    errors.push('El precio debe ser un número mayor o igual a cero.')
  }

  // stock y min_stock deben ser números >= 0 si se proveen
  if (row.stock !== '' && row.stock !== undefined) {
    const stock = parseFloat(row.stock)
    if (isNaN(stock) || stock < 0) errors.push('El stock debe ser un número >= 0.')
  }

  return {
    _index: index + 2, // +2 porque la fila 1 es el header en Excel
    _valid: errors.length === 0,
    _errors: errors,
    barcode: row.barcode ? String(row.barcode).trim() : null,
    name: row.name ? String(row.name).trim() : '',
    price_usd: parseFloat(row.price_usd) || 0,
    category: row.category ? String(row.category).trim() : 'Importados',
    stock: parseFloat(row.stock) || 0,
    min_stock: parseFloat(row.min_stock) || 5,
    unit_type: ['unit', 'kg', 'lt'].includes(row.unit_type) ? row.unit_type : 'unit'
  }
}

/**
 * Genera y descarga un archivo CSV vacío con las columnas de la plantilla.
 * El usuario lo llena y lo importa de vuelta.
 */
export function downloadTemplate() {
  const header = TEMPLATE_COLUMNS.join(',')
  const example = 'BARCODE001,Harina PAN 1kg,1.50,Viveres,100,10,unit'
  const csv = `${header}\n${example}\n`

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'plantilla_productos_reina.csv'
  link.click()
  URL.revokeObjectURL(url)
}
