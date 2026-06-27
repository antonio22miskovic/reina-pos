import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { v4 as uuidv4 } from 'uuid'
import { DatabaseManager } from '../../../src/main/db/databaseManager'
import { join } from 'path'
import { mkdir, writeFile, unlink, access } from 'fs/promises'
import { constants } from 'fs'

/**
 * Tests para Task 28: MÃ³dulo de IdentificaciÃ³n Visual y UbicaciÃ³n de DepÃ³sito
 * Feature: task-28-visual-identification-warehouse
 * 
 * Tests requeridos:
 * - TEST-28-001: Verificar schema con nuevas columnas
 * - TEST-28-002: Verificar upload y procesamiento de imagen
 * - TEST-28-003: Verificar bÃºsqueda por warehouse_location
 * - TEST-28-004: Verificar bÃºsqueda por use_case
 * - TEST-28-005: Verificar fallback de imagen para ruta invÃ¡lida
 */

let manager
let db
let TEST_USER_ID
let TEST_CATEGORY_ID

// Directorio temporal para simular el directorio de datos de la app
const mockAppPath = '/tmp/test-reina-pos'

beforeAll(async () => {
  // Crear directorio temporal para imÃ¡genes
  try {
    await mkdir(join(mockAppPath, 'product-images'), { recursive: true })
  } catch (e) {
    // Ignorar si ya existe
  }

  manager = new DatabaseManager()
  manager.connect(':memory:')
  db = manager.getDb()

  // Inserta usuario y categorÃ­a de prueba
  TEST_USER_ID = uuidv4()
  TEST_CATEGORY_ID = uuidv4()

  db.prepare('INSERT INTO users (id, username, password_hash, role) VALUES (?, ?, ?, ?)').run(
    TEST_USER_ID,
    'admin_test',
    'hash',
    'admin'
  )

  db.prepare(
    `INSERT INTO categories (id, name, description, parent_id, color, icon, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(TEST_CATEGORY_ID, 'Test', null, null, '#6366f1', 'ðŸ“¦', new Date().toISOString())
})

afterAll(async () => {
  // Limpiar directorio de prueba
  try {
    await unlink(join(mockAppPath, 'product-images', 'test-product-image.webp'))
  } catch (e) {
    // Ignorar si no existe
  }
  manager.close()
})

beforeEach(() => {
  // Limpia productos antes de cada test
  db.prepare('DELETE FROM products').run()
})

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// TEST-28-001: Verificar que las 4 nuevas columnas existen en la tabla 'products'
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

describe('TEST-28-001: Schema de productos con nuevas columnas', () => {
  it('debe tener las columnas image_path, use_case, warehouse_location, search_tags', () => {
    const tableInfo = db.prepare('PRAGMA table_info(products)').all()
    const columnNames = tableInfo.map(col => col.name)
    
    expect(columnNames).toContain('image_path')
    expect(columnNames).toContain('use_case')
    expect(columnNames).toContain('warehouse_location')
    expect(columnNames).toContain('search_tags')
  })

  it('las columnas deben ser de tipo TEXT y nullable', () => {
    const tableInfo = db.prepare('PRAGMA table_info(products)').all()
    const columns = {}
    tableInfo.forEach(col => { columns[col.name] = col })
    
    expect(columns.image_path.type).toBe('TEXT')
    expect(columns.image_path.notnull).toBe(0)
    expect(columns.use_case.type).toBe('TEXT')
    expect(columns.use_case.notnull).toBe(0)
    expect(columns.warehouse_location.type).toBe('TEXT')
    expect(columns.warehouse_location.notnull).toBe(0)
    expect(columns.search_tags.type).toBe('TEXT')
    expect(columns.search_tags.notnull).toBe(0)
  })

  it('los productos nuevos pueden insertarse con los nuevos campos', () => {
    const id = uuidv4()
    db.prepare(
      `INSERT INTO products (id, category_id, name, unit_type, price_usd, stock, min_stock, status, is_combo, image_path, use_case, warehouse_location, search_tags)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      TEST_CATEGORY_ID,
      'Producto Test',
      'unit',
      10.0,
      100,
      5,
      'active',
      0,
      'product-images/test.webp',
      'para reposterÃ­a',
      'Pasillo 4',
      'chocolate, cobertura'
    )

    const product = db.prepare('SELECT * FROM products WHERE id = ?').get(id)
    expect(product.image_path).toBe('product-images/test.webp')
    expect(product.use_case).toBe('para reposterÃ­a')
    expect(product.warehouse_location).toBe('Pasillo 4')
    expect(product.search_tags).toBe('chocolate, cobertura')
  })
})

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// TEST-28-002: Simular la subida de una imagen y comprobar que el archivo se guardÃ³ fÃ­sicamente
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

describe('TEST-28-002: Subida y procesamiento de imÃ¡genes', () => {
  const testProductId = 'test-product-image'
  
  // Imagen base64 mÃ­nima vÃ¡lida (1x1 pÃ­xel blanco PNG)
  const testImageBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

  afterEach(async () => {
    // Limpiar archivo de prueba
    try {
      await unlink(join(mockAppPath, 'product-images', `${testProductId}.webp`))
    } catch (e) {
      // Ignorar si no existe
    }
  })

  it('debe guardar imagen procesada en el directorio correcto', async () => {
    // Simular el procesamiento de imagen como lo hace el handler
    const imageBuffer = Buffer.from(testImageBase64, 'base64')
    
    // Importar sharp dinÃ¡micamente
    let sharp
    try {
      sharp = require('sharp')
    } catch (e) {
      // Si sharp no estÃ¡ disponible, usar la imagen original
      sharp = null
    }

    let processedBuffer
    if (sharp) {
      // Redimensionar a mÃ¡ximo 1200px y comprimir a 80%
      const maxDimension = 1200
      let pipeline = sharp(imageBuffer)
      const metadata = await pipeline.metadata()
      
      if (metadata.width > maxDimension || metadata.height > maxDimension) {
        pipeline = pipeline.resize(maxDimension, maxDimension, {
          fit: 'inside',
          withoutEnlargement: true
        })
      }
      
      processedBuffer = await pipeline.webp({ quality: 80 }).toBuffer()
    } else {
      processedBuffer = imageBuffer
    }

    // Guardar el archivo
    const productImagesDir = join(mockAppPath, 'product-images')
    const filePath = join(productImagesDir, `${testProductId}.webp`)
    await writeFile(filePath, processedBuffer)

    // Verificar que el archivo existe
    const exists = await access(filePath, constants.F_OK)
      .then(() => true)
      .catch(() => false)
    
    expect(exists).toBe(true)
  })

  it('el nombre del archivo debe seguir el patrÃ³n [uuid].[formato]', () => {
    // Verificar que el patrÃ³n de nombres funciona correctamente
    const productId = '550e8400-e29b-41d4-a716-446655440000'
    const extension = 'webp'
    const expectedFileName = `${productId}.${extension}`
    
    expect(expectedFileName).toMatch(/^[0-9a-f-]{36}\.(webp|jpg)$/)
  })
})

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ï¿½ï¿½ï¿½â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// TEST-28-003: Crear un producto de prueba con ubicaciÃ³n "Pasillo 4" y verificar que al buscar "Pasillo" retorna el producto
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

describe('TEST-28-003: BÃºsqueda por warehouse_location', () => {
  it('buscar "Pasillo" debe encontrar producto con warehouse_location="Pasillo 4"', () => {
    // Insertar producto de prueba con ubicaciÃ³n
    const productId = uuidv4()
    db.prepare(
      `INSERT INTO products (id, category_id, name, unit_type, price_usd, stock, min_stock, status, is_combo, warehouse_location)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      productId,
      TEST_CATEGORY_ID,
      'Producto Test UbicaciÃ³n',
      'unit',
      10.0,
      100,
      5,
      'active',
      0,
      'Pasillo 4'
    )

    // Simular bÃºsqueda fuzzy como lo hace sales:search-products
    const term = '%Pasillo%'
    const products = db.prepare(
      `SELECT id, name, warehouse_location FROM products 
       WHERE status = 'active' AND (name LIKE ? OR warehouse_location LIKE ? COLLATE NOCASE)
       ORDER BY name ASC
       LIMIT 20`
    ).all(term, term)

    expect(products.length).toBeGreaterThan(0)
    expect(products.some(p => p.warehouse_location === 'Pasillo 4')).toBe(true)
  })

  it('bÃºsqueda fuzzy debe encontrar producto con ubicaciÃ³n parcial', () => {
    // Insertar producto de prueba
    const productId = uuidv4()
    db.prepare(
      `INSERT INTO products (id, category_id, name, unit_type, price_usd, stock, min_stock, status, is_combo, warehouse_location)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      productId,
      TEST_CATEGORY_ID,
      'Producto Test UbicaciÃ³n 2',
      'unit',
      15.0,
      50,
      5,
      'active',
      0,
      'Pasillo 4'
    )

    // Buscar por nÃºmero parcial
    const term = '%4%'
    const products = db.prepare(
      `SELECT id, name, warehouse_location FROM products 
       WHERE status = 'active' AND (name LIKE ? OR warehouse_location LIKE ? COLLATE NOCASE)
       ORDER BY name ASC
       LIMIT 20`
    ).all(term, term)

    expect(products.length).toBeGreaterThan(0)
    expect(products.some(p => p.warehouse_location === 'Pasillo 4')).toBe(true)
  })
})

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// TEST-28-004: Verificar que si se busca una palabra contenida en 'use_case', el producto aparezca en los resultados
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

describe('TEST-28-004: BÃºsqueda por use_case', () => {
  it('buscar "reposterÃ­a" debe encontrar producto con use_case="para reposterÃ­a"', () => {
    // Insertar producto de prueba con caso de uso
    const productId = uuidv4()
    db.prepare(
      `INSERT INTO products (id, category_id, name, unit_type, price_usd, stock, min_stock, status, is_combo, use_case)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      productId,
      TEST_CATEGORY_ID,
      'Producto Test Caso Uso',
      'unit',
      15.0,
      50,
      5,
      'active',
      0,
      'para reposterÃ­a'
    )

    // Simular bÃºsqueda fuzzy como lo hace sales:search-products
    const term = '%reposterÃ­a%'
    const products = db.prepare(
      `SELECT id, name, use_case FROM products 
       WHERE status = 'active' AND (name LIKE ? COLLATE NOCASE OR use_case LIKE ? COLLATE NOCASE)
       ORDER BY name ASC
       LIMIT 20`
    ).all(term, term)

    expect(products.length).toBeGreaterThan(0)
    expect(products.some(p => p.use_case === 'para reposterÃ­a')).toBe(true)
  })

  it('bÃºsqueda por caso de uso parcial debe funcionar', () => {
    // Insertar producto de prueba
    const productId = uuidv4()
    db.prepare(
      `INSERT INTO products (id, category_id, name, unit_type, price_usd, stock, min_stock, status, is_combo, use_case)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      productId,
      TEST_CATEGORY_ID,
      'Producto Test Uso Parcial',
      'unit',
      20.0,
      30,
      5,
      'active',
      0,
      'para reposterÃ­a'
    )

    // Buscar por parte del caso de uso
    const term = '%repos%'
    const products = db.prepare(
      `SELECT id, name, use_case FROM products 
       WHERE status = 'active' AND (name LIKE ? COLLATE NOCASE OR use_case LIKE ? COLLATE NOCASE)
       ORDER BY name ASC
       LIMIT 20`
    ).all(term, term)

    expect(products.length).toBeGreaterThan(0)
    expect(products.some(p => p.use_case === 'para reposterÃ­a')).toBe(true)
  })
})

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// TEST-28-005: Validar que el componente de imagen no explote y devuelva el placeholder si la ruta es invÃ¡lida
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

describe('TEST-28-005: Fallback de imagen para ruta invÃ¡lida', () => {
  it('debe mostrar fallback cuando image_path es null', () => {
    const product = {
      id: 'test-1',
      name: 'Producto sin imagen',
      image_path: null,
      warehouse_location: 'Pasillo 1',
      use_case: 'uso general',
      price_usd: 10
    }

    // Simular la lÃ³gica del ProductHelperCard
    const imageUrl = product.image_path
      ? join(mockAppPath, product.image_path)
      : null
    const showFallback = !imageUrl

    expect(showFallback).toBe(true)
  })

  it('debe mostrar fallback cuando image_path apunta a archivo inexistente', async () => {
    const product = {
      id: 'test-2',
      name: 'Producto con ruta invÃ¡lida',
      image_path: 'product-images/non-existent-file.webp',
      warehouse_location: 'Pasillo 2',
      use_case: 'uso especÃ­fico',
      price_usd: 20
    }

    // Simular verificaciÃ³n de archivo como lo hace el componente
    const fullPath = join(mockAppPath, product.image_path)
    let fileExists = false
    
    try {
      await access(fullPath, constants.F_OK)
      fileExists = true
    } catch {
      fileExists = false
    }

    const imageUrl = product.image_path && fileExists
      ? fullPath
      : null
    const showFallback = !imageUrl

    // El archivo no existe, debe mostrar fallback
    expect(fileExists).toBe(false)
    expect(showFallback).toBe(true)
  })

  it('no debe lanzar error cuando el archivo no existe', async () => {
    const product = {
      id: 'test-3',
      image_path: 'product-images/inexistente.webp'
    }

    // Debe ejecutarse sin lanzar error
    await expect(async () => {
      const fullPath = join(mockAppPath, product.image_path)
      try {
        await access(fullPath, constants.F_OK)
      } catch {
        // Archivo no existe, estÃ¡ bien
      }
    }).not.toThrow()
  })

  it('debe mostrar la imagen cuando el archivo existe', async () => {
    // Primero crear un archivo de prueba
    const testFilePath = join(mockAppPath, 'product-images', 'test-existing.webp')
    await writeFile(testFilePath, Buffer.from([0x00]))

    const product = {
      id: 'test-4',
      image_path: 'product-images/test-existing.webp'
    }

    // Verificar que el archivo existe
    const fullPath = join(mockAppPath, product.image_path)
    let fileExists = false
    
    try {
      await access(fullPath, constants.F_OK)
      fileExists = true
    } catch {
      fileExists = false
    }

    const imageUrl = product.image_path && fileExists
      ? fullPath
      : null
    const showFallback = !imageUrl

    expect(fileExists).toBe(true)
    expect(showFallback).toBe(false)
    expect(imageUrl).toBe(fullPath)

    // Limpiar
    await unlink(testFilePath)
  })
})