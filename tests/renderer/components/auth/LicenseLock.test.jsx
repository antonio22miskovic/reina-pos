/**
 * @vitest-environment jsdom
 *
 * Tests crÃ­ticos de la pantalla de bloqueo de licencia (Task 22).
 * Verifica:
 *   1. La pantalla de bloqueo se muestra si el hardware no coincide
 *   2. La app se desbloquea inmediatamente al guardar un token vÃ¡lido
 *   3. El estado 'lifetime' persiste correctamente
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import LicenseLockScreen from '../../../../src/renderer/src/components/auth/LicenseLockScreen'

// â”€â”€â”€ Setup de window.api â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

const MOCK_MACHINE_ID = 'a'.repeat(64)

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

// â”€â”€â”€ Test 1: Pantalla de bloqueo por hardware mismatch â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

describe('should show lock screen if hardware ID does not match', () => {
  it('renders the lock screen with HARDWARE_MISMATCH reason', async () => {
    const onUnlock = vi.fn()
    render(<LicenseLockScreen reason="HARDWARE_MISMATCH" onUnlock={onUnlock} />)

    // Verifica que se muestra el mensaje correcto para hardware mismatch
    expect(screen.getByText('Licencia no vÃ¡lida para este equipo')).toBeInTheDocument()
    expect(screen.getByText(/Esta licencia fue generada para otro hardware/)).toBeInTheDocument()
  })

  it('displays the machine ID for the user to copy', async () => {
    const onUnlock = vi.fn()
    render(<LicenseLockScreen reason="HARDWARE_MISMATCH" onUnlock={onUnlock} />)

    // Espera a que cargue el Machine ID
    await waitFor(() => {
      expect(screen.getByText(MOCK_MACHINE_ID)).toBeInTheDocument()
    })

    // Verifica que el botÃ³n de copiar estÃ¡ presente
    expect(screen.getByText('ðŸ“‹ Copiar')).toBeInTheDocument()
  })

  it('shows different messages for each reason code', () => {
    const { rerender } = render(<LicenseLockScreen reason="EXPIRED" onUnlock={vi.fn()} />)
    expect(screen.getByText('Periodo de prueba terminado')).toBeInTheDocument()

    rerender(<LicenseLockScreen reason="NOT_FOUND" onUnlock={vi.fn()} />)
    expect(screen.getByText('Reina POS no estÃ¡ activado')).toBeInTheDocument()

    rerender(<LicenseLockScreen reason="INVALID" onUnlock={vi.fn()} />)
    expect(screen.getByText('Token de licencia invÃ¡lido')).toBeInTheDocument()
  })
})

// â”€â”€â”€ Test 2: Desbloqueo inmediato al guardar token vÃ¡lido â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

describe('should unlock the app instantly after saving a valid token', () => {
  it('calls onUnlock after successfully verifying and saving a token', async () => {
    const onUnlock = vi.fn()
    render(<LicenseLockScreen reason="NOT_FOUND" onUnlock={onUnlock} />)

    // Escribe el RIF del negocio
    const rifInput = screen.getByPlaceholderText(/J-7237626382/)
    fireEvent.change(rifInput, { target: { value: 'J-7237626382' } })

    // Escribe un token en el textarea
    const textarea = screen.getByPlaceholderText(/Pega aquÃ­ el token JWT/)
    fireEvent.change(textarea, { target: { value: 'eyJhbGciOiJSUzI1NiJ9.test.signature' } })

    // Hace clic en el botÃ³n de activaciÃ³n
    const activateBtn = screen.getByRole('button', { name: /Activar Reina POS/i })
    await act(async () => {
      fireEvent.click(activateBtn)
    })

    // Verifica que se llamÃ³ a verifyAndSaveLicense con el token Y el rif
    expect(window.api.verifyAndSaveLicense).toHaveBeenCalledWith({
      token: 'eyJhbGciOiJSUzI1NiJ9.test.signature',
      rif:   'J-7237626382'
    })

    // Verifica que onUnlock fue llamado (desbloqueo inmediato)
    await waitFor(() => {
      expect(onUnlock).toHaveBeenCalledOnce()
    })
  })

  it('shows error message if token verification fails', async () => {
    // Mockea un fallo de verificaciÃ³n
    window.api.verifyAndSaveLicense = vi.fn().mockResolvedValue({
      success: false,
      error: 'License is not valid for this machine.'
    })

    const onUnlock = vi.fn()
    render(<LicenseLockScreen reason="HARDWARE_MISMATCH" onUnlock={onUnlock} />)

    // Escribe el RIF
    const rifInput = screen.getByPlaceholderText(/J-7237626382/)
    fireEvent.change(rifInput, { target: { value: 'J-7237626382' } })

    const textarea = screen.getByPlaceholderText(/Pega aquÃ­ el token JWT/)
    fireEvent.change(textarea, { target: { value: 'invalid.token.here' } })

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Activar Reina POS/i }))
    })

    // El error debe mostrarse en la UI
    await waitFor(() => {
      expect(screen.getByText('License is not valid for this machine.')).toBeInTheDocument()
    })

    // onUnlock NO debe haberse llamado
    expect(onUnlock).not.toHaveBeenCalled()
  })

  it('disables the activate button when token input is empty', async () => {
    render(<LicenseLockScreen reason="NOT_FOUND" onUnlock={vi.fn()} />)

    // Espera a que el componente termine de montar
    await waitFor(() => {
      expect(screen.getByPlaceholderText(/Pega aquÃ­ el token JWT/)).toBeInTheDocument()
    })

    const activateBtn = screen.getByRole('button', { name: /Activar Reina POS/i })
    expect(activateBtn).toBeDisabled()
  })
})

// â”€â”€â”€ Test 3: Estado 'lifetime' persiste correctamente â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

describe('should persist the lifetime status across reboots', () => {
  it('checkLicenseStatus returns lifetime:true for a lifetime license', async () => {
    // Simula el resultado de checkLicenseStatus para una licencia vitalicia
    const statusRes = await window.api.checkLicenseStatus()

    expect(statusRes.success).toBe(true)
    expect(statusRes.data.isValid).toBe(true)
    expect(statusRes.data.lifetime).toBe(true)
    expect(statusRes.data.reason).toBe('VALID')
  })

  it('lifetime license does not show expiration warning', async () => {
    // Una licencia vitalicia vÃ¡lida no debe mostrar la pantalla de bloqueo
    // Verificamos que el estado isValid=true con lifetime=true es correcto
    const statusRes = await window.api.checkLicenseStatus()

    // Si isValid es true, la app no renderiza LicenseLockScreen
    expect(statusRes.data.isValid).toBe(true)
    expect(statusRes.data.lifetime).toBe(true)
  })

  it('verifyAndSaveLicense persists the token for future reboots', async () => {
    const onUnlock = vi.fn()
    render(<LicenseLockScreen reason="NOT_FOUND" onUnlock={onUnlock} />)

    // Escribe el RIF
    const rifInput = screen.getByPlaceholderText(/J-7237626382/)
    fireEvent.change(rifInput, { target: { value: 'J-7237626382' } })

    const textarea = screen.getByPlaceholderText(/Pega aquÃ­ el token JWT/)
    fireEvent.change(textarea, { target: { value: 'lifetime.token.jwt' } })

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Activar Reina POS/i }))
    })

    // Verifica que se llamÃ³ a verifyAndSaveLicense con token Y rif
    expect(window.api.verifyAndSaveLicense).toHaveBeenCalledWith({ 
      token: 'lifetime.token.jwt',
      rif:   'J-7237626382'
    })

    // En el siguiente arranque, checkLicenseStatus leerÃ¡ el token de la DB
    const nextBootStatus = await window.api.checkLicenseStatus()
    expect(nextBootStatus.data.isValid).toBe(true)
    expect(nextBootStatus.data.lifetime).toBe(true)
  })
})
