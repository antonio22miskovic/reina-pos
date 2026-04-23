import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  test: {
    // Configura el entorno jsdom para tests de componentes React
    environmentMatchGlobs: [
      ['tests/renderer/components/**', 'jsdom']
    ],
    // Archivo de setup que registra los matchers de jest-dom
    setupFiles: ['tests/renderer/setup.js'],
    // Hace que expect, vi, etc. estén disponibles globalmente sin importar
    globals: true
  }
})
