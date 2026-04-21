import { create } from 'zustand'

/**
 * Store global de la aplicación.
 * Controla la vista activa, el usuario autenticado, la tasa de cambio
 * y el turno de caja activo.
 *
 * Vistas posibles:
 *   'loading'   → verificando estado de configuración al arrancar
 *   'wizard'    → primer arranque, mostrando el SetupWizard
 *   'login'     → app configurada, mostrando pantalla de login
 *   'dashboard' → usuario autenticado, mostrando el sistema principal
 */
export const useAppStore = create((set, get) => ({
  // Vista actual de la aplicación
  view: 'loading',

  // Usuario autenticado actualmente; null si no hay sesión activa
  currentUser: null,

  // Tasa de cambio BCV activa; se carga al entrar al dashboard
  currentRate: { rate: 0, createdAt: null, updatedBy: null },

  // Turno de caja activo; null si no hay turno abierto
  activeShift: null,

  // Cliente identificado en el POS actualmente; null si no hay cliente seleccionado
  activeCustomer: null,

  // Cambia la vista activa
  setView: (view) => set({ view }),

  // Guarda el usuario autenticado y redirige al dashboard
  login: (user) => set({ currentUser: user, view: 'dashboard' }),

  // Limpia la sesión, el turno activo y regresa al login
  logout: () => set({ currentUser: null, activeShift: null, activeCustomer: null, view: 'login' }),

  // Actualiza la tasa de cambio en el store
  setCurrentRate: (rateData) => set({ currentRate: rateData }),

  // Actualiza el turno activo en el store
  setActiveShift: (shift) => set({ activeShift: shift }),

  // Establece o limpia el cliente activo en el POS
  setActiveCustomer: (customer) => set({ activeCustomer: customer }),

  /**
   * Carga la tasa de cambio actual desde el proceso principal via IPC.
   */
  fetchCurrentRate: async () => {
    const response = await window.api.getCurrentRate()
    if (response.success) {
      set({ currentRate: response.data })
    }
  },

  /**
   * Consulta si el usuario actual tiene un turno abierto y lo guarda en el store.
   * Se llama al montar el Dashboard.
   */
  fetchActiveShift: async () => {
    const { currentUser } = get()
    if (!currentUser) return

    const response = await window.api.getActiveShift({ userId: currentUser.id })
    if (response.success) {
      set({ activeShift: response.data })
    }
  }
}))
