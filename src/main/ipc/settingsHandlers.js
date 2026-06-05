import { ipcMain } from 'electron'
import { v4 as uuidv4 } from 'uuid'
import https from 'https'
import axios from 'axios'
import * as cheerio from 'cheerio'
import { databaseManager } from '../db/databaseManager'

/**
 * Agente HTTPS que desactiva la validación de certificados SSL.
 * Necesario porque el sitio del BCV tiene problemas crónicos con su certificado.
 * SOLO se usa para este endpoint público de consulta de tasa.
 */
const INSECURE_HTTPS_AGENT = new https.Agent({ rejectUnauthorized: false })

/**
 * User-Agent de un navegador moderno para evitar bloqueos básicos por bot-detection.
 */
const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'

/**
 * Timeout máximo para la petición al BCV en milisegundos.
 * Si el servidor no responde en este tiempo, se retorna error controlado.
 */
const BCV_REQUEST_TIMEOUT_MS = 10000

/**
 * Registra todos los handlers IPC relacionados con configuración del sistema:
 * tasa de cambio BCV y ajustes del negocio.
 * Debe llamarse una sola vez desde el proceso principal.
 */
export function registerSettingsHandlers() {
  // -------------------------------------------------------------------------
  // settings:update-exchange-rate
  // Recibe { rate, userId } desde el renderer.
  // Valida que la tasa sea un número positivo, inserta en el histórico
  // y actualiza el caché last_rate en business_settings.
  // -------------------------------------------------------------------------
  ipcMain.handle('settings:update-exchange-rate', (_event, payload) => {
    // Validación estricta del payload antes de cualquier operación
    const validationError = validateRatePayload(payload)
    if (validationError) {
      return { success: false, error: validationError }
    }

    try {
      const db = databaseManager.getDb()
      const now = new Date().toISOString()
      const entryId = uuidv4()

      // Redondea a 2 decimales antes de persistir para garantizar consistencia
      const roundedRate = Math.round(payload.rate * 100) / 100

      // Inserta el nuevo registro en el histórico y actualiza el caché en una transacción
      const updateRate = db.transaction(() => {
        db.prepare(
          `
          INSERT INTO exchange_rates_history (id, rate, user_id, created_at)
          VALUES (@id, @rate, @user_id, @created_at)
        `
        ).run({
          id: entryId,
          rate: roundedRate,
          user_id: payload.userId,
          created_at: now
        })

        db.prepare(
          'UPDATE business_settings SET last_rate = ? WHERE id = (SELECT id FROM business_settings LIMIT 1)'
        ).run(roundedRate)
      })

      updateRate()

      return {
        success: true,
        data: { id: entryId, rate: roundedRate, createdAt: now }
      }
    } catch (error) {
      console.error('[settings:update-exchange-rate] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // settings:get-current-rate
  // Retorna el registro más reciente del histórico de tasas.
  // Incluye el timestamp y el username del usuario que la registró.
  // -------------------------------------------------------------------------
  ipcMain.handle('settings:get-current-rate', () => {
    try {
      const db = databaseManager.getDb()

      // Obtiene la tasa más reciente junto con el username del usuario que la registró
      const row = db
        .prepare(
          `
          SELECT
            erh.id,
            erh.rate,
            erh.created_at AS createdAt,
            u.username     AS updatedBy
          FROM exchange_rates_history erh
          LEFT JOIN users u ON u.id = erh.user_id
          ORDER BY erh.created_at DESC
          LIMIT 1
        `
        )
        .get()

      // Si no hay registros aún, retorna tasa 0 como estado inicial
      if (!row) {
        return { success: true, data: { rate: 0, createdAt: null, updatedBy: null } }
      }

      return {
        success: true,
        data: {
          ...row,
          // Garantiza 2 decimales aunque la DB tenga más por registros históricos
          rate: Math.round(row.rate * 100) / 100
        }
      }
    } catch (error) {
      console.error('[settings:get-current-rate] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // settings:get-rate-history
  // Retorna el histórico de tasas con paginación, filtros y ordenamiento.
  // Payload: { page, pageSize, filters: { dateFrom, dateTo, priceMin, priceMax }, sort: { field, direction } }
  // Retrocompatible: si se pasa un número directamente lo usa como límite simple.
  // -------------------------------------------------------------------------
  ipcMain.handle('settings:get-rate-history', (_event, payload) => {
    // Modo legacy: si se pasa un número directamente, comportamiento anterior
    if (typeof payload === 'number') {
      try {
        const db = databaseManager.getDb()
        const safeLimit = payload > 0 && payload <= 100 ? payload : 10
        const rows = db
          .prepare(
            `
          SELECT erh.id, erh.rate, erh.created_at AS createdAt, u.username AS updatedBy
          FROM exchange_rates_history erh
          LEFT JOIN users u ON u.id = erh.user_id
          ORDER BY erh.created_at DESC LIMIT ?
        `
          )
          .all(safeLimit)
        return { success: true, data: rows }
      } catch (error) {
        return { success: false, error: error.message }
      }
    }

    // Modo paginado con filtros y ordenamiento
    const page = payload?.page && payload.page > 0 ? payload.page : 1
    const pageSize =
      payload?.pageSize && payload.pageSize > 0 && payload.pageSize <= 200 ? payload.pageSize : 10

    const filters = payload?.filters ?? {}
    const sort = payload?.sort ?? {}

    // Valida el campo de ordenamiento para prevenir SQL injection
    const validSortFields = { created_at: 'erh.created_at', rate: 'erh.rate' }
    const sortField = validSortFields[sort.field] ?? 'erh.created_at'
    const sortDir = sort.direction === 'ASC' ? 'ASC' : 'DESC'

    try {
      const db = databaseManager.getDb()

      const conditions = []
      const params = []

      // Filtro por rango de fechas
      if (filters.dateFrom) {
        conditions.push('erh.created_at >= ?')
        params.push(filters.dateFrom)
      }
      if (filters.dateTo) {
        conditions.push('erh.created_at <= ?')
        params.push(filters.dateTo)
      }

      // Filtro por rango de precio (tasa)
      if (typeof filters.priceMin === 'number' && isFinite(filters.priceMin)) {
        conditions.push('erh.rate >= ?')
        params.push(filters.priceMin)
      }
      if (typeof filters.priceMax === 'number' && isFinite(filters.priceMax)) {
        conditions.push('erh.rate <= ?')
        params.push(filters.priceMax)
      }

      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''

      const baseQuery = `
        FROM exchange_rates_history erh
        LEFT JOIN users u ON u.id = erh.user_id
        ${whereClause}
      `

      // Calcula el total con los filtros aplicados para paginación precisa
      const totalCount = db.prepare(`SELECT COUNT(*) as total ${baseQuery}`).get(...params).total

      const offset = (page - 1) * pageSize

      const rows = db
        .prepare(
          `
        SELECT erh.id, erh.rate, erh.created_at AS createdAt, u.username AS updatedBy
        ${baseQuery}
        ORDER BY ${sortField} ${sortDir}
        LIMIT ? OFFSET ?
      `
        )
        .all(...params, pageSize, offset)

      return {
        success: true,
        data: rows,
        meta: {
          totalCount,
          page,
          pageSize,
          totalPages: Math.ceil(totalCount / pageSize)
        }
      }
    } catch (error) {
      console.error('[settings:get-rate-history] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // settings:fetch-bcv-rate
  // Hace scraping de la página oficial del BCV para obtener la tasa del dólar.
  // NO guarda la tasa; solo la retorna para que el usuario la confirme.
  // -------------------------------------------------------------------------
  ipcMain.handle('settings:fetch-bcv-rate', async () => {
    return scrapeBcvRate()
  })

  // -------------------------------------------------------------------------
  // catalog:search-open-food-facts
  // Busca productos en la API pública de Open Food Facts desde el Main Process.
  // El renderer no puede hacer fetch externo por el CSP; se delega aquí.
  // Incluye un reintento automático si el servidor responde con 503.
  // -------------------------------------------------------------------------
  ipcMain.handle('catalog:search-open-food-facts', async (_event, payload) => {
    if (!payload || typeof payload.query !== 'string' || !payload.query.trim()) {
      return { success: false, error: 'El término de búsqueda es requerido.' }
    }

    const url = `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(payload.query.trim())}&search_simple=1&action=process&json=1&page_size=50`

    // Intenta la petición hasta 2 veces antes de retornar error (Open Food Facts es inestable)
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const response = await axios.get(url, {
          timeout: 15000,
          headers: { 'User-Agent': BROWSER_USER_AGENT }
        })

        const products = (response.data.products ?? [])
          .map((p) => ({
            barcode: p.code ?? null,
            name: p.product_name || p.product_name_es || null,
            brand: p.brands ?? null,
            image: p.image_small_url ?? p.image_url ?? null,
            category: p.categories_tags?.[0]?.replace('en:', '') ?? null
          }))
          .filter((p) => p.name && p.name.trim().length > 0)

        return { success: true, data: products }
      } catch (error) {
        const status = error.response?.status
        // Si es 503 y aún quedan intentos, espera 1 segundo y reintenta
        if (status === 503 && attempt < 2) {
          console.warn(
            `[catalog:search-open-food-facts] 503 en intento ${attempt}, reintentando...`
          )
          await new Promise((r) => setTimeout(r, 1000))
          continue
        }
        console.error('[catalog:search-open-food-facts] Error:', error.message)
        return {
          success: false,
          error: 'No se pudo conectar con Open Food Facts. Verifica tu conexión a internet.'
        }
      }
    }
  })

  // -------------------------------------------------------------------------
  // settings:get-business-info
  // Retorna la configuración del negocio para facturación.
  // -------------------------------------------------------------------------
  ipcMain.handle('settings:get-business-info', () => {
    try {
      const db = databaseManager.getDb()
      const info = db
        .prepare(
          `SELECT business_name, rif, business_address, business_phone,
                  invoice_type, next_invoice_number
           FROM business_settings LIMIT 1`
        )
        .get()
      if (!info) return { success: false, error: 'No hay configuración del negocio.' }
      return { success: true, data: info }
    } catch (error) {
      console.error('[settings:get-business-info] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // settings:update-business-info
  // Actualiza los datos del negocio (nombre, dirección, teléfono).
  // NOTA: El RIF NO se actualiza aquí porque está vinculado a la licencia.
  // -------------------------------------------------------------------------
  ipcMain.handle('settings:update-business-info', (_event, payload) => {
    if (!payload || !payload.business_name?.trim()) {
      return { success: false, error: 'business_name es requerido.' }
    }

    try {
      const db = databaseManager.getDb()
      db.prepare(
        `UPDATE business_settings
         SET business_name = ?, business_address = ?, business_phone = ?
         WHERE id = (SELECT id FROM business_settings LIMIT 1)`
      ).run(
        payload.business_name.trim(),
        payload.business_address?.trim() ?? null,
        payload.business_phone?.trim() ?? null
      )
      return { success: true }
    } catch (error) {
      console.error('[settings:update-business-info] Error:', error)
      return { success: false, error: error.message }
    }
  })
}
/**
 * Realiza el scraping de la tasa del dólar desde el sitio oficial del BCV.
 * Función pura exportada para facilitar los tests unitarios sin ipcMain.
 *
 * @returns {Promise<{ success: true, data: number } | { success: false, error: string }>}
 */
export async function scrapeBcvRate() {
  try {
    // Petición GET con timeout estricto, SSL desactivado y User-Agent de navegador
    const response = await axios.get('https://www.bcv.org.ve/', {
      timeout: BCV_REQUEST_TIMEOUT_MS,
      httpsAgent: INSECURE_HTTPS_AGENT,
      headers: { 'User-Agent': BROWSER_USER_AGENT }
    })

    // Carga el HTML en cheerio para parsear el DOM
    const $ = cheerio.load(response.data)

    // El BCV publica la tasa del dólar dentro de #dolar > ... > strong
    const rawText = $('#dolar strong').first().text().trim()

    if (!rawText) {
      return {
        success: false,
        error: 'No se pudo conectar con el BCV. Por favor, ingrese la tasa manualmente.'
      }
    }

    // El BCV usa formato venezolano con coma decimal (ej. "47,1488")
    // Reemplazamos la coma por punto y redondeamos a 2 decimales para
    // evitar confusiones en el cobro (47,1488 → 47.15)
    const rawRate = parseFloat(rawText.replace(',', '.'))

    if (isNaN(rawRate) || rawRate <= 0) {
      return {
        success: false,
        error: 'No se pudo conectar con el BCV. Por favor, ingrese la tasa manualmente.'
      }
    }

    // Redondeo bancario a 2 decimales: Math.round evita errores de punto flotante
    const rate = Math.round(rawRate * 100) / 100

    return { success: true, data: rate }
  } catch (error) {
    // Captura timeouts, errores de red y cualquier excepción inesperada
    console.error('[settings:fetch-bcv-rate] Error al consultar el BCV:', error.message)
    return {
      success: false,
      error: 'No se pudo conectar con el BCV. Por favor, ingrese la tasa manualmente.'
    }
  }
}

/**
 * Valida el payload recibido por settings:update-exchange-rate.
 * @param {unknown} payload
 * @returns {string|null} Mensaje de error o null si es válido.
 */
export function validateRatePayload(payload) {
  if (!payload || typeof payload !== 'object') {
    return 'El payload es inválido.'
  }

  const { rate, userId } = payload

  // La tasa debe ser un número finito estrictamente mayor que cero
  if (typeof rate !== 'number' || !isFinite(rate) || rate <= 0) {
    return 'La tasa de cambio debe ser un número mayor que cero.'
  }

  // El userId es requerido para el registro de auditoría
  if (typeof userId !== 'string' || userId.trim().length === 0) {
    return 'El userId es requerido para registrar la auditoría.'
  }

  return null
}
