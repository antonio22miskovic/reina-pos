/**
 * @vitest-environment jsdom
 *
 * Tests del flujo de pago en PaymentModal.
 * Verifica que la impresión térmica automática se dispare tras una venta exitosa.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import PaymentModal from '../../../../src/renderer/src/components/pos/PaymentModal'

const MOCK_SALE_ID = 'sale-test-001'
const MOCK_RECEIPT_DATA = {
  sale: {
    id: MOCK_SALE_ID,
    invoice_number: 1,
    total_usd: 25.5,
    total_bs: 1193.4,
    exchange_rate: 46.8,
    created_at: '2026-06-05T14:30:00.000Z',
    cashier_name: 'Admin',
    customer_name: null,
    customer_tax_id: null
  },
  items: [
    { product_name: 'Arroz', quantity: 2, unit_type: 'unit', price_usd: 5.0, total_usd: 10.0 }
  ],
  payments: [
    { method: 'CASH_USD', amount_usd: 25.5, amount_bs: 0, reference_code: null }
  ]
}

function findCashUsdInput() {
  // El input de Efectivo USD está dentro de un contenedor que tiene el texto "Efectivo USD"
  const containers = document.querySelectorAll('.flex.items-center.gap-2')
  for (const container of containers) {
    if (container.textContent.includes('Efectivo USD')) {
      const input = container.querySelector('input')
      if (input) return input
    }
  }
  return null
}

beforeEach(() => {
  global.window = global.window || {}
  global.window.api = {
    processSale:    vi.fn().mockResolvedValue({ success: true, data: { saleId: MOCK_SALE_ID } }),
    getSaleDetails: vi.fn().mockResolvedValue({ success: true, data: MOCK_RECEIPT_DATA }),
    printReceipt:   vi.fn().mockResolvedValue({ success: true }),
    getBusinessInfo: vi.fn().mockResolvedValue({
      success: true,
      data: {
        business_name: 'Test Business',
        rif: 'J-123456780',
        business_address: 'Av Test',
        business_phone: '0212-5555555'
      }
    })
  }
})

afterEach(() => {
  vi.clearAllMocks()
})

describe('PaymentModal — auto-impresión térmica', () => {
  async function renderAndPay() {
    const onSuccess = vi.fn()
    const onClose = vi.fn()

    render(
      <PaymentModal
        subtotalUsd={25.5}
        subtotalVes={1193.4}
        exchangeRate={46.8}
        shiftId="shift-001"
        userId="user-001"
        cart={[
          { id: 'prod-1', name: 'Arroz', price_usd: 5.0, quantity: 2, unit_type: 'unit' },
          { id: 'prod-2', name: 'Harina', price_usd: 2.5, quantity: 3, unit_type: 'unit' }
        ]}
        onSuccess={onSuccess}
        onClose={onClose}
      />
    )

    // Esperar que se cargue businessInfo
    await waitFor(() => {
      expect(global.window.api.getBusinessInfo).toHaveBeenCalled()
    })

    // Llenar efectivo USD con el monto exacto para que isPaidWithCredit = true
    const cashUsdEl = findCashUsdInput()
    expect(cashUsdEl).not.toBeNull()

    fireEvent.change(cashUsdEl, { target: { value: '25.50' } })
    fireEvent.blur(cashUsdEl)

    return { onSuccess, onClose }
  }

  it('llama printReceipt con el saleId correcto tras processSale exitoso', async () => {
    const { onSuccess } = await renderAndPay()

    // Verificar que el botón Confirmar está habilitado
    await waitFor(() => {
      const confirmBtn = screen.getByText('Confirmar Venta (Enter)')
      expect(confirmBtn).not.toBeDisabled()
    })

    fireEvent.click(screen.getByText('Confirmar Venta (Enter)'))

    await waitFor(() => {
      expect(global.window.api.processSale).toHaveBeenCalled()
    })

    await waitFor(() => {
      expect(global.window.api.printReceipt).toHaveBeenCalledWith({ saleId: MOCK_SALE_ID })
    }, { timeout: 3000 })
  })

  it('llama printReceipt solo UNA vez por venta exitosa', async () => {
    await renderAndPay()

    await waitFor(() => {
      expect(screen.getByText('Confirmar Venta (Enter)')).not.toBeDisabled()
    })

    fireEvent.click(screen.getByText('Confirmar Venta (Enter)'))

    await waitFor(() => {
      expect(global.window.api.printReceipt).toHaveBeenCalledTimes(1)
    }, { timeout: 3000 })
  })

  it('no llama printReceipt si processSale falla', async () => {
    global.window.api.processSale = vi.fn().mockResolvedValue({
      success: false,
      error: 'Error de inventario'
    })

    await renderAndPay()

    await waitFor(() => {
      expect(screen.getByText('Confirmar Venta (Enter)')).not.toBeDisabled()
    })

    fireEvent.click(screen.getByText('Confirmar Venta (Enter)'))

    await waitFor(() => {
      expect(screen.getByText('Error de inventario')).toBeTruthy()
    })

    expect(global.window.api.printReceipt).not.toHaveBeenCalled()
  })

  it('no llama printReceipt si getSaleDetails falla', async () => {
    global.window.api.getSaleDetails = vi.fn().mockResolvedValue({
      success: false,
      error: 'Venta no encontrada'
    })

    await renderAndPay()

    await waitFor(() => {
      expect(screen.getByText('Confirmar Venta (Enter)')).not.toBeDisabled()
    })

    fireEvent.click(screen.getByText('Confirmar Venta (Enter)'))

    await waitFor(() => {
      expect(global.window.api.printReceipt).not.toHaveBeenCalled()
    })
  })

  it('no se bloquea si printReceipt lanza error (fire-and-forget)', async () => {
    global.window.api.printReceipt = vi.fn().mockRejectedValue(new Error('Timeout'))

    await renderAndPay()

    await waitFor(() => {
      expect(screen.getByText('Confirmar Venta (Enter)')).not.toBeDisabled()
    })

    fireEvent.click(screen.getByText('Confirmar Venta (Enter)'))

    await waitFor(() => {
      expect(screen.getByText('✓ Venta Procesada')).toBeTruthy()
    }, { timeout: 3000 })
  })
})
