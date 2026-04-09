import { create } from 'zustand'

/**
 * Store global de la aplicación.
 * Controla la vista activa, el usuario autenticado y la tasa de cambio activa.
 *
 * Vistas posibles:
 *   'loading'   → verificando estado de configuración al arrancar
 *   'wizard'    → primer arranque, mostrando el SetupWizard
 *   'login'     → app configurada, mostrando pantalla de login
 *   'dashboard' → usuario autenticado, mostrando el sistema principal
 */
export const useAppStore = create((set) => ({
  // Vista actual de la aplicación
  view: 'loading',

  // Usuario autenticado actualmente; null si no hay sesión activa
  currentUser: null,

  // Tasa de cambio BCV activa; se carga al entrar al dashboard
  currentRate: { rate: 0, createdAt: null, updatedBy: null },

  // Cambia la vista activa
  setView: (view) => set({ view }),

  // Guarda el usuario autenticado y redirige al dashboard
  login: (user) => set({ currentUser: user, view: 'dashboard' }),

  // Limpia la sesión y regresa a la pantalla de login
  logout: () => set({ currentUser: null, view: 'login' }),

  // Actualiza la tasa de cambio en el store desde cualquier componente
  setCurrentRate: (rateData) => set({ currentRate: rateData }),

  /**
   * Carga la tasa de cambio actual desde el proceso principal via IPC.
   * Se llama al montar el Dashboard y después de cada actualización.
   */
  fetchCurrentRate: async () => {
    const response = await window.api.getCurrentRate()
    if (response.success) {
      set({ currentRate: response.data })
    }
  }
}))
