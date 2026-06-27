import { app, shell, BrowserWindow, ipcMain } from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import { getHardwareFingerprint } from './utils/hardware'
import { databaseManager } from './db/databaseManager'
import { registerSetupHandlers } from './ipc/setupHandlers'
import { registerAuthHandlers } from './ipc/authHandlers'
import { registerSettingsHandlers } from './ipc/settingsHandlers'
import { registerCategoryHandlers } from './ipc/categoryHandlers'
import { registerProductHandlers } from './ipc/productHandlers'
import { registerShiftHandlers } from './ipc/shiftHandlers'
import { registerInventoryHandlers } from './ipc/inventoryHandlers'
import { registerSaleHandlers } from './ipc/saleHandlers'
import { registerAnalyticsHandlers } from './ipc/analyticsHandlers'
import { registerCustomerHandlers } from './ipc/customerHandlers'
import { registerHardwareHandlers, closeScalePort } from './ipc/hardwareHandlers'
import { registerNetworkHandlers, initNetworkServices, stopNetworkServices } from './ipc/networkHandlers'
import { registerUserHandlers } from './ipc/userHandlers'
import { registerLicenseHandlers } from './ipc/licenseHandlers'
import { registerSupervisorHandlers } from './ipc/supervisorHandlers'
import { registerPrinterHandlers } from './ipc/printerHandlers'

function createWindow() {
  // Crea la ventana principal del navegador
  const mainWindow = new BrowserWindow({
    width: 900,
    height: 670,
    show: false,
    autoHideMenuBar: true,
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  })

  // Muestra la ventana solo cuando el contenido estÃ© listo para evitar parpadeo
  mainWindow.on('ready-to-show', () => {
    mainWindow.show()
  })

  // Abre los enlaces externos en el navegador del sistema, no dentro de Electron
  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  // En desarrollo carga la URL del servidor HMR de Vite; en producciÃ³n carga el HTML compilado
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// Se ejecuta cuando Electron termina su inicializaciÃ³n y estÃ¡ listo para crear ventanas
app.whenReady().then(() => {
  // Establece el identificador del modelo de aplicaciÃ³n para Windows
  electronApp.setAppUserModelId('com.reinapos.app')

  // Habilita atajos de teclado por defecto segÃºn el entorno (F12 abre DevTools en dev).
  // F10 queda libre para el modal de consulta de precios del POS.
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  // Canal IPC de prueba heredado del boilerplate
  ipcMain.on('ping', () => console.log('pong'))

  // Tarea 0: Canal IPC para obtener la huella de hardware.
  // El handler no recibe parÃ¡metros del renderer; toda la lÃ³gica y validaciÃ³n
  // ocurre en getHardwareFingerprint() dentro del proceso principal.
  ipcMain.handle('get-hardware-id', async () => {
    try {
      const fingerprint = await getHardwareFingerprint()

      // VerificaciÃ³n de salida: el hash SHA-256 siempre debe tener exactamente 64 caracteres hex
      if (typeof fingerprint !== 'string' || fingerprint.length !== 64) {
        throw new Error('La huella generada tiene un formato invÃ¡lido.')
      }

      return { success: true, data: fingerprint }
    } catch (error) {
      // Registra el error en el proceso principal para diagnÃ³stico
      console.error('[get-hardware-id] Error al obtener la huella de hardware:', error)
      return { success: false, error: error.message }
    }
  })

  // Task 28: Canal IPC para obtener la ruta del directorio de datos de la app.
  // Ãštil para construir URLs de archivos locales como imÃ¡genes de productos.
  ipcMain.handle('app:get-path', async () => {
    try {
      // app.getPath('userData') retorna el directorio de datos del usuario
      // En Windows: C:\Users\<usuario>\AppData\Roaming\reina-pos
      const appPath = app.getPath('userData')
      return { success: true, data: appPath }
    } catch (error) {
      console.error('[app:get-path] Error al obtener la ruta:', error)
      return { success: false, error: error.message }
    }
  })

  // Tarea 2: Inicializa la base de datos SQLite con WAL y ejecuta la migraciÃ³n del schema
  databaseManager.connect()

  // Tarea 2B: Registra los handlers IPC del First-Run Wizard
  registerSetupHandlers()

  // Tarea 3: Registra los handlers IPC de autenticaciÃ³n
  registerAuthHandlers()

  // Tarea 4: Registra los handlers IPC de configuraciÃ³n (tasa de cambio BCV)
  registerSettingsHandlers()

  // Tarea 5A: Registra los handlers IPC de categorÃ­as de inventario
  registerCategoryHandlers()

  // Tarea 5B: Registra los handlers IPC de productos
  registerProductHandlers()

  // Tarea 7: Registra los handlers IPC de turnos de caja
  registerShiftHandlers()

  // Tarea 5F: Registra los handlers IPC de ajustes de inventario
  registerInventoryHandlers()

  // Tarea 6A: Registra los handlers IPC del motor de ventas
  registerSaleHandlers()

  // Tarea 9: Registra los handlers IPC de analÃ­ticas del dashboard
  registerAnalyticsHandlers()

  // Task 9 CRM: Registra los handlers IPC de clientes
  registerCustomerHandlers()

  // Task 16: Registra los handlers IPC de gestiÃ³n de usuarios (RBAC)
  registerUserHandlers()

  // Task 21: Registra los handlers IPC del sistema de licenciamiento RSA
  registerLicenseHandlers()

  // Task 14: Registra los handlers IPC de hardware (balanza serial)
  // Se pasa mainWindow para poder emitir eventos scale:weight-update al renderer
  createWindow()

  // Registra hardware handlers despuÃ©s de crear la ventana para tener la referencia
  const mainWindow = BrowserWindow.getAllWindows()[0]
  registerHardwareHandlers(mainWindow)

  // Task IMPRESORA: Registra los handlers IPC para la impresora tÃ©rmica ESC/POS
  registerPrinterHandlers()

  // Void supervisor: Registra handlers para autorizaciÃ³n con cÃ³digo de barras
  registerSupervisorHandlers()

  // Tasks 10-11: Registra handlers de red P2P e inicia los servicios segÃºn el rol
  registerNetworkHandlers(mainWindow)
  const db = databaseManager.getDb()
  initNetworkServices(db, mainWindow).catch((err) => {
    console.error('[main] Error al iniciar servicios de red:', err.message)
  })

  // En macOS es comÃºn recrear la ventana al hacer clic en el Ã­cono del dock
  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

// Cierra la aplicaciÃ³n cuando todas las ventanas se cierran, excepto en macOS
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

// Cierra la conexiÃ³n SQLite de forma limpia antes de que el proceso termine
app.on('before-quit', () => {
  databaseManager.close()
  closeScalePort()
  stopNetworkServices().catch(() => {})
})
