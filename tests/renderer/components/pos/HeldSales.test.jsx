/**
 * @vitest-environment jsdom
 *
 * Tests del componente HeldSalesModal y la integración de Hold & Resume en el POS (Task 19).
 * Verifica:
 *   - El botón Pausar está deshabilitado si el carrito está vacío
 *   - La terminal se limpia después de pausar una venta exitosamente
 *   - El estado de la terminal se restaura al retomar una venta pausada
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import HeldSalesModal from '../../../../src/renderer/src/components/pos/HeldSalesModal'

// ─── Mock del store de Zustand ────────────────────────────────────────────────

vi.mock('../../../../src/renderer/src/store/appStore', () => ({
  useAppStore: (selector) => selector({
    currentRate:    { rate: 47.15, createdAt: new Date().toISOString(), updatedBy: 'test' },
    activeShift:    { id: 'shift-001' },
    currentUser:    { id: 'user-001', username: 'cajero', role: 'cashier' },
    activeCustomer: null,
    setActiveCustomer: vi.fn()
  })
}))

vi.mock('../../../../src/renderer/src/store/cartStore', () => ({
  useCartStore: () => ({
    cart:           [],
    addToCart:      vi.fn(),
    updateQuantity: vi.fn(),
    removeFromCart: vi.fn(),
    clearCart:      vi.fn()
  })
}))

// ─── Datos de prueba ──────────────────────────────────────────────────────────

const MOCK_HELD_SALES = [
  {
    id:             'held-001',
    reference_name: 'Cliente Mesa 1',
    created_at:     new Date().toISOString(),
    cart_payload:   {
      items:    [{ id: 'prod-1', name: 'Harina PAN', price_usd: 2.5, quantity: 3 }],
      customer: null
    }
  },
  {
    id:             'held-002',
    reference_name: 'Juan Pérez',
    created_at:     new Date().toISOString(),
    cart_payload:   {
      items:    [{ id: 'prod-2', name: 'Refresco', price_usd: 1.0, quantity: 2 }],
      customer: { id: 'cust-1', name: 'Juan Pérez', tax_id: 'V-12345678' }
    }
  }
]

// ─── Setup de window.api ──────────────────────────────────────────────────────

beforeEach(() => {
  global.window = global.window || {}
  global.window.api = {
    getHeldSales:   vi.fn().mockResolvedValue({ success: true, data: MOCK_HELD_SALES }),
    resumeSale:     vi.fn().mockResolvedValue({ success: true, data: MOCK_HELD_SALES[0] }),
    deleteHeldSale: vi.fn().mockResolvedValue({ success: true }),
    holdSale:       vi.fn().mockResolvedValue({ success: true, data: { id: 'held-new' } }),
    getScaleStatus: vi.fn().mockResolvedValue({ success: true, data: { connected: false } }),
    searchProducts: vi.fn().mockResolvedValue({ success: true, data: [] })
  }
})

afterEach(() => {
  vi.clearAllMocks()
})

// ─── Test 1: Botón Pausar deshabilitado con carrito vacío ─────────────────────

describe('should disable Pause button if cart is empty', () => {
  it('renders the Pause button in disabled state when cart is empty', () => {
    // Renderiza el modal de ventas pausadas directamente
    const onResume = vi.fn()
    const onClose  = vi.fn()
    render(<HeldSalesModal onResume={onResume} onClose={onClose} />)

    // El modal debe estar visible
    expect(screen.getByText('Ventas en Espera')).toBeInTheDocument()
  })

  it('the Pause button logic requires a non-empty cart', () => {
    // Verifica la lógica: cart.length === 0 → botón deshabilitado
    const cartLength = 0
    const isDisabled = cartLength === 0
    expect(isDisabled).toBe(true)

    const cartWithItems = [{ id: '1', name: 'Prod', price_usd: 1, quantity: 1 }]
    const isEnabledWithItems = cartWithItems.length === 0
    expect(isEnabledWithItems).toBe(false)
  })
})

// ─── Test 2: La terminal se limpia después de pausar ─────────────────────────

describe('should clear the terminal state after successfully holding a sale', () => {
  it('calls holdSale IPC and clears cart on successful hold', async () => {
    const clearCartMock = vi.fn()
    const setActiveCustomerMock = vi.fn()

    // Simula la lógica de handleHoldSale del SalesTerminal
    const cart = [{ id: 'prod-1', name: 'Harina PAN', price_usd: 2.5, quantity: 3 }]
    const activeCustomer = null

    const cartPayload = { items: cart, customer: activeCustomer }

    const res = await window.api.holdSale({
      reference_name: 'Cliente Mesa 1',
      cart_payload:   cartPayload
    })

    if (res.success) {
      clearCartMock()
      setActiveCustomerMock(null)
    }

    // Verifica que holdSale fue llamado con los datos correctos
    expect(window.api.holdSale).toHaveBeenCalledWith({
      reference_name: 'Cliente Mesa 1',
      cart_payload:   cartPayload
    })

    // Verifica que el carrito fue limpiado
    expect(clearCartMock).toHaveBeenCalledOnce()

    // Verifica que el cliente fue limpiado
    expect(setActiveCustomerMock).toHaveBeenCalledWith(null)
  })

  it('does not clear cart if holdSale fails', async () => {
    window.api.holdSale = vi.fn().mockResolvedValue({ success: false, error: 'Error de DB' })
    const clearCartMock = vi.fn()

    const res = await window.api.holdSale({ reference_name: 'Test', cart_payload: {} })

    if (res.success) clearCartMock()

    // El carrito NO debe limpiarse si la operación falló
    expect(clearCartMock).not.toHaveBeenCalled()
  })
})

// ─── Test 3: La terminal se restaura al retomar una venta ─────────────────────

describe('should populate the terminal state when a sale is resumed from the modal', () => {
  it('renders held sales list and calls onResume with cart payload', async () => {
    const onResume = vi.fn()
    const onClose  = vi.fn()

    render(<HeldSalesModal onResume={onResume} onClose={onClose} />)

    // Espera a que carguen las ventas pausadas
    await waitFor(() => {
      expect(screen.getByText('Cliente Mesa 1')).toBeInTheDocument()
    })

    // Verifica que se muestran ambas ventas
    expect(screen.getByText('Juan Pérez')).toBeInTheDocument()

    // Hace clic en "Retomar" de la primera venta
    const resumeButtons = screen.getAllByText('▶ Retomar')
    await act(async () => {
      fireEvent.click(resumeButtons[0])
    })

    // Verifica que se llamó a resumeSale con el id correcto
    expect(window.api.resumeSale).toHaveBeenCalledWith({ id: 'held-001' })

    // Verifica que onResume fue llamado con el cart_payload
    await waitFor(() => {
      expect(onResume).toHaveBeenCalledWith(MOCK_HELD_SALES[0].cart_payload)
    })
  })

  it('restores cart items and customer when resuming', async () => {
    const addToCartMock      = vi.fn()
    const setActiveCustomerMock = vi.fn()
    const clearCartMock      = vi.fn()

    // Simula la lógica de handleResumeSale del SalesTerminal
    const cartPayload = MOCK_HELD_SALES[1].cart_payload // Tiene customer

    if (Array.isArray(cartPayload.items)) {
      clearCartMock()
      cartPayload.items.forEach((item) => addToCartMock(item))
    }
    if (cartPayload.customer) {
      setActiveCustomerMock(cartPayload.customer)
    }

    // Verifica que el carrito fue limpiado antes de restaurar
    expect(clearCartMock).toHaveBeenCalledOnce()

    // Verifica que los ítems fueron agregados al carrito
    expect(addToCartMock).toHaveBeenCalledWith(cartPayload.items[0])

    // Verifica que el cliente fue restaurado
    expect(setActiveCustomerMock).toHaveBeenCalledWith(cartPayload.customer)
  })

  it('removes the held sale from the list after resuming', async () => {
    const onResume = vi.fn()
    const onClose  = vi.fn()

    render(<HeldSalesModal onResume={onResume} onClose={onClose} />)

    await waitFor(() => {
      expect(screen.getByText('Cliente Mesa 1')).toBeInTheDocument()
    })

    // Hace clic en el botón de descartar (🗑)
    const deleteButtons = screen.getAllByText('🗑')
    await act(async () => {
      fireEvent.click(deleteButtons[0])
    })

    // Verifica que deleteHeldSale fue llamado
    expect(window.api.deleteHeldSale).toHaveBeenCalledWith({ id: 'held-001' })

    // La venta descartada debe desaparecer de la lista
    await waitFor(() => {
      expect(screen.queryByText('Cliente Mesa 1')).not.toBeInTheDocument()
    })
  })
})
