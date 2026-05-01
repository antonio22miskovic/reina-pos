import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { DatabaseManager, databaseManager } from '../../../src/main/db/databaseManager.js'
import { calculateDiscount, getOfferLabel, findActiveOffer, enrichWithOffer, enrichProductsWithOffers } from '../../../src/main/services/ProductService.js'

describe('ProductService - Cálculo de Descuentos', () => {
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
    // Crea una categoría de prueba para evitar foreign key constraint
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

      const future = new Date(Date.now() + 86400000).toISOString() // +1 día
      const later = new Date(Date.now() + 172800000).toISOString() // +2 días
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

      const earlier = new Date(Date.now() - 172800000).toISOString() // -2 días
      const past = new Date(Date.now() - 86400000).toISOString() // -1 día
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

      const past = new Date(Date.now() - 86400000).toISOString() // -1 día
      const future = new Date(Date.now() + 86400000).toISOString() // +1 día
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
      const soon = new Date(Date.now() + 86400000).toISOString() // +1 día
      const later = new Date(Date.now() + 259200000).toISOString() // +3 días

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
      expect(result.id).toBe(2) // La oferta que termina más pronto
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

  beforeEach(() => {
    if (!databaseManager.isConnected) {
      databaseManager.connect(':memory:')
    }
    // Crea categoría y producto de prueba
    databaseManager.getDb().prepare(
      "INSERT INTO categories (id, name, updated_at) VALUES ('c1', 'Test Category', ?)"
    ).run(new Date().toISOString())
    databaseManager.getDb().prepare(
      "INSERT INTO products (id, category_id, name, unit_type, price_usd) VALUES ('p1', 'c1', 'Test Product', 'unit', 100)"
    ).run()
  })

  afterEach(() => {
    databaseManager.close()
  })

  describe('saveOffer', () => {
    it('should create a new offer', async () => {
      const { registerProductHandlers } = await import('../../../src/main/ipc/productHandlers.js')
      registerProductHandlers()

      const now = new Date().toISOString()
      const future = new Date(Date.now() + 86400000).toISOString()

      const res = await window.api.saveOffer({
        product_id: 'p1',
        discount_type: 'percentage',
        discount_value: 20,
        start_date: now,
        end_date: future,
        is_active: 1
      })

      expect(res.success).toBe(true)
      expect(res.data.id).toBeDefined()

      // Verifica que la oferta fue creada
      const offers = databaseManager.getDb().prepare(
        'SELECT * FROM product_offers WHERE id = ?'
      ).get(res.data.id)

      expect(offers).not.toBeUndefined()
      expect(offers.discount_type).toBe('percentage')
      expect(offers.discount_value).toBe(20)
      expect(offers.is_active).toBe(1)
    })

    it('should update an existing offer', async () => {
      const { registerProductHandlers } = await import('../../../src/main/ipc/productHandlers.js')
      registerProductHandlers()

      // Crea una oferta primero
      const now = new Date().toISOString()
      const future = new Date(Date.now() + 86400000).toISOString()
      databaseManager.getDb().prepare(
        `INSERT INTO product_offers (id, product_id, discount_type, discount_value, start_date, end_date, is_active)
         VALUES (1, 'p1', 'percentage', 10, ?, ?, 1)`
      ).run(now, future)

      // Actualiza la oferta
      const res = await window.api.saveOffer({
        id: 1,
        product_id: 'p1',
        discount_type: 'fixed',
        discount_value: 15,
        start_date: now,
        end_date: future,
        is_active: 1
      })

      expect(res.success).toBe(true)

      // Verifica la actualización
      const offer = databaseManager.getDb().prepare(
        'SELECT * FROM product_offers WHERE id = 1'
      ).get()

      expect(offer.discount_type).toBe('fixed')
      expect(offer.discount_value).toBe(15)
    })

    it('should reject offer with invalid discount_type', async () => {
      const { registerProductHandlers } = await import('../../../src/main/ipc/productHandlers.js')
      registerProductHandlers()

      const now = new Date().toISOString()
      const future = new Date(Date.now() + 86400000).toISOString()

      const res = await window.api.saveOffer({
        product_id: 'p1',
        discount_type: 'invalid',
        discount_value: 20,
        start_date: now,
        end_date: future
      })

      expect(res.success).toBe(false)
      expect(res.error).toContain('percentage')
    })

    it('should reject offer with percentage > 100', async () => {
      const { registerProductHandlers } = await import('../../../src/main/ipc/productHandlers.js')
      registerProductHandlers()

      const now = new Date().toISOString()
      const future = new Date(Date.now() + 86400000).toISOString()

      const res = await window.api.saveOffer({
        product_id: 'p1',
        discount_type: 'percentage',
        discount_value: 150,
        start_date: now,
        end_date: future
      })

      expect(res.success).toBe(false)
      expect(res.error).toContain('100%')
    })

    it('should reject offer with end_date before start_date', async () => {
      const { registerProductHandlers } = await import('../../../src/main/ipc/productHandlers.js')
      registerProductHandlers()

      const past = new Date(Date.now() - 86400000).toISOString()
      const earlier = new Date(Date.now() - 172800000).toISOString()

      const res = await window.api.saveOffer({
        product_id: 'p1',
        discount_type: 'percentage',
        discount_value: 20,
        start_date: past,
        end_date: earlier
      })

      expect(res.success).toBe(false)
      expect(res.error).toContain('inicio')
    })

    it('should reject offer for non-existent product', async () => {
      const { registerProductHandlers } = await import('../../../src/main/ipc/productHandlers.js')
      registerProductHandlers()

      const now = new Date().toISOString()
      const future = new Date(Date.now() + 86400000).toISOString()

      const res = await window.api.saveOffer({
        product_id: 'non-existent',
        discount_type: 'percentage',
        discount_value: 20,
        start_date: now,
        end_date: future
      })

      expect(res.success).toBe(false)
      expect(res.error).toContain('no existe')
    })
  })

  describe('getOffersByProduct', () => {
    it('should return all offers for a product', async () => {
      const { registerProductHandlers } = await import('../../../src/main/ipc/productHandlers.js')
      registerProductHandlers()

      const now = new Date().toISOString()
      const future = new Date(Date.now() + 86400000).toISOString()

      // Crea múltiples ofertas
      databaseManager.getDb().prepare(
        `INSERT INTO product_offers (id, product_id, discount_type, discount_value, start_date, end_date, is_active)
         VALUES (1, 'p1', 'percentage', 10, ?, ?, 1)`
      ).run(now, future)

      databaseManager.getDb().prepare(
        `INSERT INTO product_offers (id, product_id, discount_type, discount_value, start_date, end_date, is_active)
         VALUES (2, 'p1', 'fixed', 5, ?, ?, 1)`
      ).run(now, future)

      const res = await window.api.getOffersByProduct({ product_id: 'p1' })

      expect(res.success).toBe(true)
      expect(res.data.length).toBe(2)
    })

    it('should return empty array for product with no offers', async () => {
      const { registerProductHandlers } = await import('../../../src/main/ipc/productHandlers.js')
      registerProductHandlers()

      const res = await window.api.getOffersByProduct({ product_id: 'p1' })

      expect(res.success).toBe(true)
      expect(res.data).toEqual([])
    })
  })

  describe('deleteOffer', () => {
    it('should delete an offer', async () => {
      const { registerProductHandlers } = await import('../../../src/main/ipc/productHandlers.js')
      registerProductHandlers()

      const now = new Date().toISOString()
      const future = new Date(Date.now() + 86400000).toISOString()

      // Crea una oferta
      databaseManager.getDb().prepare(
        `INSERT INTO product_offers (id, product_id, discount_type, discount_value, start_date, end_date, is_active)
         VALUES (1, 'p1', 'percentage', 20, ?, ?, 1)`
      ).run(now, future)

      const res = await window.api.deleteOffer({ id: 1 })

      expect(res.success).toBe(true)

      // Verifica que fue eliminada
      const offer = databaseManager.getDb().prepare(
        'SELECT * FROM product_offers WHERE id = 1'
      ).get()

      expect(offer).toBeUndefined()
    })

    it('should return error for non-existent offer', async () => {
      const { registerProductHandlers } = await import('../../../src/main/ipc/productHandlers.js')
      registerProductHandlers()

      const res = await window.api.deleteOffer({ id: 999 })

      expect(res.success).toBe(false)
      expect(res.error).toContain('no existe')
    })
  })

  describe('toggleOffer', () => {
    it('should deactivate an active offer', async () => {
      const { registerProductHandlers } = await import('../../../src/main/ipc/productHandlers.js')
      registerProductHandlers()

      const now = new Date().toISOString()
      const future = new Date(Date.now() + 86400000).toISOString()

      // Crea una oferta activa
      databaseManager.getDb().prepare(
        `INSERT INTO product_offers (id, product_id, discount_type, discount_value, start_date, end_date, is_active)
         VALUES (1, 'p1', 'percentage', 20, ?, ?, 1)`
      ).run(now, future)

      const res = await window.api.toggleOffer({ id: 1, is_active: 0 })

      expect(res.success).toBe(true)

      const offer = databaseManager.getDb().prepare(
        'SELECT is_active FROM product_offers WHERE id = 1'
      ).get()

      expect(offer.is_active).toBe(0)
    })

    it('should activate an inactive offer', async () => {
      const { registerProductHandlers } = await import('../../../src/main/ipc/productHandlers.js')
      registerProductHandlers()

      const now = new Date().toISOString()
      const future = new Date(Date.now() + 86400000).toISOString()

      // Crea una oferta inactiva
      databaseManager.getDb().prepare(
        `INSERT INTO product_offers (id, product_id, discount_type, discount_value, start_date, end_date, is_active)
         VALUES (1, 'p1', 'percentage', 20, ?, ?, 0)`
      ).run(now, future)

      const res = await window.api.toggleOffer({ id: 1, is_active: 1 })

      expect(res.success).toBe(true)

      const offer = databaseManager.getDb().prepare(
        'SELECT is_active FROM product_offers WHERE id = 1'
      ).get()

      expect(offer.is_active).toBe(1)
    })
  })
})