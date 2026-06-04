import { create } from 'zustand'

// Task 24: Constantes de impuestos
const TAX_TYPES = {
  G: { name: 'General', percent: 16 },
  R: { name: 'Reducida', percent: 8 },
  E: { name: 'Exento', percent: 0 },
  A: { name: 'Adicional', percent: 31 }
}

const IGTF_RATE = 0.03 // 3%

/**
 * Task 30: Función helper para evitar errores de punto flotante
 * Redondea un valor monetario a 2 decimales
 * @param {number} value
 * @returns {number}
 */
export function roundMoney(value) {
  return Number(Math.round(value + 'e2') + 'e-2')
}

/**
 * Store del carrito de ventas del POS.
 * Gestiona los ítems del carrito y calcula los totales en tiempo real.
 * Task 24: Incluye cálculo de IVA y IGTF.
 * Task 30: Incluye corrección de punto flotante para ventas fraccionadas.
 */
export const useCartStore = create((set, get) => ({
  // Array de ítems en el carrito
  // Cada ítem: { id, name, price_usd, quantity, is_combo, barcode, unit_type, tax_type, tax_amount, etc }
  cart: [],

  /**
   * Agrega un producto al carrito.
   * Si ya existe, incrementa la cantidad en 1.
   * @param {{ id, name, price_usd, quantity?, is_combo, barcode, unit_type }} product
   */
  addToCart: (product) => {
    set((state) => {
      const existing = state.cart.find((item) => item.id === product.id)
      if (existing) {
        // Producto ya en carrito: suma +1
        return {
          cart: state.cart.map((item) =>
            item.id === product.id
              ? { ...item, quantity: item.quantity + (product.quantity ?? 1) }
              : item
          )
        }
      }
      // Producto nuevo: agrega al carrito
      return {
        cart: [...state.cart, { ...product, quantity: product.quantity ?? 1 }]
      }
    })
  },

  /**
   * Actualiza la cantidad de un ítem específico.
   * Si la cantidad llega a 0 o menos, elimina el ítem.
   * @param {string} productId
   * @param {number} quantity
   */
  updateQuantity: (productId, quantity) => {
    if (quantity <= 0) {
      get().removeFromCart(productId)
      return
    }
    set((state) => ({
      cart: state.cart.map((item) => (item.id === productId ? { ...item, quantity } : item))
    }))
  },

  /**
   * Elimina un ítem del carrito por su id.
   * @param {string} productId
   */
  removeFromCart: (productId) => {
    set((state) => ({
      cart: state.cart.filter((item) => item.id !== productId)
    }))
  },

  /**
   * Vacía el carrito completamente.
   */
  clearCart: () => set({ cart: [] }),

  // ─── Selectores derivados ─────────────────────────────────────────────────

  /**
   * Calcula el subtotal en USD sumando price_usd × quantity de cada ítem.
   * Si el producto tiene oferta activa, usa final_price.
   * Task 30: Usa roundMoney para evitar errores de punto flotante.
   * @returns {number} Subtotal redondeado a 2 decimales.
   */
  subtotalUsd: () => {
    const cart = get().cart
    const total = cart.reduce((sum, item) => {
      const price = item.has_active_offer && item.final_price ? item.final_price : item.price_usd
      // Task 30: Aplicar roundMoney a cada multiplicación
      return sum + roundMoney(price * item.quantity)
    }, 0)
    return roundMoney(total)
  },

  /**
   * Task 24: Calcula el IVA total del carrito.
   * Task 30: Usa roundMoney para evitar errores de punto flotante.
   * @returns {number} Monto total de IVA en USD.
   */
  totalTaxUsd: () => {
    const cart = get().cart
    const total = cart.reduce((sum, item) => {
      const price = item.has_active_offer && item.final_price ? item.final_price : item.price_usd
      const taxPercent = item.tax_percent ?? TAX_TYPES[item.tax_type || 'G']?.percent ?? 16
      const taxAmount = price * (taxPercent / 100)
      // Task 30: Aplicar roundMoney a cada cálculo de impuesto
      return sum + roundMoney(taxAmount * item.quantity)
    }, 0)
    return roundMoney(total)
  },

  /**
   * Task 24: Calcula el total con IVA (subtotal + IVA).
   * Task 30: Usa roundMoney para evitar errores de punto flotante.
   * @returns {number} Total con impuestos en USD.
   */
  totalWithTaxUsd: () => {
    return roundMoney(get().subtotalUsd() + get().totalTaxUsd())
  },

  /**
   * Calcula el subtotal en Bs usando la tasa de cambio provista.
   * Si el producto tiene oferta activa, usa final_price.
   * Task 30: Usa roundMoney para evitar errores de punto flotante.
   * @param {number} exchangeRate - Tasa BCV activa.
   * @returns {number} Subtotal en Bs redondeado a 2 decimales.
   */
  subtotalVes: (exchangeRate) => {
    const cart = get().cart
    const totalUsd = cart.reduce((sum, item) => {
      const price = item.has_active_offer && item.final_price ? item.final_price : item.price_usd
      // Task 30: Aplicar roundMoney a cada multiplicación
      return sum + roundMoney(price * item.quantity)
    }, 0)
    return roundMoney(totalUsd * exchangeRate)
  },

  /**
   * Retorna el número total de ítems en el carrito (suma de cantidades).
   * @returns {number}
   */
  get itemCount() {
    return get().cart.reduce((sum, item) => sum + item.quantity, 0)
  },

  // Task 24: Utilidades de impuestos exportadas para uso en PaymentModal
  calculateIGTF: (amount) => {
    if (!amount || amount <= 0) return 0
    return Math.round(amount * IGTF_RATE * 100) / 100
  }
}))
