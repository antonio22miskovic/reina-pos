import { create } from 'zustand'

/**
 * Store global de la aplicación.
 * Controla la vista activa y el usuario autenticado.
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

  // Cambia la vista activa
  setView: (view) => set({ view }),

  // Guarda el usuario autenticado y redirige al dashboard
  login: (user) => set({ currentUser: user, view: 'dashboard' }),

  // Limpia la sesión y regresa a la pantalla de login
  logout: () => set({ currentUser: null, view: 'login' })
}))
