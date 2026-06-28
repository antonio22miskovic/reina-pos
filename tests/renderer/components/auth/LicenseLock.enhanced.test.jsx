/**
 * @vitest-environment jsdom
 *
 * Tests mejorados de LicenseLockScreen.
 * Complementa LicenseLock.test.jsx con cobertura de:
 *   - Validación en tiempo real de RIF y JWT
 *   - Botón deshabilitado hasta que el form sea válido
 *   - try/catch/finally garantiza reset de isActivating
 *   - Timeout de 10s con Promise.race
 *   - Mensajes amigables para códigos de razón del backend
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import LicenseLockScreen from '../../../../src/renderer/src/components/auth/LicenseLockScreen'

const MOCK_MACHINE_ID = 'a'.repeat(64)
const VALID_JWT = 'eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.eyJidXNpbmVzcyI6InRlc3QifQ.signature'
const VALID_RIF = 'J-00000000-0'

beforeEach(() => {
  global.window = global.window || {}
  global.window.api = {
    getMachineId:         vi.fn().mockResolvedValue({ success: true, data: MOCK_MACHINE_ID }),
    verifyAndSaveLicense: vi.fn().mockResolvedValue({ success: true, data: { licenseType: 'lifetime' } }),
    checkLicenseStatus:   vi.fn().mockResolvedValue({ success: true, data: { isValid: true, reason: 'VALID', lifetime: true } }),
    checkSetupStatus:     vi.fn().mockResolvedValue({ success: true, data: { isConfigured: true } })
  }
})

afterEach(() => {
  vi.clearAllMocks()
})

// ─── Tests de validación de inputs ────────────────────────────────────────

describe('LicenseLockScreen - Validación de inputs', () => {
  it('botón Activar deshabilitado si RIF está vacío', () => {
    render(<LicenseLockScreen reason="NOT_FOUND" onUnlock={vi.fn()} />)
    const rifInput = screen.getByPlaceholderText(/J-7237626382/i)
    const tokenInput = screen.getByPlaceholderText(/Pega aquí el token JWT/i)
    fireEvent.change(tokenInput, { target: { value: VALID_JWT } })

    expect(rifInput.value).toBe('')
    expect(screen.getByRole('button', { name: /Activar Reina POS/i })).toBeDisabled()
  })

  it('botón Activar deshabilitado si token está vacío', () => {
    render(<LicenseLockScreen reason="NOT_FOUND" onUnlock={vi.fn()} />)
    const rifInput = screen.getByPlaceholderText(/J-7237626382/i)
    fireEvent.change(rifInput, { target: { value: VALID_RIF } })

    expect(screen.getByRole('button', { name: /Activar Reina POS/i })).toBeDisabled()
  })

  it('botón Activar deshabilitado si RIF no tiene formato válido', () => {
    render(<LicenseLockScreen reason="NOT_FOUND" onUnlock={vi.fn()} />)
    fireEvent.change(screen.getByPlaceholderText(/J-7237626382/i), {
      target: { value: 'INVALID-RIF' }
    })
    fireEvent.change(screen.getByPlaceholderText(/Pega aquí el token JWT/i), {
      target: { value: VALID_JWT }
    })

    expect(screen.getByRole('button', { name: /Activar Reina POS/i })).toBeDisabled()
  })

  it('botón Activar deshabilitado si token no tiene estructura JWT válida', () => {
    render(<LicenseLockScreen reason="NOT_FOUND" onUnlock={vi.fn()} />)
    fireEvent.change(screen.getByPlaceholderText(/J-7237626382/i), {
      target: { value: VALID_RIF }
    })
    fireEvent.change(screen.getByPlaceholderText(/Pega aquí el token JWT/i), {
      target: { value: 'not-a-jwt' }
    })

    expect(screen.getByRole('button', { name: /Activar Reina POS/i })).toBeDisabled()
  })

  it('botón Activar habilitado cuando RIF y JWT son estructuralmente válidos', () => {
    render(<LicenseLockScreen reason="NOT_FOUND" onUnlock={vi.fn()} />)
    fireEvent.change(screen.getByPlaceholderText(/J-7237626382/i), {
      target: { value: VALID_RIF }
    })
    fireEvent.change(screen.getByPlaceholderText(/Pega aquí el token JWT/i), {
      target: { value: VALID_JWT }
    })

    expect(screen.getByRole('button', { name: /Activar Reina POS/i })).not.toBeDisabled()
  })

  it('muestra "✓ RIF válido" cuando el RIF pasa el formato', () => {
    render(<LicenseLockScreen reason="NOT_FOUND" onUnlock={vi.fn()} />)
    fireEvent.change(screen.getByPlaceholderText(/J-7237626382/i), {
      target: { value: VALID_RIF }
    })
    expect(screen.getByText(/✓ RIF válido/i)).toBeInTheDocument()
  })

  it('muestra "✓ JWT válido" cuando el token tiene estructura correcta', () => {
    render(<LicenseLockScreen reason="NOT_FOUND" onUnlock={vi.fn()} />)
    fireEvent.change(screen.getByPlaceholderText(/Pega aquí el token JWT/i), {
      target: { value: VALID_JWT }
    })
    expect(screen.getByText(/JWT válido/i)).toBeInTheDocument()
  })

  it('muestra el algoritmo detectado del JWT (RS256)', () => {
    render(<LicenseLockScreen reason="NOT_FOUND" onUnlock={vi.fn()} />)
    fireEvent.change(screen.getByPlaceholderText(/Pega aquí el token JWT/i), {
      target: { value: VALID_JWT }
    })
    expect(screen.getByText(/RS256/i)).toBeInTheDocument()
  })

  it('auto-formatea el RIF al escribir (sin guiones)', () => {
    render(<LicenseLockScreen reason="NOT_FOUND" onUnlock={vi.fn()} />)
    const rifInput = screen.getByPlaceholderText(/J-7237626382/i)
    // Usuario escribe sin guiones
    fireEvent.change(rifInput, { target: { value: 'j123456780' } })
    // El formatter debe insertar ambos guiones
    expect(rifInput.value).toBe('J-12345678-0')
  })

  it('auto-formatea paste con caracteres especiales', () => {
    render(<LicenseLockScreen reason="NOT_FOUND" onUnlock={vi.fn()} />)
    const rifInput = screen.getByPlaceholderText(/J-7237626382/i)
    // Paste con caracteres raros
    fireEvent.change(rifInput, { target: { value: 'V 87.654-32' } })
    // El formatter limpia y formatea
    expect(rifInput.value).toBe('V-8765432')
  })
})

// ─── Tests de handleActivate (silent failure fix) ─────────────────────────

describe('LicenseLockScreen - handleActivate', () => {
  function fillFormAndGetButton() {
    render(<LicenseLockScreen reason="NOT_FOUND" onUnlock={vi.fn()} />)
    fireEvent.change(screen.getByPlaceholderText(/J-7237626382/i), {
      target: { value: VALID_RIF }
    })
    fireEvent.change(screen.getByPlaceholderText(/Pega aquí el token JWT/i), {
      target: { value: VALID_JWT }
    })
    return screen.getByRole('button', { name: /Activar Reina POS/i })
  }

  it('llama onUnlock cuando verifyAndSaveLicense retorna success', async () => {
    const onUnlock = vi.fn()
    render(<LicenseLockScreen reason="NOT_FOUND" onUnlock={onUnlock} />)
    fireEvent.change(screen.getByPlaceholderText(/J-7237626382/i), {
      target: { value: VALID_RIF }
    })
    fireEvent.change(screen.getByPlaceholderText(/Pega aquí el token JWT/i), {
      target: { value: VALID_JWT }
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Activar Reina POS/i }))
    })

    await waitFor(() => {
      expect(onUnlock).toHaveBeenCalled()
    })
  })

  it('envía el token y RIF al backend en mayúsculas y trimmed', async () => {
    const btn = fillFormAndGetButton()
    fireEvent.change(screen.getByPlaceholderText(/J-7237626382/i), {
      target: { value: '  j-00000000-0  ' }
    })

    await act(async () => {
      fireEvent.click(btn)
    })

    expect(window.api.verifyAndSaveLicense).toHaveBeenCalledWith({
      token: VALID_JWT,
      rif:   'J-00000000-0'
    })
  })

  it('resetea isActivating en finally incluso si hay excepción', async () => {
    window.api.verifyAndSaveLicense = vi.fn().mockRejectedValue(new Error('Network error'))
    const btn = fillFormAndGetButton()

    await act(async () => {
      fireEvent.click(btn)
    })

    // El botón debe volver a estar habilitado (no atascado en "Verificando...")
    await waitFor(() => {
      expect(btn).not.toBeDisabled()
    })
  })

  it('muestra error cuando verifyAndSaveLicense rechaza (excepción)', async () => {
    window.api.verifyAndSaveLicense = vi.fn().mockRejectedValue(new Error('Boom!'))
    const btn = fillFormAndGetButton()

    await act(async () => {
      fireEvent.click(btn)
    })

    await waitFor(() => {
      expect(screen.getByText(/Boom!/)).toBeInTheDocument()
    })
  })

  it('muestra mensaje amigable para código INVALID', async () => {
    window.api.verifyAndSaveLicense = vi.fn().mockResolvedValue({
      success: false,
      error: 'INVALID'
    })
    const btn = fillFormAndGetButton()

    await act(async () => {
      fireEvent.click(btn)
    })

    await waitFor(() => {
      expect(screen.getByText(/El token no es válido/i)).toBeInTheDocument()
    })
  })

  it('muestra mensaje amigable para código HARDWARE_MISMATCH', async () => {
    window.api.verifyAndSaveLicense = vi.fn().mockResolvedValue({
      success: false,
      error: 'HARDWARE_MISMATCH'
    })
    const btn = fillFormAndGetButton()

    await act(async () => {
      fireEvent.click(btn)
    })

    await waitFor(() => {
      expect(screen.getByText(/otro equipo/i)).toBeInTheDocument()
    })
  })

  it('muestra mensaje amigable para código BUSINESS_ID_MISMATCH', async () => {
    window.api.verifyAndSaveLicense = vi.fn().mockResolvedValue({
      success: false,
      error: 'BUSINESS_ID_MISMATCH'
    })
    const btn = fillFormAndGetButton()

    await act(async () => {
      fireEvent.click(btn)
    })

    await waitFor(() => {
      expect(screen.getByText(/no corresponde a este RIF/i)).toBeInTheDocument()
    })
  })

  it('muestra mensaje amigable para código EXPIRED', async () => {
    window.api.verifyAndSaveLicense = vi.fn().mockResolvedValue({
      success: false,
      error: 'EXPIRED'
    })
    const btn = fillFormAndGetButton()

    await act(async () => {
      fireEvent.click(btn)
    })

    await waitFor(() => {
      expect(screen.getByText(/expirado/i)).toBeInTheDocument()
    })
  })

  it('muestra mensaje de timeout si tarda más de 10s', async () => {
    window.api.verifyAndSaveLicense = vi.fn().mockImplementation(
      () => new Promise(() => {}) // nunca resuelve
    )
    const btn = fillFormAndGetButton()

    // Usa timers falsos para acelerar el timeout
    vi.useFakeTimers()
    fireEvent.click(btn)

    await act(async () => {
      vi.advanceTimersByTime(11000)
    })

    vi.useRealTimers()

    await waitFor(() => {
      expect(screen.getByText(/Timeout/i)).toBeInTheDocument()
    })
  })
})
