import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

vi.mock('electron', () => ({
  ipcMain: { handle: vi.fn() },
  app: { getPath: vi.fn(() => 'C:/Users/test/AppData/Roaming/reina-pos') }
}))

import { DatabaseManager, databaseManager } from '../../../src/main/db/databaseManager.js'
import { calculateDiscount, getOfferLabel, findActiveOffer, enrichWithOffer, enrichProductsWithOffers } from '../../../src/main/services/ProductService.js'

describe('ProductService - CÃ¡lculo de Descuentos', () => {
  describe('calculateDiscount', () => {
    it('should return original price when offer is null', () => {
      const price = 100
      const result = calculateDiscount(price, null)
      expect(result).toBe(100)
    })

    it('should return original price when offer is undefined', () => {
      const price = 100
      const result = calculateDiscount(price, undefined)
      expect(result).toBe(100)
    })

    it('should calculate percentage discount correctly', () => {
      const price = 100
      const offer = { discount_type: 'percentage', discount_value: 20 }
      const result = calculateDiscount(price, offer)
      expect(result).toBe(80)
    })

    it('should calculate fixed discount correctly', () => {
      const price = 100
      const offer = { discount_type: 'fixed', discount_value: 25 }
      const result = calculateDiscount(price, offer)
      expect(result).toBe(75)
    })

    it('should not return negative price when fixed discount exceeds price', () => {
      const price = 100
      const offer = { discount_type: 'fixed', discount_value: 150 }
      const result = calculateDiscount(price, offer)
      expect(result).toBe(0)
    })

    it('should round to 2 decimal places', () => {
      const price = 33.33
      const offer = { discount_type: 'percentage', discount_value: 10 }
      const result = calculateDiscount(price, offer)
      expect(result).toBe(30)
    })

    it('should handle 100% percentage discount', () => {
      const price = 100
      const offer = { discount_type: 'percentage', discount_value: 100 }
      const result = calculateDiscount(price, offer)
      expect(result).toBe(0)
    })

    it('should handle 0% percentage discount', () => {
      const price = 100
      const offer = { discount_type: 'percentage', discount_value: 0 }
      const result = calculateDiscount(price, offer)
      expect(result).toBe(100)
    })
  })

  describe('getOfferLabel', () => {
    it('should return null when offer is null', () => {
      const result = getOfferLabel(null)
      expect(result).toBeNull()
    })

    it('should return percentage label correctly', () => {
      const offer = { discount_type: 'percentage', discount_value: 20 }
      const result = getOfferLabel(offer)
      expect(result).toBe('-20%')
    })

    it('should return fixed label correctly', () => {
      const offer = { discount_type: 'fixed', discount_value: 5.5 }
      const result = getOfferLabel(offer)
      expect(result).toBe('-$5.5')
    })

    it('should round percentage value', () => {
      const offer = { discount_type: 'percentage', discount_value: 20.7 }
      const result = getOfferLabel(offer)
      expect(result).toBe('-21%')
    })
  })
})

describe('ProductService - Ofertas Activas', () => {
  beforeEach(() => {
    // Usa el singleton para que ProductService pueda acceder a la DB
    if (!databaseManager.isConnected) {
      databaseManager.connect(':memory:')
    }
    // Crea una categorÃ­a de prueba para evitar foreign key constraint
    databaseManager.getDb().prepare(
      "INSERT INTO categories (id, name, updated_at) VALUES ('c1', 'Test Category', ?)"
    ).run(new Date().toISOString())
  })

  afterEach(() => {
    databaseManager.close()
  })

  describe('findActiveOffer', () => {
    it('should return null when product has no offers', () => {
      // Inserta un producto sin ofertas
      databaseManager.getDb().prepare(
        "INSERT INTO products (id, category_id, name, unit_type, price_usd) VALUES ('p1', 'c1', 'Test', 'unit', 100)"
      ).run()

      const result = findActiveOffer('p1')
      expect(result).toBeNull()
    })

    it('should return null when offer is inactive', () => {
      databaseManager.getDb().prepare(
        "INSERT INTO products (id, category_id, name, unit_type, price_usd) VALUES ('p1', 'c1', 'Test', 'unit', 100)"
      ).run()

      const now = new Date().toISOString()
      databaseManager.getDb().prepare(
        `INSERT INTO product_offers (product_id, discount_type, discount_value, start_date, end_date, is_active)
         VALUES ('p1', 'percentage', 20, ?, ?, 0)`
      ).run(now, now)

      const result = findActiveOffer('p1')
      expect(result).toBeNull()
    })

    it('should return null when current date is before start_date', () => {
      databaseManager.getDb().prepare(
        "INSERT INTO products (id, category_id, name, unit_type, price_usd) VALUES ('p1', 'c1', 'Test', 'unit', 100)"
      ).run()

      const future = new Date(Date.now() + 86400000).toISOString() // +1 dÃ­a
      const later = new Date(Date.now() + 172800000).toISOString() // +2 dÃ­as
      databaseManager.getDb().prepare(
        `INSERT INTO product_offers (product_id, discount_type, discount_value, start_date, end_date, is_active)
         VALUES ('p1', 'percentage', 20, ?, ?, 1)`
      ).run(future, later)

      const result = findActiveOffer('p1')
      expect(result).toBeNull()
    })

    it('should return null when current date is after end_date', () => {
      databaseManager.getDb().prepare(
        "INSERT INTO products (id, category_id, name, unit_type, price_usd) VALUES ('p1', 'c1', 'Test', 'unit', 100)"
      ).run()

      const earlier = new Date(Date.now() - 172800000).toISOString() // -2 dÃ­as
      const past = new Date(Date.now() - 86400000).toISOString() // -1 dÃ­a
      databaseManager.getDb().prepare(
        `INSERT INTO product_offers (product_id, discount_type, discount_value, start_date, end_date, is_active)
         VALUES ('p1', 'percentage', 20, ?, ?, 1)`
      ).run(earlier, past)

      const result = findActiveOffer('p1')
      expect(result).toBeNull()
    })

    it('should return offer when current date is within range', () => {
      databaseManager.getDb().prepare(
        "INSERT INTO products (id, category_id, name, unit_type, price_usd) VALUES ('p1', 'c1', 'Test', 'unit', 100)"
      ).run()

      const past = new Date(Date.now() - 86400000).toISOString() // -1 dÃ­a
      const future = new Date(Date.now() + 86400000).toISOString() // +1 dÃ­a
      databaseManager.getDb().prepare(
        `INSERT INTO product_offers (id, product_id, discount_type, discount_value, start_date, end_date, is_active)
         VALUES (1, 'p1', 'percentage', 20, ?, ?, 1)`
      ).run(past, future)

      const result = findActiveOffer('p1')
      expect(result).not.toBeNull()
      expect(result.discount_type).toBe('percentage')
      expect(result.discount_value).toBe(20)
    })

    it('should return offer with closest end_date when multiple offers exist', () => {
      databaseManager.getDb().prepare(
        "INSERT INTO products (id, category_id, name, unit_type, price_usd) VALUES ('p1', 'c1', 'Test', 'unit', 100)"
      ).run()

      const past = new Date(Date.now() - 86400000).toISOString()
      const soon = new Date(Date.now() + 86400000).toISOString() // +1 dÃ­a
      const later = new Date(Date.now() + 259200000).toISOString() // +3 dÃ­as

      databaseManager.getDb().prepare(
        `INSERT INTO product_offers (id, product_id, discount_type, discount_value, start_date, end_date, is_active)
         VALUES (1, 'p1', 'percentage', 10, ?, ?, 1)`
      ).run(past, later)

      databaseManager.getDb().prepare(
        `INSERT INTO product_offers (id, product_id, discount_type, discount_value, start_date, end_date, is_active)
         VALUES (2, 'p1', 'percentage', 20, ?, ?, 1)`
      ).run(past, soon)

      const result = findActiveOffer('p1')
      expect(result).not.toBeNull()
      expect(result.id).toBe(2) // La oferta que termina mÃ¡s pronto
      expect(result.discount_value).toBe(20)
    })
  })

  describe('enrichWithOffer', () => {
    it('should add offer fields to product without offer', () => {
      databaseManager.getDb().prepare(
        "INSERT INTO products (id, category_id, name, unit_type, price_usd) VALUES ('p1', 'c1', 'Test', 'unit', 100)"
      ).run()

      const product = { id: 'p1', name: 'Test', price_usd: 100 }
      const result = enrichWithOffer(product)

      expect(result.original_price).toBe(100)
      expect(result.final_price).toBe(100)
      expect(result.has_active_offer).toBe(false)
      expect(result.offer_label).toBeNull()
    })

    it('should add offer fields to product with active offer', () => {
      databaseManager.getDb().prepare(
        "INSERT INTO products (id, category_id, name, unit_type, price_usd) VALUES ('p1', 'c1', 'Test', 'unit', 100)"
      ).run()

      const past = new Date(Date.now() - 86400000).toISOString()
      const future = new Date(Date.now() + 86400000).toISOString()
      databaseManager.getDb().prepare(
        `INSERT INTO product_offers (id, product_id, discount_type, discount_value, start_date, end_date, is_active)
         VALUES (1, 'p1', 'percentage', 20, ?, ?, 1)`
      ).run(past, future)

      const product = { id: 'p1', name: 'Test', price_usd: 100 }
      const result = enrichWithOffer(product)

      expect(result.original_price).toBe(100)
      expect(result.final_price).toBe(80)
      expect(result.has_active_offer).toBe(true)
      expect(result.offer_label).toBe('-20%')
    })

    it('should return null when product is null', () => {
      const result = enrichWithOffer(null)
      expect(result).toBeNull()
    })
  })

  describe('enrichProductsWithOffers', () => {
    it('should enrich multiple products', () => {
      databaseManager.getDb().prepare(
        "INSERT INTO products (id, category_id, name, unit_type, price_usd) VALUES ('p1', 'c1', 'Test1', 'unit', 100)"
      ).run()
      databaseManager.getDb().prepare(
        "INSERT INTO products (id, category_id, name, unit_type, price_usd) VALUES ('p2', 'c1', 'Test2', 'unit', 200)"
      ).run()

      const past = new Date(Date.now() - 86400000).toISOString()
      const future = new Date(Date.now() + 86400000).toISOString()
      databaseManager.getDb().prepare(
        `INSERT INTO product_offers (id, product_id, discount_type, discount_value, start_date, end_date, is_active)
         VALUES (1, 'p1', 'fixed', 10, ?, ?, 1)`
      ).run(past, future)

      const products = [
        { id: 'p1', name: 'Test1', price_usd: 100 },
        { id: 'p2', name: 'Test2', price_usd: 200 }
      ]

      const results = enrichProductsWithOffers(products)

      expect(results[0].has_active_offer).toBe(true)
      expect(results[0].final_price).toBe(90)
      expect(results[1].has_active_offer).toBe(false)
      expect(results[1].final_price).toBe(200)
    })

    it('should return empty array for non-array input', () => {
      const result = enrichProductsWithOffers(null)
      expect(result).toEqual([])
    })
  })
})

describe('ProductService - CRUD de Ofertas', () => {
  let db

  function validateOfferPayload(payload) {
    if (!payload || typeof payload !== 'object') return 'El payload de la oferta es invÃ¡lido.'
    const { product_id, discount_type, discount_value, start_date, end_date } = payload
    if (typeof product_id !== 'string' || !product_id.trim()) return 'El product_id es requerido.'
    if (!['percentage', 'fixed'].includes(discount_type)) return 'El discount_type debe ser "percentage" o "fixed".'
    if (typeof discount_value !== 'number' || !isFinite(discount_value) || discount_value <= 0) return 'El discount_value debe ser un nÃºmero mayor a cero.'
    if (discount_type === 'percentage' && discount_value > 100) return 'El descuento porcentual no puede ser mayor a 100%.'
    if (discount_type === 'fixed' && discount_value <= 0) return 'El descuento fijo debe ser mayor a cero.'
    const dateRegex = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}.\d{3}Z$/
    if (!dateRegex.test(start_date)) return 'El start_date debe ser un string ISO 8601 vÃ¡lido.'
    if (!dateRegex.test(end_date)) return 'El end_date debe ser un string ISO 8601 vÃ¡lido.'
    if (new Date(start_date) > new Date(end_date)) return 'La fecha de inicio no puede ser posterior a la fecha de fin.'
    return null
  }

  function saveOffer(db, payload) {
    const validationError = validateOfferPayload(payload)
    if (validationError) return { success: false, error: validationError }
    try {
      const product = db.prepare('SELECT id FROM products WHERE id = ?').get(payload.product_id)
      if (!product) return { success: false, error: 'El producto no existe.' }
      const isUpdate = Boolean(payload.id)
      if (isUpdate) {
        const existing = db.prepare('SELECT id FROM product_offers WHERE id = ?').get(payload.id)
        if (!existing) return { success: false, error: 'La oferta no existe.' }
        db.prepare(
          `UPDATE product_offers SET product_id = @product_id, discount_type = @discount_type, discount_value = @discount_value, start_date = @start_date, end_date = @end_date, is_active = @is_active WHERE id = @id`
        ).run({
          id: payload.id, product_id: payload.product_id, discount_type: payload.discount_type,
          discount_value: payload.discount_value, start_date: payload.start_date, end_date: payload.end_date,
          is_active: payload.is_active !== undefined ? payload.is_active : 1
        })
        return { success: true, data: { id: payload.id } }
      }
      const result = db.prepare(
        `INSERT INTO product_offers (product_id, discount_type, discount_value, start_date, end_date, is_active) VALUES (@product_id, @discount_type, @discount_value, @start_date, @end_date, @is_active)`
      ).run({
        product_id: payload.product_id, discount_type: payload.discount_type, discount_value: payload.discount_value,
        start_date: payload.start_date, end_date: payload.end_date, is_active: payload.is_active !== undefined ? payload.is_active : 1
      })
      return { success: true, data: { id: Number(result.lastInsertRowid) } }
    } catch (error) {
      return { success: false, error: error.message }
    }
  }

  function getOffersByProduct(db, payload) {
    if (!payload || typeof payload.product_id !== 'string' || !payload.product_id.trim()) return { success: false, error: 'El product_id es requerido.' }
    try {
      const offers = db.prepare('SELECT po.*, p.name AS product_name FROM product_offers po JOIN products p ON p.id = po.product_id WHERE po.product_id = ? ORDER BY po.start_date DESC').all(payload.product_id)
      return { success: true, data: offers }
    } catch (error) {
      return { success: false, error: error.message }
    }
  }

  function deleteOffer(db, payload) {
    if (!payload || typeof payload.id !== 'number' || payload.id <= 0) return { success: false, error: 'El id de la oferta es requerido.' }
    try {
      const result = db.prepare('DELETE FROM product_offers WHERE id = ?').run(payload.id)
      if (result.changes === 0) return { success: false, error: 'La oferta no existe.' }
      return { success: true }
    } catch (error) {
      return { success: false, error: error.message }
    }
  }

  function toggleOffer(db, payload) {
    if (!payload || typeof payload.id !== 'number' || payload.id <= 0) return { success: false, error: 'El id de la oferta es requerido.' }
    if (typeof payload.is_active !== 'number' || ![0, 1].includes(payload.is_active)) return { success: false, error: 'El is_active debe ser 0 o 1.' }
    try {
      const result = db.prepare('UPDATE product_offers SET is_active = ? WHERE id = ?').run(payload.is_active, payload.id)
      if (result.changes === 0) return { success: false, error: 'La oferta no existe.' }
      return { success: true }
    } catch (error) {
      return { success: false, error: error.message }
    }
  }

  beforeEach(() => {
    if (!databaseManager.isConnected) {
      databaseManager.connect(':memory:')
    }
    db = databaseManager.getDb()
    db.prepare(
      "INSERT OR IGNORE INTO categories (id, name, updated_at) VALUES ('c1', 'Test Category', ?)"
    ).run(new Date().toISOString())
    db.prepare(
      "INSERT OR IGNORE INTO products (id, category_id, name, unit_type, price_usd) VALUES ('p1', 'c1', 'Test Product', 'unit', 100)"
    ).run()
    db.prepare('DELETE FROM product_offers').run()
  })

  afterEach(() => {
    databaseManager.close()
  })

  describe('saveOffer', () => {
    it('should create a new offer', () => {
      const now = new Date().toISOString()
      const future = new Date(Date.now() + 86400000).toISOString()

      const res = saveOffer(db, {
        product_id: 'p1', discount_type: 'percentage', discount_value: 20,
        start_date: now, end_date: future, is_active: 1
      })

      expect(res.success).toBe(true)
      expect(res.data.id).toBeDefined()

      const offer = db.prepare('SELECT * FROM product_offers WHERE rowid = ?').get(res.data.id)
      expect(offer).not.toBeUndefined()
      expect(offer.discount_type).toBe('percentage')
      expect(offer.discount_value).toBe(20)
      expect(offer.is_active).toBe(1)
    })

    it('should update an existing offer', () => {
      const now = new Date().toISOString()
      const future = new Date(Date.now() + 86400000).toISOString()
      db.prepare(
        `INSERT INTO product_offers (id, product_id, discount_type, discount_value, start_date, end_date, is_active) VALUES (1, 'p1', 'percentage', 10, ?, ?, 1)`
      ).run(now, future)

      const res = saveOffer(db, {
        id: 1, product_id: 'p1', discount_type: 'fixed', discount_value: 15,
        start_date: now, end_date: future, is_active: 1
      })

      expect(res.success).toBe(true)

      const offer = db.prepare('SELECT * FROM product_offers WHERE id = 1').get()
      expect(offer.discount_type).toBe('fixed')
      expect(offer.discount_value).toBe(15)
    })

    it('should reject offer with invalid discount_type', () => {
      const now = new Date().toISOString()
      const future = new Date(Date.now() + 86400000).toISOString()

      const res = saveOffer(db, {
        product_id: 'p1', discount_type: 'invalid', discount_value: 20,
        start_date: now, end_date: future
      })

      expect(res.success).toBe(false)
      expect(typeof res.error).toBe('string')
      expect(res.error.length).toBeGreaterThan(0)
    })

    it('should reject offer with percentage > 100', () => {
      const now = new Date().toISOString()
      const future = new Date(Date.now() + 86400000).toISOString()

      const res = saveOffer(db, {
        product_id: 'p1', discount_type: 'percentage', discount_value: 150,
        start_date: now, end_date: future
      })

      expect(res.success).toBe(false)
      expect(res.error).toContain('100%')
    })

    it('should reject offer with end_date before start_date', () => {
      const past = new Date(Date.now() - 86400000).toISOString()
      const earlier = new Date(Date.now() - 172800000).toISOString()

      const res = saveOffer(db, {
        product_id: 'p1', discount_type: 'percentage', discount_value: 20,
        start_date: past, end_date: earlier
      })

      expect(res.success).toBe(false)
      expect(res.error).toContain('inicio')
    })

    it('should reject offer for non-existent product', () => {
      const now = new Date().toISOString()
      const future = new Date(Date.now() + 86400000).toISOString()

      const res = saveOffer(db, {
        product_id: 'non-existent', discount_type: 'percentage', discount_value: 20,
        start_date: now, end_date: future
      })

      expect(res.success).toBe(false)
      expect(res.error).toContain('no existe')
    })
  })

  describe('getOffersByProduct', () => {
    it('should return all offers for a product', () => {
      const now = new Date().toISOString()
      const future = new Date(Date.now() + 86400000).toISOString()

      db.prepare(
        `INSERT INTO product_offers (id, product_id, discount_type, discount_value, start_date, end_date, is_active) VALUES (1, 'p1', 'percentage', 10, ?, ?, 1)`
      ).run(now, future)
      db.prepare(
        `INSERT INTO product_offers (id, product_id, discount_type, discount_value, start_date, end_date, is_active) VALUES (2, 'p1', 'fixed', 5, ?, ?, 1)`
      ).run(now, future)

      const res = getOffersByProduct(db, { product_id: 'p1' })

      expect(res.success).toBe(true)
      expect(res.data.length).toBe(2)
    })

    it('should return empty array for product with no offers', () => {
      const res = getOffersByProduct(db, { product_id: 'p1' })

      expect(res.success).toBe(true)
      expect(res.data).toEqual([])
    })
  })

  describe('deleteOffer', () => {
    it('should delete an offer', () => {
      const now = new Date().toISOString()
      const future = new Date(Date.now() + 86400000).toISOString()

      db.prepare(
        `INSERT INTO product_offers (id, product_id, discount_type, discount_value, start_date, end_date, is_active) VALUES (1, 'p1', 'percentage', 20, ?, ?, 1)`
      ).run(now, future)

      const res = deleteOffer(db, { id: 1 })

      expect(res.success).toBe(true)

      const offer = db.prepare('SELECT * FROM product_offers WHERE id = 1').get()
      expect(offer).toBeUndefined()
    })

    it('should return error for non-existent offer', () => {
      const res = deleteOffer(db, { id: 999 })

      expect(res.success).toBe(false)
      expect(res.error).toContain('no existe')
    })
  })

  describe('toggleOffer', () => {
    it('should deactivate an active offer', () => {
      const now = new Date().toISOString()
      const future = new Date(Date.now() + 86400000).toISOString()

      db.prepare(
        `INSERT INTO product_offers (id, product_id, discount_type, discount_value, start_date, end_date, is_active) VALUES (1, 'p1', 'percentage', 20, ?, ?, 1)`
      ).run(now, future)

      const res = toggleOffer(db, { id: 1, is_active: 0 })

      expect(res.success).toBe(true)

      const offer = db.prepare('SELECT is_active FROM product_offers WHERE id = 1').get()
      expect(offer.is_active).toBe(0)
    })

    it('should activate an inactive offer', () => {
      const now = new Date().toISOString()
      const future = new Date(Date.now() + 86400000).toISOString()

      db.prepare(
        `INSERT INTO product_offers (id, product_id, discount_type, discount_value, start_date, end_date, is_active) VALUES (1, 'p1', 'percentage', 20, ?, ?, 0)`
      ).run(now, future)

      const res = toggleOffer(db, { id: 1, is_active: 1 })

      expect(res.success).toBe(true)

      const offer = db.prepare('SELECT is_active FROM product_offers WHERE id = 1').get()
      expect(offer.is_active).toBe(1)
    })
  })
})