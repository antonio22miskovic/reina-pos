import { create } from 'zustand'

/**
 * Store del carrito de ventas del POS.
 * Gestiona los ítems del carrito y calcula los totales en tiempo real.
 */
export const useCartStore = create((set, get) => ({
  // Array de ítems en el carrito
  // Cada ítem: { id, name, price_usd, quantity, is_combo, barcode, unit_type }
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
   * @returns {number} Subtotal redondeado a 2 decimales.
   */
  get subtotalUsd() {
    const cart = get().cart
    const total = cart.reduce((sum, item) => {
      const price = item.has_active_offer && item.final_price ? item.final_price : item.price_usd
      return sum + price * item.quantity
    }, 0)
    return Math.round(total * 100) / 100
  },

  /**
   * Calcula el subtotal en Bs usando la tasa de cambio provista.
   * Si el producto tiene oferta activa, usa final_price.
   * @param {number} exchangeRate - Tasa BCV activa.
   * @returns {number} Subtotal en Bs redondeado a 2 decimales.
   */
  subtotalVes: (exchangeRate) => {
    const cart = get().cart
    const totalUsd = cart.reduce((sum, item) => {
      const price = item.has_active_offer && item.final_price ? item.final_price : item.price_usd
      return sum + price * item.quantity
    }, 0)
    return Math.round(totalUsd * exchangeRate * 100) / 100
  },

  /**
   * Retorna el número total de ítems en el carrito (suma de cantidades).
   * @returns {number}
   */
  get itemCount() {
    return get().cart.reduce((sum, item) => sum + item.quantity, 0)
  }
}))
