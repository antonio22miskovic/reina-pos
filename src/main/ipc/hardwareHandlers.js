import { ipcMain } from 'electron'
import { SerialPort } from 'serialport'
import { ReadlineParser } from '@serialport/parser-readline'

/**
 * Referencia global al puerto serie activo.
 * Solo puede haber una balanza conectada a la vez.
 */
let activePort = null
let activeParser = null

/**
 * Referencia a la ventana principal para emitir eventos al renderer.
 * Se inyecta al registrar los handlers.
 */
let mainWindowRef = null

/**
 * Extrae el valor numérico de peso de un string crudo de la balanza.
 * Soporta formatos comunes: " 1.250 kg", "1250g", "  0.500\r\n", etc.
 * @param {string} raw - String crudo recibido del puerto serie
 * @returns {number|null} Peso en kg redondeado a 3 decimales, o null si no parseable
 */
function parseWeight(raw) {
  if (!raw || typeof raw !== 'string') return null

  // Elimina espacios, retornos de carro y saltos de línea
  const cleaned = raw.trim()

  // Detecta si el valor viene en gramos (termina en 'g' sin 'k')
  const gramsMatch = cleaned.match(/([0-9]+(?:[.,][0-9]+)?)\s*g(?!k)/i)
  if (gramsMatch) {
    const grams = parseFloat(gramsMatch[1].replace(',', '.'))
    return isNaN(grams) ? null : Math.round((grams / 1000) * 1000) / 1000
  }

  // Detecta kg explícito o número flotante genérico
  const kgMatch = cleaned.match(/([0-9]+(?:[.,][0-9]+)?)\s*(?:kg)?/i)
  if (kgMatch) {
    const kg = parseFloat(kgMatch[1].replace(',', '.'))
    return isNaN(kg) || kg <= 0 ? null : Math.round(kg * 1000) / 1000
  }

  return null
}

/**
 * Registra todos los handlers IPC para integración de hardware (balanza).
 * Debe llamarse una sola vez desde el proceso principal.
 * @param {import('electron').BrowserWindow} mainWindow - Ventana principal de Electron
 */
export function registerHardwareHandlers(mainWindow) {
  // Guarda la referencia a la ventana para emitir eventos al renderer
  mainWindowRef = mainWindow

  // -------------------------------------------------------------------------
  // hardware:get-ports
  // Lista todos los puertos COM/serie disponibles en el sistema.
  // Retorna: [{ path, manufacturer, serialNumber, pnpId, locationId, vendorId, productId }]
  // -------------------------------------------------------------------------
  ipcMain.handle('hardware:get-ports', async () => {
    try {
      const ports = await SerialPort.list()
      return { success: true, data: ports }
    } catch (error) {
      console.error('[hardware:get-ports] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // hardware:connect-scale
  // Abre la conexión con la balanza en el puerto y baudRate especificados.
  // Configura un ReadlineParser para leer línea a línea y emite scale:weight-update
  // al renderer cada vez que llega un peso válido.
  // -------------------------------------------------------------------------
  ipcMain.handle('hardware:connect-scale', (_event, payload) => {
    if (!payload || typeof payload.path !== 'string' || !payload.path.trim()) {
      return { success: false, error: 'El path del puerto es requerido.' }
    }

    // Cierra el puerto anterior si había uno abierto
    if (activePort && activePort.isOpen) {
      try { activePort.close() } catch (_) { /* ignora errores al cerrar */ }
      activePort = null
      activeParser = null
    }

    try {
      const baudRate = typeof payload.baudRate === 'number' ? payload.baudRate : 9600

      // Abre el puerto serie con los parámetros de la balanza
      activePort = new SerialPort({
        path: payload.path.trim(),
        baudRate,
        autoOpen: false
      })

      // Parser de líneas: separa el stream en mensajes individuales por \n
      activeParser = activePort.pipe(new ReadlineParser({ delimiter: '\n' }))

      // Escucha cada línea recibida de la balanza
      activeParser.on('data', (raw) => {
        const weight = parseWeight(raw)
        if (weight !== null && mainWindowRef && !mainWindowRef.isDestroyed()) {
          // Emite el peso al renderer para que el POS lo capture
          mainWindowRef.webContents.send('scale:weight-update', { weight })
        }
      })

      // Manejo de errores del puerto serie
      activePort.on('error', (err) => {
        console.error('[hardware] Error en puerto serie:', err.message)
        if (mainWindowRef && !mainWindowRef.isDestroyed()) {
          mainWindowRef.webContents.send('scale:error', { error: err.message })
        }
      })

      // Abre el puerto de forma asíncrona
      return new Promise((resolve) => {
        activePort.open((err) => {
          if (err) {
            console.error('[hardware:connect-scale] No se pudo abrir el puerto:', err.message)
            activePort = null
            activeParser = null
            resolve({ success: false, error: `No se pudo abrir ${payload.path}: ${err.message}` })
          } else {
            resolve({ success: true, data: { path: payload.path, baudRate } })
          }
        })
      })
    } catch (error) {
      console.error('[hardware:connect-scale] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // hardware:disconnect-scale
  // Cierra el puerto serie de forma segura.
  // -------------------------------------------------------------------------
  ipcMain.handle('hardware:disconnect-scale', () => {
    if (!activePort) {
      return { success: true, data: { message: 'No había balanza conectada.' } }
    }

    return new Promise((resolve) => {
      if (!activePort.isOpen) {
        activePort = null
        activeParser = null
        return resolve({ success: true })
      }

      activePort.close((err) => {
        activePort = null
        activeParser = null
        if (err) {
          console.error('[hardware:disconnect-scale] Error al cerrar:', err.message)
          resolve({ success: false, error: err.message })
        } else {
          resolve({ success: true })
        }
      })
    })
  })

  // -------------------------------------------------------------------------
  // hardware:get-scale-status
  // Retorna si hay una balanza conectada actualmente.
  // -------------------------------------------------------------------------
  ipcMain.handle('hardware:get-scale-status', () => {
    return {
      success: true,
      data: {
        connected: activePort !== null && activePort.isOpen,
        path: activePort?.path ?? null
      }
    }
  })

  // -------------------------------------------------------------------------
  // hardware:simulate-weight
  // Modo simulación: emite un peso aleatorio después de 1 segundo.
  // Útil para desarrollo y testing sin balanza física.
  // -------------------------------------------------------------------------
  ipcMain.handle('hardware:simulate-weight', () => {
    setTimeout(() => {
      if (mainWindowRef && !mainWindowRef.isDestroyed()) {
        // Genera un peso aleatorio entre 0.050 kg y 5.000 kg
        const weight = Math.round((Math.random() * 4.95 + 0.05) * 1000) / 1000
        mainWindowRef.webContents.send('scale:weight-update', { weight })
      }
    }, 1000)

    return { success: true, data: { message: 'Simulación iniciada. Peso llegará en ~1 segundo.' } }
  })
}

/**
 * Cierra el puerto serie activo de forma segura al cerrar la aplicación.
 * Debe llamarse desde el evento 'before-quit' de Electron.
 */
export function closeScalePort() {
  if (activePort && activePort.isOpen) {
    try { activePort.close() } catch (_) { /* ignora errores al cerrar */ }
    activePort = null
    activeParser = null
  }
}

// Exporta parseWeight para poder testearlo de forma aislada
export { parseWeight }
