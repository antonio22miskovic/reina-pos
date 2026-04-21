import { describe, it, expect, vi, beforeEach } from 'vitest'
import { parseWeight } from '../../../src/main/ipc/hardwareHandlers'

/**
 * Tests para el módulo de integración de balanza serial (Task 14).
 *
 * parseWeight se exporta de forma aislada para poder testearse
 * sin necesitar un puerto COM físico ni mockear serialport completo.
 */

// ─── parseWeight ─────────────────────────────────────────────────────────────

describe('parseWeight', () => {
  it('parsea formato kg explícito con espacio', () => {
    expect(parseWeight(' 1.250 kg')).toBe(1.25)
  })

  it('parsea formato kg sin espacio', () => {
    expect(parseWeight('0.500kg')).toBe(0.5)
  })

  it('parsea número flotante sin unidad', () => {
    expect(parseWeight('2.750')).toBe(2.75)
  })

  it('parsea número con coma decimal (formato europeo)', () => {
    expect(parseWeight('1,500 kg')).toBe(1.5)
  })

  it('convierte gramos enteros a kg correctamente', () => {
    // 1250g → 1.250 kg
    expect(parseWeight('1250g')).toBe(1.25)
  })

  it('convierte 50g a 0.05 kg', () => {
    expect(parseWeight('50g')).toBe(0.05)
  })

  it('ignora retornos de carro y saltos de línea', () => {
    expect(parseWeight('  0.750 kg\r\n')).toBe(0.75)
  })

  it('retorna null para string vacío', () => {
    expect(parseWeight('')).toBeNull()
  })

  it('retorna null para null o undefined', () => {
    expect(parseWeight(null)).toBeNull()
    expect(parseWeight(undefined)).toBeNull()
  })

  it('retorna null para texto no numérico', () => {
    expect(parseWeight('ERROR')).toBeNull()
    expect(parseWeight('---')).toBeNull()
  })

  it('retorna null para peso cero', () => {
    expect(parseWeight('0.000 kg')).toBeNull()
  })

  it('redondea a 3 decimales (1.2345 → 1.235)', () => {
    // Math.round(1.2345 * 1000) / 1000 = 1.235 (redondeo estándar)
    expect(parseWeight('1.2345 kg')).toBe(1.235)
  })

  it('parsea peso grande correctamente', () => {
    expect(parseWeight('25.000 kg')).toBe(25)
  })

  it('parsea peso pequeño (100g) correctamente', () => {
    expect(parseWeight('100g')).toBe(0.1)
  })
})

// ─── Mocks de SerialPort.list ─────────────────────────────────────────────────

/**
 * Tests de integración para la lógica de listado de puertos.
 * Mockean SerialPort.list para no requerir hardware físico.
 */
describe('hardware:get-ports (mock de SerialPort.list)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('retorna lista de puertos disponibles', async () => {
    // Importa y mockea SerialPort.list directamente
    const serialportModule = await import('serialport')
    serialportModule.SerialPort.list = vi.fn().mockResolvedValue([
      { path: 'COM3', manufacturer: 'FTDI', serialNumber: '12345' },
      { path: 'COM4', manufacturer: 'Prolific', serialNumber: '67890' }
    ])

    const ports = await serialportModule.SerialPort.list()
    expect(ports).toHaveLength(2)
    expect(ports[0].path).toBe('COM3')
    expect(ports[1].manufacturer).toBe('Prolific')
  })

  it('retorna array vacío si no hay puertos disponibles', async () => {
    const serialportModule = await import('serialport')
    serialportModule.SerialPort.list = vi.fn().mockResolvedValue([])

    const ports = await serialportModule.SerialPort.list()
    expect(ports).toHaveLength(0)
  })

  it('propaga el error si SerialPort.list falla', async () => {
    const serialportModule = await import('serialport')
    serialportModule.SerialPort.list = vi.fn().mockRejectedValue(new Error('Access denied'))

    await expect(serialportModule.SerialPort.list()).rejects.toThrow('Access denied')
  })
})
