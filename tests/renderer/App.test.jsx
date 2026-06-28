/**
 * @vitest-environment jsdom
 *
 * Tests del flujo de inicialización de App.jsx.
 * Cubre el fix del bug "PC virgen atrapada en LicenseLockScreen":
 *   - initializeApp consulta checkSetupStatus ANTES de checkLicenseStatus
 *   - Si la app nunca fue configurada, muestra SetupWizard directamente
 *   - Si ya está configurada y la licencia es válida, muestra Login
 *   - Si ya está configurada y la licencia es inválida, muestra LicenseLockScreen
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import App from '../../src/renderer/src/App'

// ─── Mocks de los componentes hijos para aislar App ────────────────────────

vi.mock('../../src/renderer/src/components/SetupWizard', () => ({
  default: () => <div data-testid="setup-wizard">SetupWizard</div>
}))
vi.mock('../../src/renderer/src/components/LoginScreen', () => ({
  default: () => <div data-testid="login-screen">LoginScreen</div>
}))
vi.mock('../../src/renderer/src/components/Dashboard', () => ({
  default: () => <div data-testid="dashboard">Dashboard</div>
}))
vi.mock('../../src/renderer/src/components/auth/LicenseLockScreen', () => ({
  default: ({ reason }) => <div data-testid="license-lock">LicenseLock: {reason}</div>
}))

beforeEach(() => {
  global.window = global.window || {}
  global.window.api = {
    checkSetupStatus:   vi.fn(),
    checkLicenseStatus: vi.fn(),
    getHardwareId:      vi.fn().mockResolvedValue({ success: true, data: 'a'.repeat(64) })
  }
})

afterEach(() => {
  vi.clearAllMocks()
})

// ─── Tests del flujo initializeApp ────────────────────────────────────────

describe('App.initializeApp — primera instalación', () => {
  it('muestra SetupWizard cuando checkSetupStatus retorna isConfigured: false', async () => {
    window.api.checkSetupStatus = vi.fn().mockResolvedValue({
      success: true,
      data: { isConfigured: false }
    })

    render(<App />)

    await waitFor(() => {
      expect(screen.getByTestId('setup-wizard')).toBeInTheDocument()
    })
    expect(window.api.checkLicenseStatus).not.toHaveBeenCalled()
  })

  it('muestra SetupWizard cuando checkSetupStatus falla', async () => {
    window.api.checkSetupStatus = vi.fn().mockResolvedValue({
      success: false,
      error: 'DB no inicializada'
    })

    render(<App />)

    await waitFor(() => {
      expect(screen.getByTestId('setup-wizard')).toBeInTheDocument()
    })
    expect(window.api.checkLicenseStatus).not.toHaveBeenCalled()
  })

  it('muestra SetupWizard cuando checkSetupStatus rechaza (excepción)', async () => {
    window.api.checkSetupStatus = vi.fn().mockRejectedValue(new Error('Network error'))

    render(<App />)

    await waitFor(() => {
      expect(screen.getByTestId('setup-wizard')).toBeInTheDocument()
    })
  })
})

describe('App.initializeApp — ya configurado', () => {
  it('muestra Login cuando ya está configurado Y licencia válida', async () => {
    window.api.checkSetupStatus = vi.fn().mockResolvedValue({
      success: true,
      data: { isConfigured: true }
    })
    window.api.checkLicenseStatus = vi.fn().mockResolvedValue({
      success: true,
      data: { isValid: true, reason: 'VALID', lifetime: true }
    })

    render(<App />)

    await waitFor(() => {
      expect(screen.getByTestId('login-screen')).toBeInTheDocument()
    })
  })

  it('muestra LicenseLockScreen cuando ya está configurado Y licencia inválida', async () => {
    window.api.checkSetupStatus = vi.fn().mockResolvedValue({
      success: true,
      data: { isConfigured: true }
    })
    window.api.checkLicenseStatus = vi.fn().mockResolvedValue({
      success: true,
      data: { isValid: false, reason: 'EXPIRED', lifetime: false }
    })

    render(<App />)

    await waitFor(() => {
      expect(screen.getByTestId('license-lock')).toBeInTheDocument()
    })
    expect(screen.getByTestId('license-lock')).toHaveTextContent('EXPIRED')
  })

  it('muestra LicenseLockScreen cuando checkLicenseStatus falla', async () => {
    window.api.checkSetupStatus = vi.fn().mockResolvedValue({
      success: true,
      data: { isConfigured: true }
    })
    window.api.checkLicenseStatus = vi.fn().mockResolvedValue({
      success: false,
      error: 'DB error'
    })

    render(<App />)

    await waitFor(() => {
      expect(screen.getByTestId('license-lock')).toBeInTheDocument()
    })
    expect(screen.getByTestId('license-lock')).toHaveTextContent('INVALID')
  })
})

describe('App.initializeApp — orden de llamadas', () => {
  it('llama checkSetupStatus ANTES de checkLicenseStatus', async () => {
    const callOrder = []
    window.api.checkSetupStatus = vi.fn().mockImplementation(() => {
      callOrder.push('checkSetupStatus')
      return Promise.resolve({ success: true, data: { isConfigured: true } })
    })
    window.api.checkLicenseStatus = vi.fn().mockImplementation(() => {
      callOrder.push('checkLicenseStatus')
      return Promise.resolve({ success: true, data: { isValid: true, reason: 'VALID' } })
    })

    render(<App />)

    await waitFor(() => {
      expect(screen.getByTestId('login-screen')).toBeInTheDocument()
    })

    // checkSetupStatus debe ser la primera llamada, antes que checkLicenseStatus
    expect(callOrder[0]).toBe('checkSetupStatus')
    expect(callOrder).toContain('checkLicenseStatus')
    expect(callOrder.indexOf('checkSetupStatus')).toBeLessThan(callOrder.indexOf('checkLicenseStatus'))
  })
})

describe('App — pantalla de carga inicial', () => {
  it('muestra spinner mientras verifica estado (licenseStatus es null)', () => {
    window.api.checkSetupStatus = vi.fn().mockReturnValue(new Promise(() => {})) // nunca resuelve

    render(<App />)

    expect(screen.getByText(/Verificando licencia/i)).toBeInTheDocument()
  })
})
