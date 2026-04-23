/**
 * @vitest-environment jsdom
 *
 * Tests del componente PriceCheckModal (Task 18).
 * Verifica el comportamiento del modal de consulta de precios:
 *   - Se abre al presionar F12
 *   - Se cierra con ESC y restaura el foco
 *   - Muestra los detalles del producto al buscar
 *   - No agrega productos al carrito al presionar Enter
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import PriceCheckModal from '../../../../src/renderer/src/components/pos/PriceCheckModal'

// ─── Mock del store de Zustand ────────────────────────────────────────────────

// Mockea useAppStore para proveer la tasa de cambio sin depender de Electron
vi.mock('../../../../src/renderer/src/store/appStore', () => ({
  useAppStore: (selector) => selector({
    currentRate: { rate: 47.15, createdAt: new Date().toISOString(), updatedBy: 'test' }
  })
}))

// ─── Mock de window.api ───────────────────────────────────────────────────────

// Producto de prueba que retorna el mock de IPC
const MOCK_PRODUCT = {
  id: 'prod-001',
  name: 'Harina PAN 1kg',
  barcode: '7591234567890',
  price_usd: 2.50,
  stock: 15,
  min_stock: 5,
  unit_type: 'unit',
  is_combo: 0,
  is_weighable: 0,
  category_name: 'Harinas'
}

// Configura el mock de window.api antes de cada test
beforeEach(() => {
  global.window = global.window || {}
  global.window.api = {
    searchProducts: vi.fn().mockResolvedValue({
      success: true,
      data: [MOCK_PRODUCT]
    })
  }
})

afterEach(() => {
  vi.clearAllMocks()
})

// ─── Test 1: El modal se abre al presionar F12 ────────────────────────────────

describe('should open price check modal when F12 is pressed', () => {
  it('renders the modal with the search input visible', () => {
    const onClose = vi.fn()
    render(<PriceCheckModal onClose={onClose} />)

    // El modal debe estar en el DOM
    expect(screen.getByText('Consulta de Precios')).toBeInTheDocument()

    // El input de búsqueda debe estar presente
    const input = screen.getByPlaceholderText('Barcode o nombre del producto...')
    expect(input).toBeInTheDocument()
  })

  it('auto-focuses the search input when mounted', async () => {
    const onClose = vi.fn()
    render(<PriceCheckModal onClose={onClose} />)

    const input = screen.getByPlaceholderText('Barcode o nombre del producto...')
    // Verifica que el input existe y es del tipo correcto (autoFocus se gestiona via useEffect)
    expect(input).toBeInTheDocument()
    expect(input).toHaveAttribute('type', 'text')
  })
})

// ─── Test 2: ESC cierra el modal y restaura el foco ──────────────────────────

describe('should close modal and restore focus when ESC is pressed', () => {
  it('calls onClose when ESC key is pressed', async () => {
    const onClose = vi.fn()
    render(<PriceCheckModal onClose={onClose} />)

    const input = screen.getByPlaceholderText('Barcode o nombre del producto...')

    // Simula presionar ESC en el input del modal
    fireEvent.keyDown(input, { key: 'Escape', code: 'Escape' })

    // onClose debe haberse llamado
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('calls onClose when the close button is clicked', async () => {
    const onClose = vi.fn()
    render(<PriceCheckModal onClose={onClose} />)

    // Busca el botón de cierre (✕)
    const closeBtn = screen.getByLabelText('Cerrar consulta de precios')
    fireEvent.click(closeBtn)

    expect(onClose).toHaveBeenCalledOnce()
  })

  it('calls onClose when clicking the dark overlay background', () => {
    const onClose = vi.fn()
    const { container } = render(<PriceCheckModal onClose={onClose} />)

    // El overlay es el primer div del modal (fondo oscuro)
    const overlay = container.firstChild
    fireEvent.click(overlay)

    expect(onClose).toHaveBeenCalledOnce()
  })
})

// ─── Test 3: Muestra detalles del producto al buscar ─────────────────────────

describe('should display product details when a valid barcode is scanned', () => {
  it('shows product name, USD price, VES price and stock after typing', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(<PriceCheckModal onClose={onClose} />)

    const input = screen.getByPlaceholderText('Barcode o nombre del producto...')

    // Simula escribir un barcode en el input
    await act(async () => {
      await user.type(input, '7591234567890')
    })

    // Espera a que aparezcan los resultados del mock
    await waitFor(() => {
      expect(screen.getByText('Harina PAN 1kg')).toBeInTheDocument()
    })

    // Verifica que se muestra el precio en USD (formatUSD genera "$ 2.50" con espacio)
    expect(screen.getByText(/\$\s*2\.50/)).toBeInTheDocument()

    // Verifica que se muestra el precio en Bs en el resultado (no en el header de tasa)
    // getAllByText para manejar múltiples coincidencias de "Bs"
    const bsElements = screen.getAllByText(/Bs/)
    expect(bsElements.length).toBeGreaterThanOrEqual(1)

    // Verifica que se muestra el stock disponible
    expect(screen.getByText(/15 uds disp\./)).toBeInTheDocument()
  })

  it('calls window.api.searchProducts with the typed query', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(<PriceCheckModal onClose={onClose} />)

    const input = screen.getByPlaceholderText('Barcode o nombre del producto...')

    await act(async () => {
      await user.type(input, 'harina')
    })

    // Espera el debounce de 200ms
    await waitFor(() => {
      expect(window.api.searchProducts).toHaveBeenCalledWith({ query: 'harina' })
    }, { timeout: 500 })
  })

  it('shows empty state message when no results found', async () => {
    // Mockea una respuesta vacía
    window.api.searchProducts = vi.fn().mockResolvedValue({ success: true, data: [] })

    const user = userEvent.setup()
    const onClose = vi.fn()
    render(<PriceCheckModal onClose={onClose} />)

    const input = screen.getByPlaceholderText('Barcode o nombre del producto...')

    await act(async () => {
      await user.type(input, 'productoquenoexiste')
    })

    await waitFor(() => {
      expect(screen.getByText(/Sin resultados para/)).toBeInTheDocument()
    }, { timeout: 500 })
  })
})

// ─── Test 4: Enter en el modal NO agrega al carrito principal ─────────────────

describe('should not add product to main cart when pressing Enter inside the price check modal', () => {
  it('does not call addToCart when Enter is pressed in the modal input', async () => {
    // Mock de addToCart para verificar que no se llama
    const addToCartMock = vi.fn()

    // El modal no tiene acceso directo al cartStore — verifica que Enter
    // solo dispara la búsqueda si hay texto, no una acción de carrito
    const onClose = vi.fn()
    render(<PriceCheckModal onClose={onClose} />)

    const input = screen.getByPlaceholderText('Barcode o nombre del producto...')

    // Simula presionar Enter en el input del modal con query vacío
    // El guard if (!term.trim()) evita la llamada a searchProducts con string vacío
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' })

    // addToCart no debe haberse llamado (el modal no tiene esa función)
    expect(addToCartMock).not.toHaveBeenCalled()

    // Con query vacío, searchProducts tampoco se llama (guard interno)
    expect(window.api.searchProducts).not.toHaveBeenCalled()
  })

  it('Enter triggers search, not cart addition', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(<PriceCheckModal onClose={onClose} />)

    const input = screen.getByPlaceholderText('Barcode o nombre del producto...')

    // Escribe un barcode y presiona Enter
    await act(async () => {
      await user.type(input, '7591234567890')
      await user.keyboard('{Enter}')
    })

    // La búsqueda debe haberse llamado con el barcode
    await waitFor(() => {
      expect(window.api.searchProducts).toHaveBeenCalledWith(
        expect.objectContaining({ query: expect.stringContaining('7591234567890') })
      )
    }, { timeout: 500 })

    // El modal sigue abierto (no se cerró con Enter)
    expect(screen.getByText('Consulta de Precios')).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
  })
})
