import { contextBridge, ipcRenderer } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'

/**
 * APIs personalizadas expuestas al renderer bajo window.api.
 * Ningún método aquí debe recibir parámetros del renderer sin validarlos
 * antes de pasarlos al proceso principal.
 */
const api = {
  /**
   * Tarea 0: Solicita la huella de hardware al proceso principal.
   * No acepta parámetros externos; retorna la respuesta estructurada { success, data?, error? }.
   * @returns {Promise<{ success: boolean, data?: string, error?: string }>}
   */
  getHardwareId: () => ipcRenderer.invoke('get-hardware-id')
}

// Expone las APIs al renderer de forma segura usando contextBridge.
// Si el aislamiento de contexto está desactivado, se asignan directamente al objeto window.
if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', electronAPI)
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error(error)
  }
} else {
  window.electron = electronAPI
  window.api = api
}
