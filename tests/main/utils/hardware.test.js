import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mockeamos 'systeminformation' antes de importar el módulo bajo prueba
// para aislar completamente la lógica de la lectura real del hardware
vi.mock('systeminformation', () => ({
  default: {
    baseboard: vi.fn(),
    cpu: vi.fn()
  }
}))

// Importamos después del mock para que el módulo reciba la versión mockeada
import si from 'systeminformation'
import { getHardwareFingerprint } from '../../../src/main/utils/hardware'

beforeEach(() => {
  // Limpia el estado de los mocks entre cada prueba
  vi.clearAllMocks()
})

describe('getHardwareFingerprint', () => {
  it('retorna un hash SHA-256 válido cuando el hardware se lee correctamente', async () => {
    // Simulamos una lectura exitosa con valores reales de hardware
    si.baseboard.mockResolvedValue({ serial: 'MB-SERIAL-XYZ-123' })
    si.cpu.mockResolvedValue({ processorId: 'CPU-ID-ABC-456', brand: 'Intel Core i7' })

    const result = await getHardwareFingerprint()

    // Un hash SHA-256 siempre tiene exactamente 64 caracteres hexadecimales
    expect(result).toMatch(/^[a-f0-9]{64}$/)
  })

  it('produce el mismo hash para los mismos valores de hardware (determinismo)', async () => {
    // La función debe ser determinista: misma entrada = mismo hash siempre
    si.baseboard.mockResolvedValue({ serial: 'MB-SERIAL-XYZ-123' })
    si.cpu.mockResolvedValue({ processorId: 'CPU-ID-ABC-456', brand: 'Intel Core i7' })

    const first = await getHardwareFingerprint()
    const second = await getHardwareFingerprint()

    expect(first).toBe(second)
  })

  it('usa los valores de fallback cuando el hardware retorna valores nulos', async () => {
    // Simula una VM o sistema donde WMI no expone los seriales
    si.baseboard.mockResolvedValue({ serial: null })
    si.cpu.mockResolvedValue({ processorId: null, brand: null })

    const result = await getHardwareFingerprint()

    // Debe seguir retornando un hash válido usando los valores de fallback
    expect(result).toMatch(/^[a-f0-9]{64}$/)
  })

  it('usa los valores de fallback cuando el hardware retorna cadenas vacías', async () => {
    // Algunos fabricantes retornan strings vacíos en lugar de null
    si.baseboard.mockResolvedValue({ serial: '   ' })
    si.cpu.mockResolvedValue({ processorId: '', brand: '' })

    const result = await getHardwareFingerprint()

    expect(result).toMatch(/^[a-f0-9]{64}$/)
  })

  it('usa el brand del CPU como fallback cuando processorId no está disponible', async () => {
    // Algunos CPUs no exponen processorId pero sí el brand
    si.baseboard.mockResolvedValue({ serial: 'MB-SERIAL-XYZ-123' })
    si.cpu.mockResolvedValue({ processorId: null, brand: 'AMD Ryzen 5 5600X' })

    const result = await getHardwareFingerprint()

    expect(result).toMatch(/^[a-f0-9]{64}$/)
  })

  it('lanza un error cuando systeminformation falla completamente', async () => {
    // Simula un fallo total de la librería (ej. permisos denegados en el sistema)
    si.baseboard.mockRejectedValue(new Error('Acceso denegado al hardware'))
    si.cpu.mockRejectedValue(new Error('Acceso denegado al hardware'))

    // La función debe propagar el error para que el handler IPC lo capture
    await expect(getHardwareFingerprint()).rejects.toThrow('Acceso denegado al hardware')
  })

  it('produce hashes distintos para máquinas con hardware diferente', async () => {
    // Verifica que dos máquinas distintas no colisionen en el mismo hash
    si.baseboard.mockResolvedValue({ serial: 'MACHINE-A' })
    si.cpu.mockResolvedValue({ processorId: 'CPU-A', brand: 'Intel' })
    const hashA = await getHardwareFingerprint()

    si.baseboard.mockResolvedValue({ serial: 'MACHINE-B' })
    si.cpu.mockResolvedValue({ processorId: 'CPU-B', brand: 'AMD' })
    const hashB = await getHardwareFingerprint()

    expect(hashA).not.toBe(hashB)
  })
})
