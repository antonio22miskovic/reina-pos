/**
 * @vitest-environment jsdom
 *
 * Tests del componente PrinterConfig dentro de SettingsView.
 * Verifica la configuración de la impresora térmica ESC/POS:
 *   - Renderizado del toggle, IP, puerto
 *   - Llamada a setPrinterConfig al guardar
 *   - Llamada a testPrinter al hacer clic en Probar
 *   - Mensajes de error/éxito en la UI
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import SettingsView from '../../../../src/renderer/src/components/admin/SettingsView'

const MOCK_PRINTER_CONFIG = {
  success: true,
  data: { enabled: false, ip: '', port: 9100, paperWidth: 42, encoding: 'CP850', cutType: 'standard' }
}

const MOCK_BIZ_INFO = {
  success: true,
  data: {
    business_name: 'Test Business',
    rif: 'J-123456780',
    business_address: 'Av Test',
    business_phone: '0212-5555555',
    invoice_type: 'simplified',
    next_invoice_number: 5
  }
}

beforeEach(() => {
  global.window = global.window || {}
  global.window.api = {
    getPrinterConfig:   vi.fn().mockResolvedValue(MOCK_PRINTER_CONFIG),
    setPrinterConfig:   vi.fn().mockResolvedValue({ success: true }),
    testPrinter:        vi.fn().mockResolvedValue({ success: true }),
    checkPrinterConnection: vi.fn().mockResolvedValue({ success: false }),
    getBusinessInfo:    vi.fn().mockResolvedValue(MOCK_BIZ_INFO),
    updateBusinessInfo: vi.fn().mockResolvedValue({ success: true }),
    getSerialPorts:     vi.fn().mockResolvedValue({ success: true, data: [] }),
    connectScale:       vi.fn().mockResolvedValue({ success: true }),
    disconnectScale:    vi.fn().mockResolvedValue({ success: true }),
    getScaleStatus:     vi.fn().mockResolvedValue({ success: true, data: { connected: false } }),
    onWeightUpdate:     vi.fn().mockReturnValue(() => {}),
    onScaleError:       vi.fn().mockReturnValue(() => {})
  }
})

afterEach(() => {
  vi.clearAllMocks()
})

async function switchToHardwareTab() {
  render(<SettingsView />)
  // Esperar a que BusinessTab cargue sus datos (getBusinessInfo)
  await waitFor(() => {
    expect(global.window.api.getBusinessInfo).toHaveBeenCalled()
  })
  // Cambiar a la pestaña Hardware (eso activa PrinterConfig → getPrinterConfig)
  const hardwareBtn = screen.getByText('⚖️ Hardware')
  fireEvent.click(hardwareBtn)
  await waitFor(() => {
    expect(global.window.api.getPrinterConfig).toHaveBeenCalled()
  })
}

describe('PrinterConfig — renderizado inicial', () => {
  it('muestra el título Impresora Térmica', async () => {
    await switchToHardwareTab()
    expect(screen.getByText('🖨️ Impresora Térmica')).toBeTruthy()
  })

  it('muestra "Impresora desactivada" cuando enabled=false', async () => {
    await switchToHardwareTab()
    expect(screen.getByText('Impresora desactivada')).toBeTruthy()
  })

  it('muestra el input de IP', async () => {
    await switchToHardwareTab()
    const ipInput = screen.getByPlaceholderText('192.168.1.100')
    expect(ipInput).toBeTruthy()
  })

  it('muestra el input de puerto', async () => {
    await switchToHardwareTab()
    const portInput = screen.getByPlaceholderText('9100')
    expect(portInput).toBeTruthy()
  })

  it('muestra el botón Guardar', async () => {
    await switchToHardwareTab()
    expect(screen.getByText('💾 Guardar')).toBeTruthy()
  })

  it('muestra el botón Probar impresión', async () => {
    await switchToHardwareTab()
    expect(screen.getByText('🖨️ Probar impresión')).toBeTruthy()
  })
})

describe('PrinterConfig — interacciones', () => {
  it('llama setPrinterConfig al hacer clic en Guardar', async () => {
    await switchToHardwareTab()
    const saveBtn = screen.getByText('💾 Guardar')
    fireEvent.click(saveBtn)
    await waitFor(() => {
      expect(global.window.api.setPrinterConfig).toHaveBeenCalledWith({
        enabled: false,
        ip: '',
        port: 9100,
        paperWidth: 42,
        encoding: 'CP850',
        cutType: 'standard'
      })
    })
  })

  it('llama setPrinterConfig con la IP ingresada', async () => {
    await switchToHardwareTab()
    const ipInput = screen.getByPlaceholderText('192.168.1.100')
    fireEvent.change(ipInput, { target: { value: '10.0.0.50' } })
    const saveBtn = screen.getByText('💾 Guardar')
    fireEvent.click(saveBtn)
    await waitFor(() => {
      expect(global.window.api.setPrinterConfig).toHaveBeenCalledWith({
        enabled: false,
        ip: '10.0.0.50',
        port: 9100,
        paperWidth: 42,
        encoding: 'CP850',
        cutType: 'standard'
      })
    })
  })

  it('cambia enabled a true al togglear el checkbox', async () => {
    global.window.api.getPrinterConfig = vi.fn().mockResolvedValue({
      success: true,
      data: { enabled: true, ip: '192.168.1.100', port: 9100 }
    })
    await switchToHardwareTab()
    expect(screen.getByText('Impresora activa')).toBeTruthy()
  })

  it('llama testPrinter al hacer clic en Probar impresión', async () => {
    global.window.api.getPrinterConfig = vi.fn().mockResolvedValue({
      success: true,
      data: { enabled: true, ip: '192.168.1.100', port: 9100 }
    })
    await switchToHardwareTab()
    const testBtn = screen.getByText('🖨️ Probar impresión')
    fireEvent.click(testBtn)
    await waitFor(() => {
      expect(global.window.api.testPrinter).toHaveBeenCalledWith({
        ip: '192.168.1.100',
        port: 9100
      })
    })
  })

  it('deshabilita Probar impresión si IP está vacía', async () => {
    await switchToHardwareTab()
    const testBtn = screen.getByText('🖨️ Probar impresión')
    expect(testBtn).toBeDisabled()
    expect(global.window.api.testPrinter).not.toHaveBeenCalled()
  })
})

describe('PrinterConfig — badge de conectividad', () => {
  it('muestra "Desconocido" cuando no hay IP configurada', async () => {
    await switchToHardwareTab()
    await waitFor(() => {
      expect(screen.getByText('Desconocido')).toBeTruthy()
    })
  })

  it('muestra "Sin conexión" cuando checkPrinterConnection falla', async () => {
    global.window.api.getPrinterConfig = vi.fn().mockResolvedValue({
      success: true,
      data: { enabled: true, ip: '192.168.1.100', port: 9100 }
    })
    global.window.api.checkPrinterConnection = vi.fn().mockResolvedValue({ success: false })
    await switchToHardwareTab()
    await waitFor(() => {
      expect(screen.getByText('Sin conexión')).toBeTruthy()
    })
  })

  it('muestra "Conectada" cuando checkPrinterConnection retorna éxito', async () => {
    global.window.api.getPrinterConfig = vi.fn().mockResolvedValue({
      success: true,
      data: { enabled: true, ip: '192.168.1.100', port: 9100 }
    })
    global.window.api.checkPrinterConnection = vi.fn().mockResolvedValue({ success: true })
    await switchToHardwareTab()
    await waitFor(() => {
      expect(screen.getByText('Conectada')).toBeTruthy()
    })
  })

  it('re-check después de guardar exitosamente', async () => {
    global.window.api.getPrinterConfig = vi.fn().mockResolvedValue({
      success: true,
      data: { enabled: true, ip: '192.168.1.100', port: 9100 }
    })
    global.window.api.checkPrinterConnection = vi.fn().mockResolvedValue({ success: true })
    await switchToHardwareTab()
    await waitFor(() => {
      expect(screen.getByText('Conectada')).toBeTruthy()
    })
    global.window.api.checkPrinterConnection.mockClear()
    const saveBtn = screen.getByText('💾 Guardar')
    fireEvent.click(saveBtn)
    await waitFor(() => {
      expect(global.window.api.checkPrinterConnection).toHaveBeenCalledWith({
        ip: '192.168.1.100',
        port: 9100
      })
    })
  })

  it('llama checkPrinterConnection cuando testPrinter falla', async () => {
    global.window.api.getPrinterConfig = vi.fn().mockResolvedValue({
      success: true,
      data: { enabled: true, ip: '192.168.1.100', port: 9100 }
    })
    global.window.api.checkPrinterConnection = vi.fn().mockResolvedValue({ success: true })
    global.window.api.testPrinter = vi.fn().mockResolvedValue({ success: false, error: 'error' })
    await switchToHardwareTab()
    await waitFor(() => expect(screen.getByText('Conectada')).toBeTruthy())

    global.window.api.checkPrinterConnection.mockClear()
    const testBtn = screen.getByText('🖨️ Probar impresión')
    fireEvent.click(testBtn)
    await waitFor(() => {
      expect(global.window.api.checkPrinterConnection).toHaveBeenCalled()
    })
  })
})

describe('PrinterConfig — mensajes de feedback', () => {
  it('muestra mensaje de éxito al guardar', async () => {
    await switchToHardwareTab()
    const saveBtn = screen.getByText('💾 Guardar')
    fireEvent.click(saveBtn)
    await waitFor(() => {
      expect(screen.getByText('Configuración guardada.')).toBeTruthy()
    })
  })

  it('muestra mensaje de éxito de test', async () => {
    global.window.api.getPrinterConfig = vi.fn().mockResolvedValue({
      success: true,
      data: { enabled: true, ip: '192.168.1.100', port: 9100 }
    })
    await switchToHardwareTab()
    const testBtn = screen.getByText('🖨️ Probar impresión')
    fireEvent.click(testBtn)
    await waitFor(() => {
      expect(screen.getByText('✅ Ticket de prueba impreso correctamente.')).toBeTruthy()
    })
  })

  it('muestra error si testPrinter falla', async () => {
    global.window.api.getPrinterConfig = vi.fn().mockResolvedValue({
      success: true,
      data: { enabled: true, ip: '192.168.1.100', port: 9100 }
    })
    global.window.api.testPrinter = vi.fn().mockResolvedValue({
      success: false,
      error: 'No se pudo conectar a la impresora'
    })
    await switchToHardwareTab()
    const testBtn = screen.getByText('🖨️ Probar impresión')
    fireEvent.click(testBtn)
    await waitFor(() => {
      expect(screen.getByText('No se pudo conectar a la impresora')).toBeTruthy()
    })
  })

  it('muestra error si setPrinterConfig falla', async () => {
    global.window.api.setPrinterConfig = vi.fn().mockResolvedValue({
      success: false,
      error: 'Error de base de datos'
    })
    await switchToHardwareTab()
    const saveBtn = screen.getByText('💾 Guardar')
    fireEvent.click(saveBtn)
    await waitFor(() => {
      expect(screen.getByText('Error de base de datos')).toBeTruthy()
    })
  })

  it('envía paperWidth, encoding y cutType al guardar', async () => {
    await switchToHardwareTab()
    const saveBtn = screen.getByText('💾 Guardar')
    fireEvent.click(saveBtn)
    await waitFor(() => {
      expect(global.window.api.setPrinterConfig).toHaveBeenCalledWith({
        enabled: false,
        ip: '',
        port: 9100,
        paperWidth: 42,
        encoding: 'CP850',
        cutType: 'standard'
      })
    })
  })

  it('cambia ancho de papel a 58mm y lo persiste', async () => {
    await switchToHardwareTab()
    const select = screen.getByLabelText('Ancho de papel')
    fireEvent.change(select, { target: { value: '32' } })
    const saveBtn = screen.getByText('💾 Guardar')
    fireEvent.click(saveBtn)
    await waitFor(() => {
      expect(global.window.api.setPrinterConfig).toHaveBeenCalledWith(
        expect.objectContaining({ paperWidth: 32 })
      )
    })
  })

  it('cambia encoding a CP437 y lo persiste', async () => {
    await switchToHardwareTab()
    const select = screen.getByLabelText('Encoding')
    fireEvent.change(select, { target: { value: 'CP437' } })
    const saveBtn = screen.getByText('💾 Guardar')
    fireEvent.click(saveBtn)
    await waitFor(() => {
      expect(global.window.api.setPrinterConfig).toHaveBeenCalledWith(
        expect.objectContaining({ encoding: 'CP437' })
      )
    })
  })

  it('cambia corte a parcial y lo persiste', async () => {
    await switchToHardwareTab()
    const select = screen.getByLabelText('Tipo de corte')
    fireEvent.change(select, { target: { value: 'partial' } })
    const saveBtn = screen.getByText('💾 Guardar')
    fireEvent.click(saveBtn)
    await waitFor(() => {
      expect(global.window.api.setPrinterConfig).toHaveBeenCalledWith(
        expect.objectContaining({ cutType: 'partial' })
      )
    })
  })

  it('envía paperWidth y encoding a testPrinter', async () => {
    global.window.api.getPrinterConfig = vi.fn().mockResolvedValue({
      success: true,
      data: { enabled: true, ip: '192.168.1.100', port: 9100, paperWidth: 32, encoding: 'CP437', cutType: 'partial' }
    })
    await switchToHardwareTab()
    const testBtn = screen.getByText('🖨️ Probar impresión')
    fireEvent.click(testBtn)
    await waitFor(() => {
      expect(global.window.api.testPrinter).toHaveBeenCalledWith({
        ip: '192.168.1.100',
        port: 9100,
        paperWidth: 32,
        encoding: 'CP437',
        cutType: 'partial'
      })
    })
  })
})
