/**
 * @vitest-environment jsdom
 *
 * Tests del SetupWizard.
 * Cubre:
 *   - Step 1 (Identidad de Licencia): Machine ID + RIF + Token JWT (validacion profunda)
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

// ─── Helpers para construir JWTs de test ──────────────────────────────────

const TEST_HARDWARE_ID = 'a'.repeat(64)
const TEST_RIF = 'J-00000000-0'

function b64url(obj) {
  return btoa(JSON.stringify(obj))
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
}

function makeJwt({ businessId = TEST_RIF, hwId = TEST_HARDWARE_ID, exp, alg = 'RS256' } = {}) {
  const header = b64url({ alg, typ: 'JWT' })
  const payload = b64url({ businessId, hwId, iat: Math.floor(Date.now() / 1000), exp })
  return `${header}.${payload}.signature`
}

const VALID_JWT = makeJwt()

beforeEach(() => {
  global.window = global.window || {}
  global.window.api = {
    getHardwareId:         vi.fn().mockResolvedValue({ success: true, data: TEST_HARDWARE_ID }),
    verifyLicense:         vi.fn().mockResolvedValue({ success: true, data: { licenseType: 'lifetime' } }),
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
      expect(screen.getByText(TEST_HARDWARE_ID)).toBeInTheDocument()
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
    fireEvent.change(textarea, { target: { value: VALID_JWT } })

    const nextBtn = screen.getByRole('button', { name: /Siguiente/i })
    expect(nextBtn).toBeDisabled()
  })

  it('deshabilita Siguiente si JWT válido pero RIF inválido', () => {
    render(<SetupWizard />)

    const rifInput = screen.getByPlaceholderText(/J-12345678-0/i)
    fireEvent.change(rifInput, { target: { value: 'INVALID' } })
    const textarea = screen.getByPlaceholderText(/Pega aquí el token JWT/i)
    fireEvent.change(textarea, { target: { value: VALID_JWT } })

    expect(screen.getByRole('button', { name: /Siguiente/i })).toBeDisabled()
  })

  it('deshabilita Siguiente si RIF válido pero JWT sin estructura', () => {
    render(<SetupWizard />)

    const rifInput = screen.getByPlaceholderText(/J-12345678/i)
    fireEvent.change(rifInput, { target: { value: TEST_RIF } })
    const textarea = screen.getByPlaceholderText(/Pega aquí el token JWT/i)
    fireEvent.change(textarea, { target: { value: 'not-a-jwt' } })

    expect(screen.getByRole('button', { name: /Siguiente/i })).toBeDisabled()
  })

  it('deshabilita Siguiente si token con businessId diferente al RIF', () => {
    render(<SetupWizard />)

    const rifInput = screen.getByPlaceholderText(/J-12345678/i)
    fireEvent.change(rifInput, { target: { value: TEST_RIF } })
    const textarea = screen.getByPlaceholderText(/Pega aquí el token JWT/i)
    const wrongBizJwt = makeJwt({ businessId: 'V-99999999-9' })
    fireEvent.change(textarea, { target: { value: wrongBizJwt } })

    expect(screen.getByRole('button', { name: /Siguiente/i })).toBeDisabled()
  })

  it('deshabilita Siguiente si token con hwId diferente a esta máquina', async () => {
    render(<SetupWizard />)

    // Esperar a que el hardwareId se cargue
    await waitFor(() => {
      expect(screen.getByText(TEST_HARDWARE_ID)).toBeInTheDocument()
    })

    const rifInput = screen.getByPlaceholderText(/J-12345678-0/i)
    fireEvent.change(rifInput, { target: { value: TEST_RIF } })
    const textarea = screen.getByPlaceholderText(/Pega aquí el token JWT/i)
    const wrongHwJwt = makeJwt({ hwId: 'b'.repeat(64) })
    fireEvent.change(textarea, { target: { value: wrongHwJwt } })

    expect(screen.getByRole('button', { name: /Siguiente/i })).toBeDisabled()
  })

  it('deshabilita Siguiente si token expirado', () => {
    render(<SetupWizard />)

    const rifInput = screen.getByPlaceholderText(/J-12345678/i)
    fireEvent.change(rifInput, { target: { value: TEST_RIF } })
    const textarea = screen.getByPlaceholderText(/Pega aquí el token JWT/i)
    const expiredJwt = makeJwt({ exp: Math.floor(Date.now() / 1000) - 3600 })
    fireEvent.change(textarea, { target: { value: expiredJwt } })

    expect(screen.getByRole('button', { name: /Siguiente/i })).toBeDisabled()
  })

  it('deshabilita Siguiente si token con algoritmo diferente a RS256', () => {
    render(<SetupWizard />)

    const rifInput = screen.getByPlaceholderText(/J-12345678/i)
    fireEvent.change(rifInput, { target: { value: TEST_RIF } })
    const textarea = screen.getByPlaceholderText(/Pega aquí el token JWT/i)
    const hsJwt = makeJwt({ alg: 'HS256' })
    fireEvent.change(textarea, { target: { value: hsJwt } })

    expect(screen.getByRole('button', { name: /Siguiente/i })).toBeDisabled()
  })

  it('habilita Siguiente cuando RIF y JWT son válidos', () => {
    render(<SetupWizard />)

    const rifInput = screen.getByPlaceholderText(/J-12345678/i)
    fireEvent.change(rifInput, { target: { value: TEST_RIF } })
    const textarea = screen.getByPlaceholderText(/Pega aquí el token JWT/i)
    fireEvent.change(textarea, { target: { value: VALID_JWT } })

    expect(screen.getByRole('button', { name: /Siguiente/i })).not.toBeDisabled()
  })

  it('muestra "✓ Formato JWT válido" cuando el token es válido', () => {
    render(<SetupWizard />)

    const textarea = screen.getByPlaceholderText(/Pega aquí el token JWT/i)
    fireEvent.change(textarea, { target: { value: VALID_JWT } })

    expect(screen.getByText(/Formato JWT válido/i)).toBeInTheDocument()
  })

  it('muestra "✓ RIF válido" cuando RIF tiene formato válido', () => {
    render(<SetupWizard />)

    const rifInput = screen.getByPlaceholderText(/J-12345678/i)
    fireEvent.change(rifInput, { target: { value: 'J-00000000-0' } })

    expect(screen.getByText(/✓ RIF válido/)).toBeInTheDocument()
  })

  it('muestra "✓ RIF válido" incluso cuando el check digit SENIAT es inválido (ya no se valida)', () => {
    render(<SetupWizard />)

    const rifInput = screen.getByPlaceholderText(/J-12345678/i)
    fireEvent.change(rifInput, { target: { value: 'J-12345678-9' } })

    // J-12345678-9 tiene formato válido (cumple regex), aunque el check digit
    // no coincide con el algoritmo SENIAT. Esto se permite para no bloquear
    // negocios sin RIF formal.
    expect(screen.getByText(/✓ RIF válido/)).toBeInTheDocument()
  })

  it('auto-uppercase el RIF al escribir', () => {
    render(<SetupWizard />)

    const rifInput = screen.getByPlaceholderText(/J-12345678/i)
    fireEvent.change(rifInput, { target: { value: 'j-00000000-0' } })
    expect(rifInput.value).toBe('J-00000000-0')
  })

  it('auto-formatea el RIF al escribir sin guiones', () => {
    render(<SetupWizard />)

    const rifInput = screen.getByPlaceholderText(/J-12345678/i)
    fireEvent.change(rifInput, { target: { value: 'v8765432' } })
    expect(rifInput.value).toBe('V-8765432')
  })

  it('auto-formatea con check digit cuando hay 9+ dígitos', () => {
    render(<SetupWizard />)

    const rifInput = screen.getByPlaceholderText(/J-12345678/i)
    fireEvent.change(rifInput, { target: { value: 'j123456780' } })
    expect(rifInput.value).toBe('J-12345678-0')
  })

  it('auto-formatea paste con caracteres especiales', () => {
    render(<SetupWizard />)

    const rifInput = screen.getByPlaceholderText(/J-12345678/i)
    fireEvent.change(rifInput, { target: { value: 'J 12.345 678' } })
    expect(rifInput.value).toBe('J-12345678')
  })

  it('muestra warning inline cuando businessId no coincide', () => {
    render(<SetupWizard />)

    const rifInput = screen.getByPlaceholderText(/J-12345678/i)
    fireEvent.change(rifInput, { target: { value: TEST_RIF } })
    const textarea = screen.getByPlaceholderText(/Pega aquí el token JWT/i)
    const wrongBizJwt = makeJwt({ businessId: 'V-99999999-9' })
    fireEvent.change(textarea, { target: { value: wrongBizJwt } })

    expect(screen.getByText(/El token no corresponde a este RIF/)).toBeInTheDocument()
  })

  it('muestra warning inline cuando hwId no coincide', async () => {
    render(<SetupWizard />)

    // Esperar a que el hardwareId se cargue
    await waitFor(() => {
      expect(screen.getByText(TEST_HARDWARE_ID)).toBeInTheDocument()
    })

    const rifInput = screen.getByPlaceholderText(/J-12345678-0/i)
    fireEvent.change(rifInput, { target: { value: TEST_RIF } })
    const textarea = screen.getByPlaceholderText(/Pega aquí el token JWT/i)
    const wrongHwJwt = makeJwt({ hwId: 'b'.repeat(64) })
    fireEvent.change(textarea, { target: { value: wrongHwJwt } })

    expect(screen.getByText(/El token fue generado para otro equipo/)).toBeInTheDocument()
  })

  it('muestra warning inline cuando token está expirado', () => {
    render(<SetupWizard />)

    const rifInput = screen.getByPlaceholderText(/J-12345678/i)
    fireEvent.change(rifInput, { target: { value: TEST_RIF } })
    const textarea = screen.getByPlaceholderText(/Pega aquí el token JWT/i)
    const expiredJwt = makeJwt({ exp: Math.floor(Date.now() / 1000) - 3600 })
    fireEvent.change(textarea, { target: { value: expiredJwt } })

    expect(screen.getByText(/El token ha expirado/)).toBeInTheDocument()
  })

  it('muestra warning inline cuando algoritmo no es RS256', () => {
    render(<SetupWizard />)

    const rifInput = screen.getByPlaceholderText(/J-12345678/i)
    fireEvent.change(rifInput, { target: { value: TEST_RIF } })
    const textarea = screen.getByPlaceholderText(/Pega aquí el token JWT/i)
    const hsJwt = makeJwt({ alg: 'HS256' })
    fireEvent.change(textarea, { target: { value: hsJwt } })

    expect(screen.getByText(/Algoritmo no soportado/)).toBeInTheDocument()
  })

  it('muestra "✓ Token verificado" cuando todo es válido', () => {
    render(<SetupWizard />)

    const rifInput = screen.getByPlaceholderText(/J-12345678/i)
    fireEvent.change(rifInput, { target: { value: TEST_RIF } })
    const textarea = screen.getByPlaceholderText(/Pega aquí el token JWT/i)
    fireEvent.change(textarea, { target: { value: VALID_JWT } })

    expect(screen.getByText(/Token verificado para este RIF y este equipo/)).toBeInTheDocument()
  })
})

// ─── Tests de Step 2 (Negocio) ────────────────────────────────────────────

describe('SetupWizard - Step 2 (Negocio)', () => {
  async function goToStep2() {
    render(<SetupWizard />)
    // Esperar hardwareId
    await waitFor(() => {
      expect(screen.getByText(TEST_HARDWARE_ID)).toBeInTheDocument()
    })
    // Step 1: llenar RIF y Token con valores validos
    fireEvent.change(screen.getByPlaceholderText(/J-12345678/i), {
      target: { value: TEST_RIF }
    })
    fireEvent.change(screen.getByPlaceholderText(/Pega aquí el token JWT/i), {
      target: { value: VALID_JWT }
    })
    // Siguiente: ahora es async (backend verify)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Siguiente/i }))
    })
    // Esperar a que aparezca el Step 2
    await waitFor(() => {
      expect(screen.getByText(/Datos del Negocio/i)).toBeInTheDocument()
    })
  }

  it('deshabilita Siguiente si businessName está vacío', async () => {
    await goToStep2()
    expect(screen.getByRole('button', { name: /Siguiente/i })).toBeDisabled()
  })

  it('deshabilita Siguiente si businessName es muy corto (2 chars)', async () => {
    await goToStep2()
    fireEvent.change(screen.getByPlaceholderText(/Mi Empresa C.A./i), {
      target: { value: 'AB' }
    })
    expect(screen.getByRole('button', { name: /Siguiente/i })).toBeDisabled()
  })

  it('muestra error de businessName al intentar avanzar con valor inválido', async () => {
    await goToStep2()
    fireEvent.change(screen.getByPlaceholderText(/Mi Empresa C.A./i), {
      target: { value: 'A' }
    })

    // El botón debe estar deshabilitado mientras el campo sea inválido
    const nextBtn = screen.getByRole('button', { name: /Siguiente/i })
    expect(nextBtn).toBeDisabled()
  })

  it('muestra "✓ Nombre válido" cuando businessName es válido', async () => {
    await goToStep2()
    fireEvent.change(screen.getByPlaceholderText(/Mi Empresa C.A./i), {
      target: { value: 'Panadería La Arepa' }
    })
    expect(screen.getByText(/Nombre válido/i)).toBeInTheDocument()
  })

  it('habilita Siguiente cuando businessName es válido', async () => {
    await goToStep2()
    fireEvent.change(screen.getByPlaceholderText(/Mi Empresa C.A./i), {
      target: { value: 'Mi Empresa C.A.' }
    })
    expect(screen.getByRole('button', { name: /Siguiente/i })).not.toBeDisabled()
  })

  it('NO contiene el campo RIF (ahora vive en Step 1)', async () => {
    await goToStep2()
    expect(screen.queryByPlaceholderText(/J-12345678/i)).not.toBeInTheDocument()
  })
})

// ─── Tests de Step 3 (Admin) ──────────────────────────────────────────────

describe('SetupWizard - Step 3 (Admin)', () => {
  async function goToStep3() {
    render(<SetupWizard />)
    await waitFor(() => {
      expect(screen.getByText(TEST_HARDWARE_ID)).toBeInTheDocument()
    })
    // Step 1
    fireEvent.change(screen.getByPlaceholderText(/J-12345678/i), {
      target: { value: TEST_RIF }
    })
    fireEvent.change(screen.getByPlaceholderText(/Pega aquí el token JWT/i), {
      target: { value: VALID_JWT }
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Siguiente/i }))
    })
    await waitFor(() => {
      expect(screen.getByText(/Datos del Negocio/i)).toBeInTheDocument()
    })
    // Step 2
    fireEvent.change(screen.getByPlaceholderText(/Mi Empresa C.A./i), {
      target: { value: 'Mi Empresa C.A.' }
    })
    fireEvent.click(screen.getByRole('button', { name: /Siguiente/i }))
  }

  it('deshabilita Finalizar si username es muy corto', async () => {
    await goToStep3()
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

  it('deshabilita Finalizar si password es muy corto', async () => {
    await goToStep3()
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

  it('deshabilita Finalizar si las contraseñas no coinciden', async () => {
    await goToStep3()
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

  it('habilita Finalizar cuando todos los campos son válidos', async () => {
    await goToStep3()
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

  it('muestra barra de fuerza de password al escribir', async () => {
    await goToStep3()
    const passwordInput = screen.getByPlaceholderText(/Mínimo 8 caracteres/i)
    fireEvent.change(passwordInput, { target: { value: 'MiPass123!' } })
    expect(screen.getByText(/Muy fuerte/i)).toBeInTheDocument()
  })

  it('muestra "✓ Las contraseñas coinciden" cuando coinciden', async () => {
    await goToStep3()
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
  it('avanza de step 1 a 2 al hacer clic en Siguiente con datos válidos', async () => {
    render(<SetupWizard />)
    await waitFor(() => {
      expect(screen.getByText(TEST_HARDWARE_ID)).toBeInTheDocument()
    })
    fireEvent.change(screen.getByPlaceholderText(/J-12345678/i), {
      target: { value: TEST_RIF }
    })
    fireEvent.change(screen.getByPlaceholderText(/Pega aquí el token JWT/i), {
      target: { value: VALID_JWT }
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Siguiente/i }))
    })

    // Step 2 debe estar visible (Título "Datos del Negocio")
    await waitFor(() => {
      expect(screen.getByText(/Datos del Negocio/i)).toBeInTheDocument()
    })
  })

  it('retrocede de step 2 a 1 con botón Atrás', async () => {
    render(<SetupWizard />)
    await waitFor(() => {
      expect(screen.getByText(TEST_HARDWARE_ID)).toBeInTheDocument()
    })
    fireEvent.change(screen.getByPlaceholderText(/J-12345678/i), {
      target: { value: TEST_RIF }
    })
    fireEvent.change(screen.getByPlaceholderText(/Pega aquí el token JWT/i), {
      target: { value: VALID_JWT }
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Siguiente/i }))
    })
    await waitFor(() => {
      expect(screen.getByText(/Datos del Negocio/i)).toBeInTheDocument()
    })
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
  async function fillAllValidFields() {
    render(<SetupWizard />)
    await waitFor(() => {
      expect(screen.getByText(TEST_HARDWARE_ID)).toBeInTheDocument()
    })
    // Step 1
    fireEvent.change(screen.getByPlaceholderText(/J-12345678/i), {
      target: { value: TEST_RIF }
    })
    fireEvent.change(screen.getByPlaceholderText(/Pega aquí el token JWT/i), {
      target: { value: VALID_JWT }
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Siguiente/i }))
    })
    await waitFor(() => {
      expect(screen.getByText(/Datos del Negocio/i)).toBeInTheDocument()
    })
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

  it('Siguiente en Step 1 llama verifyLicense del backend (firma RSA)', async () => {
    render(<SetupWizard />)
    await waitFor(() => {
      expect(screen.getByText(TEST_HARDWARE_ID)).toBeInTheDocument()
    })
    fireEvent.change(screen.getByPlaceholderText(/J-12345678/i), {
      target: { value: TEST_RIF }
    })
    fireEvent.change(screen.getByPlaceholderText(/Pega aquí el token JWT/i), {
      target: { value: VALID_JWT }
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Siguiente/i }))
    })

    await waitFor(() => {
      expect(window.api.verifyLicense).toHaveBeenCalledWith({
        token: VALID_JWT,
        rif:   TEST_RIF
      })
    })
  })

  it('Siguiente en Step 1 muestra error moderno si el backend rechaza el token', async () => {
    window.api.verifyLicense = vi.fn().mockResolvedValue({
      success: false,
      error: 'INVALID'
    })

    render(<SetupWizard />)
    await waitFor(() => {
      expect(screen.getByText(TEST_HARDWARE_ID)).toBeInTheDocument()
    })
    fireEvent.change(screen.getByPlaceholderText(/J-12345678/i), {
      target: { value: TEST_RIF }
    })
    fireEvent.change(screen.getByPlaceholderText(/Pega aquí el token JWT/i), {
      target: { value: VALID_JWT }
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Siguiente/i }))
    })

    await waitFor(() => {
      expect(screen.getByText(/No se pudo activar la licencia/i)).toBeInTheDocument()
    })
    // Se queda en Step 1
    expect(screen.getByText(/Identidad de la Licencia/i)).toBeInTheDocument()
  })

  it('Siguiente muestra spinner durante la verificación backend', async () => {
    let resolveVerify
    window.api.verifyLicense = vi.fn().mockReturnValue(
      new Promise((resolve) => { resolveVerify = resolve })
    )

    render(<SetupWizard />)
    await waitFor(() => {
      expect(screen.getByText(TEST_HARDWARE_ID)).toBeInTheDocument()
    })
    fireEvent.change(screen.getByPlaceholderText(/J-12345678/i), {
      target: { value: TEST_RIF }
    })
    fireEvent.change(screen.getByPlaceholderText(/Pega aquí el token JWT/i), {
      target: { value: VALID_JWT }
    })
    fireEvent.click(screen.getByRole('button', { name: /Siguiente/i }))

    // Mientras la promesa no se resuelve, debe mostrar el texto
    await waitFor(() => {
      expect(screen.getByText(/Verificando licencia/i)).toBeInTheDocument()
    })
    // El botón debe estar deshabilitado
    expect(screen.getByRole('button', { name: /Verificando licencia/i })).toBeDisabled()

    // Resolvemos la promesa
    await act(async () => {
      resolveVerify({ success: true, data: { licenseType: 'lifetime' } })
    })
  })

  it('envía RIF Y token a verifyAndSaveLicense al hacer clic en Finalizar', async () => {
    await fillAllValidFields()
    fireEvent.click(screen.getByRole('button', { name: /Finalizar/i }))

    await waitFor(() => {
      expect(window.api.verifyAndSaveLicense).toHaveBeenCalledWith({
        token: VALID_JWT,
        rif:   TEST_RIF
      })
    })
  })

  it('llama saveInitialConfig con todos los datos', async () => {
    await fillAllValidFields()
    fireEvent.click(screen.getByRole('button', { name: /Finalizar/i }))

    await waitFor(() => {
      expect(window.api.saveInitialConfig).toHaveBeenCalledWith(
        expect.objectContaining({
          businessName: 'Mi Empresa C.A.',
          rif: TEST_RIF,
          username: 'admin',
          password: 'password123'
        })
      )
    })
  })

  it('muestra error moderno (gradiente + icono) si verifyAndSaveLicense falla', async () => {
    window.api.verifyAndSaveLicense = vi.fn().mockResolvedValue({
      success: false,
      error: 'HARDWARE_MISMATCH'
    })

    await fillAllValidFields()
    fireEvent.click(screen.getByRole('button', { name: /Finalizar/i }))

    await waitFor(() => {
      expect(screen.getByText(/No se pudo activar la licencia/i)).toBeInTheDocument()
      expect(screen.getByText(/otro equipo/i)).toBeInTheDocument()
    })
    expect(window.api.saveInitialConfig).not.toHaveBeenCalled()
  })

  it('muestra mensaje amigable para código INVALID', async () => {
    window.api.verifyAndSaveLicense = vi.fn().mockResolvedValue({
      success: false,
      error: 'INVALID'
    })

    await fillAllValidFields()
    fireEvent.click(screen.getByRole('button', { name: /Finalizar/i }))

    await waitFor(() => {
      expect(screen.getByText(/El token no es válido/i)).toBeInTheDocument()
    })
  })

  it('muestra error si saveInitialConfig falla', async () => {
    window.api.saveInitialConfig = vi.fn().mockResolvedValue({
      success: false,
      error: 'Error al guardar'
    })

    await fillAllValidFields()
    fireEvent.click(screen.getByRole('button', { name: /Finalizar/i }))

    await waitFor(() => {
      expect(screen.getByText(/Error al guardar/i)).toBeInTheDocument()
    })
  })

  it('permite cerrar el error con el botón X', async () => {
    window.api.verifyAndSaveLicense = vi.fn().mockResolvedValue({
      success: false,
      error: 'INVALID'
    })

    await fillAllValidFields()
    fireEvent.click(screen.getByRole('button', { name: /Finalizar/i }))

    await waitFor(() => {
      expect(screen.getByText(/No se pudo activar la licencia/i)).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('button', { name: /Cerrar error/i }))
    expect(screen.queryByText(/No se pudo activar la licencia/i)).not.toBeInTheDocument()
  })
})
