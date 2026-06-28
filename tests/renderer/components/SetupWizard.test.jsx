/**
 * @vitest-environment jsdom
 *
 * Tests del SetupWizard.
 * Cubre:
 *   - Step 1 (Licencia): validación JWT + carga de hardwareId
 *   - Step 2 (Negocio): validación de businessName + RIF (formato y mod 11)
 *   - Step 3 (Admin): validación de username + password + confirm
 *   - Navegación entre pasos y habilitación de botones
 *   - Submit: flujo verifyAndSaveLicense → saveInitialConfig
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import SetupWizard from '../../../src/renderer/src/components/SetupWizard'

// ─── Mocks de los stores de Zustand ───────────────────────────────────────

vi.mock('../../../src/renderer/src/store/appStore', () => ({
  useAppStore: () => ({
    setView: vi.fn()
  })
}))

beforeEach(() => {
  global.window = global.window || {}
  global.window.api = {
    getHardwareId:         vi.fn().mockResolvedValue({ success: true, data: 'a'.repeat(64) }),
    verifyAndSaveLicense:  vi.fn().mockResolvedValue({ success: true, data: { licenseType: 'lifetime' } }),
    saveInitialConfig:     vi.fn().mockResolvedValue({ success: true })
  }
})

afterEach(() => {
  vi.clearAllMocks()
})

// ─── Tests de Step 1 (Licencia) ───────────────────────────────────────────

describe('SetupWizard - Step 1 (Licencia)', () => {
  it('carga el hardwareId al montar el wizard', async () => {
    render(<SetupWizard />)
    await waitFor(() => {
      expect(screen.getByText('a'.repeat(64))).toBeInTheDocument()
    })
  })

  it('muestra error al intentar avanzar con token JWT inválido', () => {
    render(<SetupWizard />)

    const textarea = screen.getByPlaceholderText(/Pega aquí el token JWT/i)
    fireEvent.change(textarea, { target: { value: 'invalid-token' } })

    const nextBtn = screen.getByRole('button', { name: /Siguiente/i })
    expect(nextBtn).toBeDisabled()
  })

  it('habilita Siguiente cuando se ingresa un JWT con estructura válida', () => {
    render(<SetupWizard />)

    const textarea = screen.getByPlaceholderText(/Pega aquí el token JWT/i)
    fireEvent.change(textarea, {
      target: { value: 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxIn0.signature' }
    })

    const nextBtn = screen.getByRole('button', { name: /Siguiente/i })
    expect(nextBtn).not.toBeDisabled()
  })

  it('muestra "✓ Formato JWT válido" cuando el token es válido', () => {
    render(<SetupWizard />)

    const textarea = screen.getByPlaceholderText(/Pega aquí el token JWT/i)
    fireEvent.change(textarea, {
      target: { value: 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxIn0.sig' }
    })

    expect(screen.getByText(/Formato JWT válido/i)).toBeInTheDocument()
  })
})

// ─── Tests de Step 2 (Negocio) ────────────────────────────────────────────

describe('SetupWizard - Step 2 (Negocio)', () => {
  function goToStep2() {
    render(<SetupWizard />)
    const textarea = screen.getByPlaceholderText(/Pega aquí el token JWT/i)
    fireEvent.change(textarea, {
      target: { value: 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxIn0.sig' }
    })
    fireEvent.click(screen.getByRole('button', { name: /Siguiente/i }))
  }

  it('deshabilita Siguiente si businessName está vacío', () => {
    goToStep2()
    const nextBtn = screen.getByRole('button', { name: /Siguiente/i })
    expect(nextBtn).toBeDisabled()
  })

  it('deshabilita Siguiente si RIF no tiene formato válido', () => {
    goToStep2()
    fireEvent.change(screen.getByPlaceholderText(/Mi Empresa C.A./i), {
      target: { value: 'Mi Empresa C.A.' }
    })
    fireEvent.change(screen.getByPlaceholderText(/J-12345678-0/i), {
      target: { value: 'J-123' }
    })
    const nextBtn = screen.getByRole('button', { name: /Siguiente/i })
    expect(nextBtn).toBeDisabled()
  })

  it('muestra advertencia inline cuando el RIF tiene formato válido pero check digit inválido', () => {
    goToStep2()
    fireEvent.change(screen.getByPlaceholderText(/Mi Empresa C.A./i), {
      target: { value: 'Mi Empresa C.A.' }
    })
    // J-12345678-9: formato válido, pero check digit calculado es 5 (no 9)
    fireEvent.change(screen.getByPlaceholderText(/J-12345678-0/i), {
      target: { value: 'J-12345678-9' }
    })

    // Advertencia inline en tiempo real
    expect(screen.getByText(/dígito verificador no coincide/i)).toBeInTheDocument()

    // El botón Siguiente debe estar deshabilitado
    expect(screen.getByRole('button', { name: /Siguiente/i })).toBeDisabled()
  })

  it('muestra "✓ RIF válido" para RIF con formato y dígito verificador correctos', () => {
    goToStep2()
    fireEvent.change(screen.getByPlaceholderText(/J-12345678-0/i), {
      target: { value: 'J-00000000-0' } // cuerpo 00000000, check 0
    })
    expect(screen.getByText(/RIF válido/i)).toBeInTheDocument()
  })

  it('muestra advertencia si el RIF tiene formato válido pero check digit inválido', () => {
    goToStep2()
    fireEvent.change(screen.getByPlaceholderText(/J-12345678-0/i), {
      target: { value: 'J-12345678-9' } // check digit calculado es 5, no 9
    })
    expect(screen.getByText(/dígito verificador no coincide/i)).toBeInTheDocument()
  })

  it('acepta RIF sin dígito verificador declarado (ej: V-12345678)', () => {
    goToStep2()
    fireEvent.change(screen.getByPlaceholderText(/Mi Empresa C.A./i), {
      target: { value: 'Mi Empresa C.A.' }
    })
    fireEvent.change(screen.getByPlaceholderText(/J-12345678-0/i), {
      target: { value: 'V-12345678' }
    })
    const nextBtn = screen.getByRole('button', { name: /Siguiente/i })
    expect(nextBtn).not.toBeDisabled()
  })

  it('auto-uppercase el RIF al escribir', () => {
    goToStep2()
    const rifInput = screen.getByPlaceholderText(/J-12345678-0/i)
    fireEvent.change(rifInput, { target: { value: 'j-00000000-0' } })
    expect(rifInput.value).toBe('J-00000000-0')
  })

  it('muestra "✓ Nombre válido" cuando businessName es válido', () => {
    goToStep2()
    fireEvent.change(screen.getByPlaceholderText(/Mi Empresa C.A./i), {
      target: { value: 'Panadería La Arepa' }
    })
    expect(screen.getByText(/Nombre válido/i)).toBeInTheDocument()
  })
})

// ─── Tests de Step 3 (Admin) ──────────────────────────────────────────────

describe('SetupWizard - Step 3 (Admin)', () => {
  function goToStep3() {
    render(<SetupWizard />)
    // Step 1
    fireEvent.change(screen.getByPlaceholderText(/Pega aquí el token JWT/i), {
      target: { value: 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxIn0.sig' }
    })
    fireEvent.click(screen.getByRole('button', { name: /Siguiente/i }))
    // Step 2
    fireEvent.change(screen.getByPlaceholderText(/Mi Empresa C.A./i), {
      target: { value: 'Mi Empresa C.A.' }
    })
    fireEvent.change(screen.getByPlaceholderText(/J-12345678-0/i), {
      target: { value: 'J-00000000-0' }
    })
    fireEvent.click(screen.getByRole('button', { name: /Siguiente/i }))
  }

  it('deshabilita Finalizar si username es muy corto', () => {
    goToStep3()
    fireEvent.change(screen.getByPlaceholderText(/^admin$/i), {
      target: { value: 'ab' }
    })
    fireEvent.change(screen.getByPlaceholderText(/Mínimo 8 caracteres/i), {
      target: { value: 'password123' }
    })
    fireEvent.change(screen.getByPlaceholderText(/Repite la contraseña/i), {
      target: { value: 'password123' }
    })
    const submitBtn = screen.getByRole('button', { name: /Finalizar/i })
    expect(submitBtn).toBeDisabled()
  })

  it('deshabilita Finalizar si password es muy corto', () => {
    goToStep3()
    fireEvent.change(screen.getByPlaceholderText(/^admin$/i), {
      target: { value: 'admin' }
    })
    fireEvent.change(screen.getByPlaceholderText(/Mínimo 8 caracteres/i), {
      target: { value: '1234567' }
    })
    fireEvent.change(screen.getByPlaceholderText(/Repite la contraseña/i), {
      target: { value: '1234567' }
    })
    const submitBtn = screen.getByRole('button', { name: /Finalizar/i })
    expect(submitBtn).toBeDisabled()
  })

  it('deshabilita Finalizar si las contraseñas no coinciden', () => {
    goToStep3()
    fireEvent.change(screen.getByPlaceholderText(/^admin$/i), {
      target: { value: 'admin' }
    })
    fireEvent.change(screen.getByPlaceholderText(/Mínimo 8 caracteres/i), {
      target: { value: 'password123' }
    })
    fireEvent.change(screen.getByPlaceholderText(/Repite la contraseña/i), {
      target: { value: 'password456' }
    })
    const submitBtn = screen.getByRole('button', { name: /Finalizar/i })
    expect(submitBtn).toBeDisabled()
  })

  it('habilita Finalizar cuando todos los campos son válidos', () => {
    goToStep3()
    fireEvent.change(screen.getByPlaceholderText(/^admin$/i), {
      target: { value: 'admin' }
    })
    fireEvent.change(screen.getByPlaceholderText(/Mínimo 8 caracteres/i), {
      target: { value: 'password123' }
    })
    fireEvent.change(screen.getByPlaceholderText(/Repite la contraseña/i), {
      target: { value: 'password123' }
    })
    const submitBtn = screen.getByRole('button', { name: /Finalizar/i })
    expect(submitBtn).not.toBeDisabled()
  })

  it('muestra barra de fuerza de password al escribir', () => {
    goToStep3()
    const passwordInput = screen.getByPlaceholderText(/Mínimo 8 caracteres/i)
    fireEvent.change(passwordInput, { target: { value: 'MiPass123!' } })
    expect(screen.getByText(/Muy fuerte/i)).toBeInTheDocument()
  })

  it('muestra "✓ Las contraseñas coinciden" cuando coinciden', () => {
    goToStep3()
    fireEvent.change(screen.getByPlaceholderText(/Mínimo 8 caracteres/i), {
      target: { value: 'password123' }
    })
    fireEvent.change(screen.getByPlaceholderText(/Repite la contraseña/i), {
      target: { value: 'password123' }
    })
    expect(screen.getByText(/Las contraseñas coinciden/i)).toBeInTheDocument()
  })
})

// ─── Tests de navegación ──────────────────────────────────────────────────

describe('SetupWizard - Navegación', () => {
  it('avanza de step 1 a 2 al hacer clic en Siguiente con token válido', () => {
    render(<SetupWizard />)
    fireEvent.change(screen.getByPlaceholderText(/Pega aquí el token JWT/i), {
      target: { value: 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxIn0.sig' }
    })
    fireEvent.click(screen.getByRole('button', { name: /Siguiente/i }))

    // Step 2 debe estar visible (Título "Datos del Negocio")
    expect(screen.getByText(/Datos del Negocio/i)).toBeInTheDocument()
  })

  it('retrocede de step 2 a 1 con botón Atrás', () => {
    render(<SetupWizard />)
    fireEvent.change(screen.getByPlaceholderText(/Pega aquí el token JWT/i), {
      target: { value: 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxIn0.sig' }
    })
    fireEvent.click(screen.getByRole('button', { name: /Siguiente/i }))
    fireEvent.click(screen.getByRole('button', { name: /Atrás/i }))

    // Step 1 debe estar visible de nuevo
    expect(screen.getByText(/Activación de Licencia/i)).toBeInTheDocument()
  })

  it('no muestra botón Atrás en el step 1', () => {
    render(<SetupWizard />)
    expect(screen.queryByRole('button', { name: /Atrás/i })).not.toBeInTheDocument()
  })
})

// ─── Tests de submit ──────────────────────────────────────────────────────

describe('SetupWizard - Submit', () => {
  function fillAllValidFields() {
    render(<SetupWizard />)
    // Step 1
    fireEvent.change(screen.getByPlaceholderText(/Pega aquí el token JWT/i), {
      target: { value: 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxIn0.sig' }
    })
    fireEvent.click(screen.getByRole('button', { name: /Siguiente/i }))
    // Step 2
    fireEvent.change(screen.getByPlaceholderText(/Mi Empresa C.A./i), {
      target: { value: 'Mi Empresa C.A.' }
    })
    fireEvent.change(screen.getByPlaceholderText(/J-12345678-0/i), {
      target: { value: 'J-00000000-0' }
    })
    fireEvent.click(screen.getByRole('button', { name: /Siguiente/i }))
    // Step 3
    fireEvent.change(screen.getByPlaceholderText(/^admin$/i), {
      target: { value: 'admin' }
    })
    fireEvent.change(screen.getByPlaceholderText(/Mínimo 8 caracteres/i), {
      target: { value: 'password123' }
    })
    fireEvent.change(screen.getByPlaceholderText(/Repite la contraseña/i), {
      target: { value: 'password123' }
    })
  }

  it('llama verifyAndSaveLicense antes de saveInitialConfig al hacer clic en Finalizar', async () => {
    fillAllValidFields()
    fireEvent.click(screen.getByRole('button', { name: /Finalizar/i }))

    await waitFor(() => {
      expect(window.api.verifyAndSaveLicense).toHaveBeenCalledWith({
        token: 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxIn0.sig'
      })
    })
    expect(window.api.saveInitialConfig).toHaveBeenCalledWith(
      expect.objectContaining({
        businessName: 'Mi Empresa C.A.',
        rif: 'J-00000000-0',
        username: 'admin',
        password: 'password123'
      })
    )
  })

  it('muestra error si verifyAndSaveLicense falla', async () => {
    window.api.verifyAndSaveLicense = vi.fn().mockResolvedValue({
      success: false,
      error: 'INVALID'
    })

    fillAllValidFields()
    fireEvent.click(screen.getByRole('button', { name: /Finalizar/i }))

    await waitFor(() => {
      expect(screen.getByText(/Licencia inválida/i)).toBeInTheDocument()
    })
    expect(window.api.saveInitialConfig).not.toHaveBeenCalled()
  })

  it('muestra error si saveInitialConfig falla', async () => {
    window.api.saveInitialConfig = vi.fn().mockResolvedValue({
      success: false,
      error: 'Error al guardar'
    })

    fillAllValidFields()
    fireEvent.click(screen.getByRole('button', { name: /Finalizar/i }))

    await waitFor(() => {
      expect(screen.getByText(/Error al guardar/i)).toBeInTheDocument()
    })
  })
})
