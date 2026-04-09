import { create } from 'zustand'

/**
 * Store global de la aplicación.
 * Controla la vista activa y el estado de configuración inicial.
 *
 * Vistas posibles:
 *   'loading'  → verificando estado de configuración al arrancar
 *   'wizard'   → primer arranque, mostrando el SetupWizard
 *   'login'    → app configurada, mostrando pantalla de login
 */
export const useAppStore = create((set) => ({
  // Vista actual de la aplicación
  view: 'loading',

  // Acción para cambiar la vista activa
  setView: (view) => set({ view })
}))
