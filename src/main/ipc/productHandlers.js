import { ipcMain, app } from 'electron'
import { v4 as uuidv4 } from 'uuid'
import sharp from 'sharp'
import { join, resolve, normalize } from 'path'
import { mkdir, writeFile, access, rename, readFile } from 'fs/promises'
import { constants } from 'fs'
import { existsSync } from 'fs'
import { databaseManager } from '../db/databaseManager'
import { enrichWithOffer, enrichProductsWithOffers, calculateDiscount, getOfferLabel } from '../services/ProductService'

const VALID_UNIT_TYPES = ['unit', 'kg', 'lt']
const VALID_STATUSES = ['active', 'inactive']

export function registerProductHandlers() {
  // Crea o actualiza un producto (upsert por id)
  ipcMain.handle('inventory:save-product', async (_event, payload) => {
    const validationError = validateProductPayload(payload)
    if (validationError) return { success: false, error: validationError }
    if (payload.is_combo) {
      const bundleError = validateBundleComponents(payload.components)
      if (bundleError) return { success: false, error: bundleError }
    }
    try {
      const db = databaseManager.getDb()
      const category = db.prepare('SELECT id FROM categories WHERE id = ?').get(payload.category_id)
      if (!category) return { success: false, error: 'La categoria seleccionada no existe.' }
      const isUpdate = Boolean(payload.id)
      const isCombo = payload.is_combo ? 1 : 0
      if (isUpdate) {
        const existing = db.prepare('SELECT id FROM products WHERE id = ?').get(payload.id)
        if (!existing) return { success: false, error: 'El producto no existe.' }
        if (payload.barcode) {
          const dup = db
            .prepare('SELECT id FROM products WHERE barcode = ? AND id != ?')
            .get(payload.barcode.trim(), payload.id)
          if (dup) return { success: false, error: 'El codigo de barras ya esta en uso.' }
        }
        const updateProduct = db.transaction(() => {
          db.prepare(
            'UPDATE products SET category_id=@category_id, barcode=@barcode, name=@name, description=@description, unit_type=@unit_type, price_usd=@price_usd, stock=@stock, min_stock=@min_stock, status=@status, is_combo=@is_combo, is_weighable=@is_weighable, tax_type=@tax_type, image_path=@image_path, use_case=@use_case, warehouse_location=@warehouse_location, search_tags=@search_tags WHERE id=@id'
          ).run({
            id: payload.id,
            category_id: payload.category_id,
            barcode: payload.barcode?.trim() ?? null,
            name: payload.name.trim(),
            description: payload.description?.trim() ?? null,
            unit_type: payload.unit_type,
            price_usd: payload.price_usd,
            stock: isCombo ? 0 : (payload.stock ?? 0),
            min_stock: payload.min_stock ?? 5,
            status: payload.status ?? 'active',
            is_combo: isCombo,
            // is_weighable: 1 si el producto se pesa en balanza, 0 si no
            is_weighable: payload.is_weighable ? 1 : 0,
            // Task 24: Tipo de IVA
            tax_type: payload.tax_type || 'G',
            // Task 28: Nuevos campos para identificación visual y almacén
            image_path: payload.image_path ?? null,
            use_case: payload.use_case?.trim() ?? null,
            warehouse_location: payload.warehouse_location?.trim() ?? null,
            search_tags: payload.search_tags?.trim() ?? null
          })
          if (isCombo) {
            db.prepare('DELETE FROM product_bundles WHERE combo_id = ?').run(payload.id)
            saveBundleComponents(db, payload.id, payload.components)
          }
        })
        updateProduct()
        return { success: true, data: { id: payload.id } }
      }
      if (payload.barcode) {
        const dup = db
          .prepare('SELECT id FROM products WHERE barcode = ?')
          .get(payload.barcode.trim())
        if (dup) return { success: false, error: 'El codigo de barras ya esta en uso.' }
      }
      const id = uuidv4()
      
      // Task 28: Manejar renombrado de imagen temporal
      let finalImagePath = payload.image_path ?? null
      if (finalImagePath && finalImagePath.startsWith('product-images/temp_')) {
        // La imagen se subió con un ID temporal, necesitamos renombrarla con el ID real
        const userDataPath = app.getPath('userData')
        const oldPath = join(userDataPath, finalImagePath)
        const extension = finalImagePath.split('.').pop() // webp o jpg
        const newFileName = `${id}.${extension}`
        const newRelativePath = `product-images/${newFileName}`
        const newPath = join(userDataPath, newRelativePath)
        
        // Renombrar el archivo si existe
        if (existsSync(oldPath)) {
          try {
            await rename(oldPath, newPath)
            finalImagePath = newRelativePath
            console.log(`[inventory:save-product] Imagen renombrada: ${oldPath} -> ${newPath}`)
          } catch (renameError) {
            console.error('[inventory:save-product] Error al renombrar imagen:', renameError)
            // Continuar con la ruta original si el rename falla
          }
        }
      }
      
      const insertProduct = db.transaction(() => {
        db.prepare(
          'INSERT INTO products (id, category_id, barcode, name, description, unit_type, price_usd, stock, min_stock, status, is_combo, is_weighable, tax_type, image_path, use_case, warehouse_location, search_tags) VALUES (@id, @category_id, @barcode, @name, @description, @unit_type, @price_usd, @stock, @min_stock, @status, @is_combo, @is_weighable, @tax_type, @image_path, @use_case, @warehouse_location, @search_tags)'
        ).run({
          id,
          category_id: payload.category_id,
          barcode: payload.barcode?.trim() ?? null,
          name: payload.name.trim(),
          description: payload.description?.trim() ?? null,
          unit_type: payload.unit_type,
          price_usd: payload.price_usd,
          stock: isCombo ? 0 : (payload.stock ?? 0),
          min_stock: payload.min_stock ?? 5,
          status: payload.status ?? 'active',
          is_combo: isCombo,
          // is_weighable: 1 si el producto se pesa en balanza, 0 si no
          is_weighable: payload.is_weighable ? 1 : 0,
          // Task 24: Tipo de IVA (G=General 16%, R=Reducida 8%, E=Exento 0%, A=Adicional 31%)
          tax_type: payload.tax_type || 'G',
          // Task 28: Nuevos campos para identificación visual y almacén
          image_path: finalImagePath,
          use_case: payload.use_case?.trim() ?? null,
          warehouse_location: payload.warehouse_location?.trim() ?? null,
          search_tags: payload.search_tags?.trim() ?? null
        })
        if (isCombo) saveBundleComponents(db, id, payload.components)
      })
      insertProduct()
      return { success: true, data: { id } }
    } catch (error) {
      console.error('[inventory:save-product] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // Retorna productos con paginacion server-side y filtros
  ipcMain.handle('inventory:get-products', (_event, payload) => {
    try {
      const db = databaseManager.getDb()
      const page = payload && payload.page && payload.page > 0 ? payload.page : 1
      const pageSize =
        payload && payload.pageSize && payload.pageSize > 0 && payload.pageSize <= 200
          ? payload.pageSize
          : null
      const filters = payload && payload.filters ? payload.filters : {}
      const conditions = []
      const params = []
      if (filters.name) {
        conditions.push('(p.name LIKE ? OR p.barcode LIKE ?)')
        params.push('%' + filters.name + '%', '%' + filters.name + '%')
      }
      if (filters.category_id) {
        conditions.push('p.category_id = ?')
        params.push(filters.category_id)
      }
      if (filters.unit_type) {
        conditions.push('p.unit_type = ?')
        params.push(filters.unit_type)
      }
      if (typeof filters.price_min === 'number' && isFinite(filters.price_min)) {
        conditions.push('p.price_usd >= ?')
        params.push(filters.price_min)
      }
      if (typeof filters.price_max === 'number' && isFinite(filters.price_max)) {
        conditions.push('p.price_usd <= ?')
        params.push(filters.price_max)
      }
      if (filters.low_stock) {
        conditions.push('(p.is_combo = 0 AND p.stock <= p.min_stock)')
      }
      if (filters.has_offer) {
        // Filter products with active offers (is_active=1 and current date within range)
        const now = new Date().toISOString()
        conditions.push(`
          EXISTS (
            SELECT 1 FROM product_offers po 
            WHERE po.product_id = p.id 
              AND po.is_active = 1 
              AND po.start_date <= ? 
              AND po.end_date >= ?
          )
        `)
        params.push(now, now)
      }
      if (filters.status) {
        conditions.push('p.status = ?')
        params.push(filters.status)
      }
      const whereClause = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : ''
      const baseQuery =
        'FROM products p LEFT JOIN categories c ON c.id = p.category_id ' + whereClause
      const totalCount = db.prepare('SELECT COUNT(*) as total ' + baseQuery).get(...params).total
      // Task 28: Agregar nuevos campos para identificación visual y almacén
      let dataQuery =
        'SELECT p.id, p.category_id, c.name AS category_name, p.barcode, p.name, p.description, p.unit_type, p.price_usd, p.stock, p.min_stock, p.status, p.is_combo, p.image_path, p.use_case, p.warehouse_location, p.search_tags, CASE WHEN p.is_combo=0 AND p.stock<=p.min_stock THEN 1 ELSE 0 END AS is_low_stock ' +
        baseQuery +
        ' ORDER BY p.name ASC'
      let rows
      if (pageSize) {
        const offset = (page - 1) * pageSize
        rows = db.prepare(dataQuery + ' LIMIT ? OFFSET ?').all(...params, pageSize, offset)
      } else {
        rows = db.prepare(dataQuery).all(...params)
      }
      // Task 23: Enrich products with active offers
      const enrichedRows = enrichProductsWithOffers(rows)
      return {
        success: true,
        data: enrichedRows,
        meta: {
          totalCount,
          page,
          pageSize: pageSize ?? totalCount,
          totalPages: pageSize ? Math.ceil(totalCount / pageSize) : 1
        }
      }
    } catch (error) {
      console.error('[inventory:get-products] Error:', error)
      return { success: false, error: error.message }
    }
  })

  ipcMain.handle('inventory:get-product-by-barcode', (_event, payload) => {
    if (!payload || typeof payload.barcode !== 'string' || !payload.barcode.trim())
      return { success: false, error: 'El barcode es requerido.' }
    try {
      const db = databaseManager.getDb()
      // Task 28: Agregar nuevos campos para identificación visual y almacén
      const product = db
        .prepare(
          'SELECT p.id, p.name, p.barcode, p.category_id, p.unit_type, p.price_usd, p.stock, p.min_stock, p.status, p.description, p.is_combo, p.image_path, p.use_case, p.warehouse_location, p.search_tags, c.name AS category_name FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE p.barcode = ?'
        )
        .get(payload.barcode.trim())
      if (!product) return { success: true, data: null }
      if (product.is_combo) {
        product.components = db
          .prepare(
            'SELECT pb.id, pb.product_id, pb.quantity, p.name AS product_name, p.barcode AS product_barcode, p.price_usd AS product_price_usd, p.stock AS product_stock FROM product_bundles pb JOIN products p ON p.id = pb.product_id WHERE pb.combo_id = ?'
          )
          .all(product.id)
      }
      // Task 23: Enrich product with active offer information
      const enrichedProduct = enrichWithOffer(product)
      return { success: true, data: enrichedProduct }
    } catch (error) {
      console.error('[inventory:get-product-by-barcode] Error:', error)
      return { success: false, error: error.message }
    }
  })

  ipcMain.handle('inventory:delete-product', (_event, payload) => {
    if (!payload || typeof payload.id !== 'string' || payload.id.trim().length === 0)
      return { success: false, error: 'El id del producto es requerido.' }
    try {
      const db = databaseManager.getDb()
      const product = db
        .prepare('SELECT id, name, stock, is_combo FROM products WHERE id = ?')
        .get(payload.id)
      if (!product) return { success: false, error: 'El producto no existe.' }
      if (!product.is_combo && product.stock > 0)
        return { success: false, error: 'No se puede eliminar: tiene stock.' }
      const bundleRef = db
        .prepare(
          'SELECT pb.combo_id, p.name AS combo_name FROM product_bundles pb JOIN products p ON p.id = pb.combo_id WHERE pb.product_id = ? LIMIT 1'
        )
        .get(payload.id)
      if (bundleRef) return { success: false, error: 'No se puede eliminar: es parte de un combo.' }
      db.prepare('DELETE FROM products WHERE id = ?').run(payload.id)
      return { success: true }
    } catch (error) {
      console.error('[inventory:delete-product] Error:', error)
      return { success: false, error: error.message }
    }
  })

  ipcMain.handle('inventory:get-bundle-components', (_event, payload) => {
    if (!payload || typeof payload.comboId !== 'string' || !payload.comboId.trim())
      return { success: false, error: 'El comboId es requerido.' }
    try {
      const db = databaseManager.getDb()
      const components = db
        .prepare(
          'SELECT pb.id, pb.product_id, pb.quantity, p.name AS product_name, p.barcode AS product_barcode, p.price_usd AS product_price_usd, p.stock AS product_stock, p.unit_type AS product_unit_type FROM product_bundles pb JOIN products p ON p.id = pb.product_id WHERE pb.combo_id = ? ORDER BY p.name ASC'
        )
        .all(payload.comboId)
      return { success: true, data: components }
    } catch (error) {
      console.error('[inventory:get-bundle-components] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // Actualizacion rapida de stock con movimiento de correccion automatico
  ipcMain.handle('inventory:quick-update-stock', (_event, payload) => {
    if (!payload || typeof payload.productId !== 'string' || !payload.productId.trim())
      return { success: false, error: 'El productId es requerido.' }
    if (typeof payload.newStock !== 'number' || !isFinite(payload.newStock) || payload.newStock < 0)
      return { success: false, error: 'El nuevo stock debe ser mayor o igual a cero.' }
    if (typeof payload.userId !== 'string' || !payload.userId.trim())
      return { success: false, error: 'El userId es requerido.' }
    try {
      const db = databaseManager.getDb()
      const product = db
        .prepare('SELECT id, name, stock, is_combo FROM products WHERE id = ?')
        .get(payload.productId)
      if (!product) return { success: false, error: 'El producto no existe.' }
      if (product.is_combo) return { success: false, error: 'Los combos no tienen stock propio.' }
      const delta = payload.newStock - product.stock
      if (delta === 0) return { success: true, data: { newStock: payload.newStock } }
      const now = new Date().toISOString()
      const movementId = uuidv4()
      const update = db.transaction(() => {
        db.prepare('UPDATE products SET stock = ? WHERE id = ?').run(
          payload.newStock,
          payload.productId
        )
        db.prepare(
          "INSERT INTO inventory_movements (id, product_id, user_id, type, quantity, notes, created_at) VALUES (?, ?, ?, 'correction', ?, ?, ?)"
        ).run(
          movementId,
          payload.productId,
          payload.userId,
          delta,
          payload.notes ?? 'Ajuste rapido desde tabla',
          now
        )
      })
      update()
      return {
        success: true,
        data: { movementId, previousStock: product.stock, newStock: payload.newStock, delta }
      }
    } catch (error) {
      console.error('[inventory:quick-update-stock] Error:', error)
      return { success: false, error: error.message }
    }
  })

  ipcMain.handle('inventory:import-excel', (_event, payload) => {
    if (!Array.isArray(payload) || payload.length === 0)
      return { success: false, error: 'El array de productos es requerido.' }
    try {
      const db = databaseManager.getDb()
      const now = new Date().toISOString()
      const results = { inserted: 0, skipped: 0, errors: [] }
      const importAll = db.transaction(() => {
        const categoryCache = {}
        for (const row of payload) {
          try {
            const categoryName = (row.category || 'Importados').trim()
            if (!categoryCache[categoryName]) {
              let cat = db
                .prepare('SELECT id FROM categories WHERE name = ? COLLATE NOCASE')
                .get(categoryName)
              if (!cat) {
                const catId = uuidv4()
                db.prepare(
                  'INSERT INTO categories (id, name, description, parent_id, color, icon, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
                ).run(catId, categoryName, null, null, '#64748b', '📦', now)
                cat = { id: catId }
              }
              categoryCache[categoryName] = cat.id
            }
            const categoryId = row.category_id || categoryCache[categoryName]
            if (row.barcode) {
              const existing = db
                .prepare('SELECT id FROM products WHERE barcode = ?')
                .get(row.barcode.trim())
              if (existing) {
                results.skipped++
                continue
              }
            }
            db.prepare(
              "INSERT INTO products (id, category_id, barcode, name, unit_type, price_usd, stock, min_stock, status, is_combo) VALUES (@id, @category_id, @barcode, @name, @unit_type, @price_usd, @stock, @min_stock, 'active', 0)"
            ).run({
              id: uuidv4(),
              category_id: categoryId,
              barcode: row.barcode?.trim() ?? null,
              name: row.name.trim(),
              unit_type: row.unit_type || 'unit',
              price_usd: parseFloat(row.price_usd) || 0,
              stock: parseFloat(row.stock) || 0,
              min_stock: parseFloat(row.min_stock) || 5
            })
            results.inserted++
          } catch (rowError) {
            results.errors.push({ row: row.name ?? '?', error: rowError.message })
          }
        }
      })
      importAll()
      return { success: true, data: results }
    } catch (error) {
      console.error('[inventory:import-excel] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // ────────────────────────────────────────────────────────────────────────
  // Task 28: Handler para upload de imagen de producto
  // ────────────────────────────────────────────────────────────────────────

  /**
   * Valida el formato de imagen.
   * @param {string} mimeType - Tipo MIME de la imagen
   * @returns {boolean} True si el formato es válido
   */
  function isValidImageFormat(mimeType) {
    const validFormats = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
    return validFormats.includes(mimeType)
  }

  /**
   * Procesa una imagen: redimensiona a máximo 1200px y comprime al 80%.
   * @param {Buffer} imageBuffer - Buffer de la imagen original
   * @param {string} targetFormat - Formato de salida ('webp' o 'jpg')
   * @returns {Promise<Buffer>} Imagen procesada
   */
  async function processImage(imageBuffer, targetFormat = 'webp') {
    let processor = sharp(imageBuffer)

    // Obtener metadatos para calcular nuevas dimensiones
    const metadata = await processor.metadata()
    const maxDimension = 1200

    // Redimensionar si alguna dimensión excede el máximo
    if (metadata.width > maxDimension || metadata.height > maxDimension) {
      processor = processor.resize(maxDimension, maxDimension, {
        fit: 'inside',
        withoutEnlargement: true
      })
    }

    // Comprimir según el formato de salida
    if (targetFormat === 'webp') {
      return processor.webp({ quality: 80 }).toBuffer()
    } else {
      return processor.jpeg({ quality: 80 }).toBuffer()
    }
  }

  /**
   * Handler IPC para subir imagen de producto.
   * Procesa la imagen (redimensión a max 1200px, compresión 80%) y la guarda.
   */
  ipcMain.handle('inventory:upload-image', async (_event, payload) => {
    // Validar payload
    if (!payload || typeof payload !== 'object') {
      return { success: false, error: 'El payload es inválido.' }
    }

    const { productId, imageData, mimeType } = payload

    if (!productId || typeof productId !== 'string' || productId.trim().length === 0) {
      return { success: false, error: 'El productId es requerido.' }
    }

    if (!imageData) {
      return { success: false, error: 'Los datos de la imagen son requeridos.' }
    }

    // Validar formato de imagen
    const validMimeType = mimeType && isValidImageFormat(mimeType)
    if (!validMimeType) {
      return {
        success: false,
        error: 'Formato de imagen inválido. Solo se permiten: JPEG, PNG, WebP, GIF.'
      }
    }

    try {
      // Decodificar imagen desde base64 si es necesario
      let imageBuffer
      if (typeof imageData === 'string') {
        // Eliminar prefijo data URL si existe
        const base64Data = imageData.replace(/^data:[^;]+;base64,/, '')
        imageBuffer = Buffer.from(base64Data, 'base64')
      } else if (Buffer.isBuffer(imageData)) {
        imageBuffer = imageData
      } else {
        return { success: false, error: 'El formato de imageData debe ser base64 string o Buffer.' }
      }

      // Directorio donde se guardarán las imágenes
      const userDataPath = app.getPath('userData')
      const productImagesDir = join(userDataPath, 'product-images')

      // Crear directorio si no existe
      try {
        await access(productImagesDir, constants.F_OK)
      } catch {
        await mkdir(productImagesDir, { recursive: true })
      }

      // Intentar guardar como WebP
      let imagePath
      let extension = 'webp'
      try {
        const processedBuffer = await processImage(imageBuffer, 'webp')
        imagePath = join(productImagesDir, `${productId.trim()}.webp`)
        await writeFile(imagePath, processedBuffer)
      } catch (webpError) {
        // Si falla WebP, intentar con JPEG
        console.warn('[inventory:upload-image] WebP falló, intentando JPEG:', webpError.message)
        try {
          const processedBuffer = await processImage(imageBuffer, 'jpg')
          imagePath = join(productImagesDir, `${productId.trim()}.jpg`)
          await writeFile(imagePath, processedBuffer)
          extension = 'jpg'
        } catch (jpgError) {
          console.error('[inventory:upload-image] Error al procesar imagen:', jpgError)
          return { success: false, error: 'Error al procesar la imagen.' }
        }
      }

      // Retornar ruta relativa para almacenar en la DB
      const relativePath = `product-images/${productId.trim()}.${extension}`
      return { success: true, data: { imagePath: relativePath } }

    } catch (error) {
      console.error('[inventory:upload-image] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // Task 28: Handler para obtener imagen de producto como base64
  // Necesario porque Electron no permite cargar recursos locales con file://
  ipcMain.handle('inventory:get-product-image', async (_event, payload) => {
    try {
      const { imagePath } = payload
      
      if (!imagePath || typeof imagePath !== 'string') {
        return { success: false, error: 'La ruta de imagen es requerida.' }
      }
      
      const userDataPath = app.getPath('userData')
      const fullPath = resolve(userDataPath, imagePath)
      const normalizedPath = normalize(fullPath)
      
      if (!normalizedPath.startsWith(userDataPath)) {
        return { success: false, error: 'Ruta de imagen inválida o fuera de rango permitido.' }
      }
      
      // Verificar que el archivo existe
      if (!existsSync(normalizedPath)) {
        return { success: false, error: 'La imagen no existe.', exists: false }
      }
      
      // Leer el archivo y convertir a base64
      const imageBuffer = await readFile(normalizedPath)
      
      // Determinar el tipo MIME según la extensión
      const extension = imagePath.split('.').pop().toLowerCase()
      const mimeTypes = {
        'webp': 'image/webp',
        'jpg': 'image/jpeg',
        'jpeg': 'image/jpeg',
        'png': 'image/png',
        'gif': 'image/gif'
      }
      const mimeType = mimeTypes[extension] || 'image/jpeg'
      
      const base64 = imageBuffer.toString('base64')
      const dataUrl = `data:${mimeType};base64,${base64}`
      
      return { success: true, data: { dataUrl } }
      
    } catch (error) {
      console.error('[inventory:get-product-image] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // ────────────────────────────────────────────────────────────────────────
  // Task 23: CRUD de ofertas programadas de productos
  // ────────────────────────────────────────────────────────────────────────

  /**
   * Valida los datos de una oferta antes de guardarla.
   * @param {object} payload - Datos de la oferta
   * @returns {string|null} Error de validación o null si es válido
   */
  function validateOfferPayload(payload) {
    if (!payload || typeof payload !== 'object') return 'El payload de la oferta es inválido.'

    const { product_id, discount_type, discount_value, start_date, end_date } = payload

    if (typeof product_id !== 'string' || !product_id.trim())
      return 'El product_id es requerido.'

    if (!['percentage', 'fixed'].includes(discount_type))
      return 'El discount_type debe ser "percentage" o "fixed".'

    if (typeof discount_value !== 'number' || !isFinite(discount_value) || discount_value <= 0)
      return 'El discount_value debe ser un número mayor a cero.'

    if (discount_type === 'percentage' && discount_value > 100)
      return 'El descuento porcentual no puede ser mayor a 100%.'

    if (discount_type === 'fixed' && discount_value <= 0)
      return 'El descuento fijo debe ser mayor a cero.'

    // Valida formato ISO 8601 para fechas
    const dateRegex = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}.\d{3}Z$/
    if (!dateRegex.test(start_date))
      return 'El start_date debe ser un string ISO 8601 válido.'

    if (!dateRegex.test(end_date))
      return 'El end_date debe ser un string ISO 8601 válido.'

    if (new Date(start_date) > new Date(end_date))
      return 'La fecha de inicio no puede ser posterior a la fecha de fin.'

    return null
  }

  /**
   * Crea o actualiza una oferta programada.
   * Si se proporciona id, actualiza la oferta existente; si no, crea una nueva.
   */
  ipcMain.handle('inventory:save-offer', (_event, payload) => {
    const validationError = validateOfferPayload(payload)
    if (validationError) return { success: false, error: validationError }

    try {
      const db = databaseManager.getDb()

      // Verifica que el producto exista
      const product = db.prepare('SELECT id FROM products WHERE id = ?').get(payload.product_id)
      if (!product) return { success: false, error: 'El producto no existe.' }

      const isUpdate = Boolean(payload.id)

      if (isUpdate) {
        // Verifica que la oferta exista
        const existing = db.prepare('SELECT id FROM product_offers WHERE id = ?').get(payload.id)
        if (!existing) return { success: false, error: 'La oferta no existe.' }

        db.prepare(
          `UPDATE product_offers
           SET product_id = @product_id,
               discount_type = @discount_type,
               discount_value = @discount_value,
               start_date = @start_date,
               end_date = @end_date,
               is_active = @is_active
           WHERE id = @id`
        ).run({
          id: payload.id,
          product_id: payload.product_id,
          discount_type: payload.discount_type,
          discount_value: payload.discount_value,
          start_date: payload.start_date,
          end_date: payload.end_date,
          is_active: payload.is_active !== undefined ? payload.is_active : 1
        })

        return { success: true, data: { id: payload.id } }
      }

      // Crea nueva oferta
      const result = db.prepare(
        `INSERT INTO product_offers
         (product_id, discount_type, discount_value, start_date, end_date, is_active)
         VALUES (@product_id, @discount_type, @discount_value, @start_date, @end_date, @is_active)`
      ).run({
        product_id: payload.product_id,
        discount_type: payload.discount_type,
        discount_value: payload.discount_value,
        start_date: payload.start_date,
        end_date: payload.end_date,
        is_active: payload.is_active !== undefined ? payload.is_active : 1
      })

      return { success: true, data: { id: result.lastInsertRowid } }
    } catch (error) {
      console.error('[inventory:save-offer] Error:', error)
      return { success: false, error: error.message }
    }
  })

  /**
   * Lista todas las ofertas de un producto específico.
   */
  ipcMain.handle('inventory:get-offers-by-product', (_event, payload) => {
    if (!payload || typeof payload.product_id !== 'string' || !payload.product_id.trim())
      return { success: false, error: 'El product_id es requerido.' }

    try {
      const db = databaseManager.getDb()
      const offers = db
        .prepare(
          `SELECT po.*, p.name AS product_name
           FROM product_offers po
           JOIN products p ON p.id = po.product_id
           WHERE po.product_id = ?
           ORDER BY po.start_date DESC`
        )
        .all(payload.product_id)

      return { success: true, data: offers }
    } catch (error) {
      console.error('[inventory:get-offers-by-product] Error:', error)
      return { success: false, error: error.message }
    }
  })

  /**
   * Elimina una oferta por su ID.
   */
  ipcMain.handle('inventory:delete-offer', (_event, payload) => {
    if (!payload || typeof payload.id !== 'number' || payload.id <= 0)
      return { success: false, error: 'El id de la oferta es requerido.' }

    try {
      const db = databaseManager.getDb()
      const result = db.prepare('DELETE FROM product_offers WHERE id = ?').run(payload.id)

      if (result.changes === 0)
        return { success: false, error: 'La oferta no existe.' }

      return { success: true }
    } catch (error) {
      console.error('[inventory:delete-offer] Error:', error)
      return { success: false, error: error.message }
    }
  })

  /**
   * Alterna el estado is_active de una oferta.
   */
  ipcMain.handle('inventory:toggle-offer', (_event, payload) => {
    if (!payload || typeof payload.id !== 'number' || payload.id <= 0)
      return { success: false, error: 'El id de la oferta es requerido.' }

    if (typeof payload.is_active !== 'number' || ![0, 1].includes(payload.is_active))
      return { success: false, error: 'El is_active debe ser 0 o 1.' }

    try {
      const db = databaseManager.getDb()
      const result = db
        .prepare('UPDATE product_offers SET is_active = ? WHERE id = ?')
        .run(payload.is_active, payload.id)

      if (result.changes === 0)
        return { success: false, error: 'La oferta no existe.' }

      return { success: true }
    } catch (error) {
      console.error('[inventory:toggle-offer] Error:', error)
      return { success: false, error: error.message }
    }
  })
}

function saveBundleComponents(db, comboId, components) {
  const stmt = db.prepare(
    'INSERT INTO product_bundles (id, combo_id, product_id, quantity) VALUES (@id, @combo_id, @product_id, @quantity)'
  )
  for (const comp of components) {
    stmt.run({
      id: uuidv4(),
      combo_id: comboId,
      product_id: comp.product_id,
      quantity: comp.quantity
    })
  }
}

export function validateProductPayload(payload) {
  if (!payload || typeof payload !== 'object') return 'El payload es invalido.'
  const { name, category_id, unit_type, price_usd, stock } = payload
  if (typeof name !== 'string' || name.trim().length === 0)
    return 'El nombre del producto es requerido.'
  if (name.trim().length > 150) return 'El nombre no puede superar los 150 caracteres.'
  if (typeof category_id !== 'string' || category_id.trim().length === 0)
    return 'La categoria es requerida.'
  if (!VALID_UNIT_TYPES.includes(unit_type))
    return 'El tipo de unidad debe ser uno de: ' + VALID_UNIT_TYPES.join(', ') + '.'
  if (typeof price_usd !== 'number' || !isFinite(price_usd) || price_usd < 0)
    return 'El precio debe ser un numero mayor o igual a cero.'
  if (!payload.is_combo) {
    if (typeof stock !== 'number' || !isFinite(stock) || stock < 0)
      return 'El stock debe ser un numero mayor o igual a cero.'
  }
  if (payload.min_stock !== undefined) {
    if (
      typeof payload.min_stock !== 'number' ||
      !isFinite(payload.min_stock) ||
      payload.min_stock < 0
    )
      return 'El stock minimo debe ser un numero mayor o igual a cero.'
  }
  if (payload.status !== undefined && !VALID_STATUSES.includes(payload.status))
    return 'El estado debe ser uno de: ' + VALID_STATUSES.join(', ') + '.'
  return null
}

export function validateBundleComponents(components) {
  if (!Array.isArray(components) || components.length === 0)
    return 'Un combo debe tener al menos un producto integrante.'
  for (const comp of components) {
    if (!comp || typeof comp.product_id !== 'string' || !comp.product_id.trim())
      return 'Cada componente debe tener un product_id valido.'
    if (typeof comp.quantity !== 'number' || comp.quantity <= 0)
      return 'La cantidad de cada componente debe ser mayor que cero.'
  }
  return null
}

export function isLowStock(product) {
  if (!product || product.is_combo) return false
  if (typeof product.stock !== 'number' || typeof product.min_stock !== 'number') return false
  return product.stock <= product.min_stock
}

export function resolveSaleItems(items) {
  const resolved = []
  for (const item of items) {
    if (item.is_combo && Array.isArray(item.components)) {
      for (const comp of item.components) {
        resolved.push({
          product_id: comp.product_id,
          quantity: comp.quantity * item.quantity,
          price_usd: 0,
          display_name: item.name,
          display_price: item.price_usd,
          is_component_of: item.product_id
        })
      }
    } else {
      resolved.push({
        product_id: item.product_id,
        quantity: item.quantity,
        price_usd: item.price_usd,
        display_name: item.name,
        display_price: item.price_usd,
        is_component_of: null
      })
    }
  }
  return resolved
}
