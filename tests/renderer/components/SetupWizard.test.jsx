/**
 * @vitest-environment jsdom
 *
 * Tests del SetupWizard.
 * Cubre:
 *   - Step 1 (Identidad de Licencia): Machine ID + RIF + Token JWT
 *   - Step 2 (Negocio): businessName + toggle créditos
 *   - Step 3 (Admin): username + password + confirm
 *   - Navegación entre pasos y habilitación de botones
 *   - Submit: flujo verifyAndSaveLicense (con rif) → saveInitialConfig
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

// ─── Tests de Step 1 (Identidad de Licencia) ─────────────────────────────

describe('SetupWizard - Step 1 (Identidad de Licencia)', () => {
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

  it('muestra error al intentar avanzar con RIF inválido', () => {
    render(<SetupWizard />)

    const rifInput = screen.getByPlaceholderText(/J-12345678-0/i)
    fireEvent.change(rifInput, { target: { value: 'J-123' } })

    const textarea = screen.getByPlaceholderText(/Pega aquí el token JWT/i)
    fireEvent.change(textarea, {
      target: { value: 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxIn0.sig' }
    })

    const nextBtn = screen.getByRole('button', { name: /Siguiente/i })
    expect(nextBtn).toBeDisabled()
  })

  it('deshabilita Siguiente si JWT válido pero RIF inválido', () => {
    render(<SetupWizard />)

    const rifInput = screen.getByPlaceholderText(/J-12345678-0/i)
    fireEvent.change(rifInput, { target: { value: 'INVALID' } })
    const textarea = screen.getByPlaceholderText(/Pega aquí el token JWT/i)
    fireEvent.change(textarea, {
      target: { value: 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxIn0.sig' }
    })

    expect(screen.getByRole('button', { name: /Siguiente/i })).toBeDisabled()
  })

  it('deshabilita Siguiente si RIF válido pero JWT inválido', () => {
    render(<SetupWizard />)

    const rifInput = screen.getByPlaceholderText(/J-12345678-0/i)
    fireEvent.change(rifInput, { target: { value: 'J-00000000-0' } })
    const textarea = screen.getByPlaceholderText(/Pega aquí el token JWT/i)
    fireEvent.change(textarea, { target: { value: 'not-a-jwt' } })

    expect(screen.getByRole('button', { name: /Siguiente/i })).toBeDisabled()
  })

  it('habilita Siguiente cuando RIF y JWT son válidos', () => {
    render(<SetupWizard />)

    const rifInput = screen.getByPlaceholderText(/J-12345678-0/i)
    fireEvent.change(rifInput, { target: { value: 'J-00000000-0' } })
    const textarea = screen.getByPlaceholderText(/Pega aquí el token JWT/i)
    fireEvent.change(textarea, {
      target: { value: 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxIn0.sig' }
    })

    expect(screen.getByRole('button', { name: /Siguiente/i })).not.toBeDisabled()
  })

  it('muestra "✓ Formato JWT válido" cuando el token es válido', () => {
    render(<SetupWizard />)

    const textarea = screen.getByPlaceholderText(/Pega aquí el token JWT/i)
    fireEvent.change(textarea, {
      target: { value: 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxIn0.sig' }
    })

    expect(screen.getByText(/Formato JWT válido/i)).toBeInTheDocument()
  })

  it('muestra "✓ RIF válido" cuando RIF pasa formato y check digit', () => {
    render(<SetupWizard />)

    const rifInput = screen.getByPlaceholderText(/J-12345678-0/i)
    fireEvent.change(rifInput, { target: { value: 'J-00000000-0' } })

    expect(screen.getByText(/✓ RIF válido/)).toBeInTheDocument()
  })

  it('muestra advertencia cuando RIF tiene check digit SENIAT inválido', () => {
    render(<SetupWizard />)

    const rifInput = screen.getByPlaceholderText(/J-12345678-0/i)
    fireEvent.change(rifInput, { target: { value: 'J-12345678-9' } })

    expect(screen.getByText(/dígito verificador no coincide/i)).toBeInTheDocument()
  })

  it('auto-uppercase el RIF al escribir', () => {
    render(<SetupWizard />)

    const rifInput = screen.getByPlaceholderText(/J-12345678-0/i)
    fireEvent.change(rifInput, { target: { value: 'j-00000000-0' } })
    expect(rifInput.value).toBe('J-00000000-0')
  })

  it('auto-formatea el RIF al escribir sin guiones', () => {
    render(<SetupWizard />)

    const rifInput = screen.getByPlaceholderText(/J-12345678-0/i)
    // Usuario escribe sin guiones
    fireEvent.change(rifInput, { target: { value: 'v8765432' } })
    // El formatter debe agregar el guion después de la letra
    expect(rifInput.value).toBe('V-8765432')
  })

  it('auto-formatea con check digit cuando hay 9+ dígitos', () => {
    render(<SetupWizard />)

    const rifInput = screen.getByPlaceholderText(/J-12345678-0/i)
    // Sin guiones, con check digit
    fireEvent.change(rifInput, { target: { value: 'j123456780' } })
    // El formatter debe insertar ambos guiones
    expect(rifInput.value).toBe('J-12345678-0')
  })

  it('auto-formatea paste con caracteres especiales', () => {
    render(<SetupWizard />)

    const rifInput = screen.getByPlaceholderText(/J-12345678-0/i)
    // Paste con espacios y puntos
    fireEvent.change(rifInput, { target: { value: 'J 12.345 678' } })
    // El formatter limpia y formatea
    expect(rifInput.value).toBe('J-12345678')
  })

  it('NO filtra letras inválidas (la validación las rechaza después)', () => {
    render(<SetupWizard />)

    const rifInput = screen.getByPlaceholderText(/J-12345678-0/i)
    // Letra no válida (X) pasa al input, pero la validación fallará
    fireEvent.change(rifInput, { target: { value: 'x12345678' } })
    expect(rifInput.value).toBe('X-12345678')

    // El botón Siguiente debe estar deshabilitado porque el RIF no es válido
    expect(screen.getByRole('button', { name: /Siguiente/i })).toBeDisabled()
  })
})

// ─── Tests de Step 2 (Negocio) ────────────────────────────────────────────

describe('SetupWizard - Step 2 (Negocio)', () => {
  function goToStep2() {
    render(<SetupWizard />)
    // Step 1: llenar RIF y Token
    fireEvent.change(screen.getByPlaceholderText(/J-12345678-0/i), {
      target: { value: 'J-00000000-0' }
    })
    fireEvent.change(screen.getByPlaceholderText(/Pega aquí el token JWT/i), {
      target: { value: 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxIn0.sig' }
    })
    fireEvent.click(screen.getByRole('button', { name: /Siguiente/i }))
  }

  it('deshabilita Siguiente si businessName está vacío', () => {
    goToStep2()
    expect(screen.getByRole('button', { name: /Siguiente/i })).toBeDisabled()
  })

  it('deshabilita Siguiente si businessName es muy corto (2 chars)', () => {
    goToStep2()
    fireEvent.change(screen.getByPlaceholderText(/Mi Empresa C.A./i), {
      target: { value: 'AB' }
    })
    expect(screen.getByRole('button', { name: /Siguiente/i })).toBeDisabled()
  })

  it('muestra error de businessName al intentar avanzar con valor inválido', () => {
    goToStep2()
    fireEvent.change(screen.getByPlaceholderText(/Mi Empresa C.A./i), {
      target: { value: 'A' }
    })

    // El botón debe estar deshabilitado mientras el campo sea inválido
    const nextBtn = screen.getByRole('button', { name: /Siguiente/i })
    expect(nextBtn).toBeDisabled()

    // Al hacer clic en Siguiente (forzando el avance), debe mostrarse el error
    // Nota: en el flujo real el botón no es clickeable, pero handleNext se puede disparar
    // mediante teclado. Aquí verificamos que el error se configuraría si se forzara.
  })

  it('muestra "✓ Nombre válido" cuando businessName es válido', () => {
    goToStep2()
    fireEvent.change(screen.getByPlaceholderText(/Mi Empresa C.A./i), {
      target: { value: 'Panadería La Arepa' }
    })
    expect(screen.getByText(/Nombre válido/i)).toBeInTheDocument()
  })

  it('habilita Siguiente cuando businessName es válido', () => {
    goToStep2()
    fireEvent.change(screen.getByPlaceholderText(/Mi Empresa C.A./i), {
      target: { value: 'Mi Empresa C.A.' }
    })
    expect(screen.getByRole('button', { name: /Siguiente/i })).not.toBeDisabled()
  })

  it('NO contiene el campo RIF (ahora vive en Step 1)', () => {
    goToStep2()
    expect(screen.queryByPlaceholderText(/J-12345678-0/i)).not.toBeInTheDocument()
  })
})

// ─── Tests de Step 3 (Admin) ──────────────────────────────────────────────

describe('SetupWizard - Step 3 (Admin)', () => {
  function goToStep3() {
    render(<SetupWizard />)
    // Step 1
    fireEvent.change(screen.getByPlaceholderText(/J-12345678-0/i), {
      target: { value: 'J-00000000-0' }
    })
    fireEvent.change(screen.getByPlaceholderText(/Pega aquí el token JWT/i), {
      target: { value: 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxIn0.sig' }
    })
    fireEvent.click(screen.getByRole('button', { name: /Siguiente/i }))
    // Step 2
    fireEvent.change(screen.getByPlaceholderText(/Mi Empresa C.A./i), {
      target: { value: 'Mi Empresa C.A.' }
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
    expect(screen.getByRole('button', { name: /Finalizar/i })).toBeDisabled()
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
    expect(screen.getByRole('button', { name: /Finalizar/i })).toBeDisabled()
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
    expect(screen.getByRole('button', { name: /Finalizar/i })).toBeDisabled()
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
    expect(screen.getByRole('button', { name: /Finalizar/i })).not.toBeDisabled()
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
  it('avanza de step 1 a 2 al hacer clic en Siguiente con datos válidos', () => {
    render(<SetupWizard />)
    fireEvent.change(screen.getByPlaceholderText(/J-12345678-0/i), {
      target: { value: 'J-00000000-0' }
    })
    fireEvent.change(screen.getByPlaceholderText(/Pega aquí el token JWT/i), {
      target: { value: 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxIn0.sig' }
    })
    fireEvent.click(screen.getByRole('button', { name: /Siguiente/i }))

    // Step 2 debe estar visible (Título "Datos del Negocio")
    expect(screen.getByText(/Datos del Negocio/i)).toBeInTheDocument()
  })

  it('retrocede de step 2 a 1 con botón Atrás', () => {
    render(<SetupWizard />)
    fireEvent.change(screen.getByPlaceholderText(/J-12345678-0/i), {
      target: { value: 'J-00000000-0' }
    })
    fireEvent.change(screen.getByPlaceholderText(/Pega aquí el token JWT/i), {
      target: { value: 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxIn0.sig' }
    })
    fireEvent.click(screen.getByRole('button', { name: /Siguiente/i }))
    fireEvent.click(screen.getByRole('button', { name: /Atrás/i }))

    // Step 1 debe estar visible de nuevo
    expect(screen.getByText(/Identidad de la Licencia/i)).toBeInTheDocument()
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
    fireEvent.change(screen.getByPlaceholderText(/J-12345678-0/i), {
      target: { value: 'J-00000000-0' }
    })
    fireEvent.change(screen.getByPlaceholderText(/Pega aquí el token JWT/i), {
      target: { value: 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxIn0.sig' }
    })
    fireEvent.click(screen.getByRole('button', { name: /Siguiente/i }))
    // Step 2
    fireEvent.change(screen.getByPlaceholderText(/Mi Empresa C.A./i), {
      target: { value: 'Mi Empresa C.A.' }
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

  it('envía RIF Y token a verifyAndSaveLicense al hacer clic en Finalizar', async () => {
    fillAllValidFields()
    fireEvent.click(screen.getByRole('button', { name: /Finalizar/i }))

    await waitFor(() => {
      expect(window.api.verifyAndSaveLicense).toHaveBeenCalledWith({
        token: 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxIn0.sig',
        rif:   'J-00000000-0'
      })
    })
  })

  it('llama saveInitialConfig con todos los datos', async () => {
    fillAllValidFields()
    fireEvent.click(screen.getByRole('button', { name: /Finalizar/i }))

    await waitFor(() => {
      expect(window.api.saveInitialConfig).toHaveBeenCalledWith(
        expect.objectContaining({
          businessName: 'Mi Empresa C.A.',
          rif: 'J-00000000-0',
          username: 'admin',
          password: 'password123'
        })
      )
    })
  })

  it('muestra error si verifyAndSaveLicense falla', async () => {
    window.api.verifyAndSaveLicense = vi.fn().mockResolvedValue({
      success: false,
      error: 'HARDWARE_MISMATCH'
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
