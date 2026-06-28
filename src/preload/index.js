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
   * No acepta parámetros externos; retorna { success, data?, error? }.
   * @returns {Promise<{ success: boolean, data?: string, error?: string }>}
   */
  getHardwareId: () => ipcRenderer.invoke('get-hardware-id'),

  /**
   * Tarea 2B: Verifica si la app ya fue configurada (existe registro en business_settings).
   * @returns {Promise<{ success: boolean, data?: { isConfigured: boolean }, error?: string }>}
   */
  checkSetupStatus: () => ipcRenderer.invoke('check-setup-status'),

  /**
   * Tarea 2B: Guarda la configuración inicial del negocio y el usuario administrador.
   * @param {{ licenseKey: string, businessName: string, rif: string,
   *           enableCreditSystem: boolean, username: string, password: string }} payload
   * @returns {Promise<{ success: boolean, error?: string }>}
   */
  saveInitialConfig: (payload) => ipcRenderer.invoke('save-initial-config', payload),

  /**
   * Tarea 3: Autentica un usuario contra la base de datos.
   * @param {{ username: string, password: string }} payload
   * @returns {Promise<{ success: boolean, data?: { id, username, role }, error?: string }>}
   */
  login: (payload) => ipcRenderer.invoke('auth:login', payload),

  /**
   * Tarea 4: Actualiza la tasa de cambio BCV y registra en el histórico.
   * @param {{ rate: number, userId: string }} payload
   * @returns {Promise<{ success: boolean, data?: { id, rate, createdAt }, error?: string }>}
   */
  updateExchangeRate: (payload) => ipcRenderer.invoke('settings:update-exchange-rate', payload),

  /**
   * Tarea 4: Obtiene la tasa de cambio más reciente del histórico.
   * @returns {Promise<{ success: boolean, data?: { rate, createdAt, updatedBy }, error?: string }>}
   */
  getCurrentRate: () => ipcRenderer.invoke('settings:get-current-rate'),

  /**
   * Retorna la configuración del negocio (nombre, RIF, dirección, teléfono, tipo factura).
   * @returns {Promise<{ success, data?: { business_name, rif, business_address, business_phone, invoice_type, next_invoice_number }, error? }>}
   */
  getBusinessInfo: () => ipcRenderer.invoke('settings:get-business-info'),

  /**
   * Actualiza los datos del negocio.
   * @param {{ business_name: string, rif: string, business_address?: string, business_phone?: string }} payload
   * @returns {Promise<{ success, error? }>}
   */
  updateBusinessInfo: (payload) => ipcRenderer.invoke('settings:update-business-info', payload),

  /**
   * Tarea 4: Obtiene el histórico de tasas con paginación, filtros y sort.
   * @param {number|{ page?, pageSize?, filters?: { dateFrom?, dateTo?, priceMin?, priceMax? }, sort?: { field?, direction? } }} payload
   */
  getRateHistory: (payload) => ipcRenderer.invoke('settings:get-rate-history', payload),

  /**
   * Tarea 4 Add-on: Obtiene la tasa oficial del BCV via scraping.
   * No guarda nada; retorna el valor para que el usuario lo confirme.
   * @returns {Promise<{ success: boolean, data?: number, error?: string }>}
   */
  fetchBcvRate: () => ipcRenderer.invoke('settings:fetch-bcv-rate'),

  // ── Tarea 5A: Categorías de inventario ──────────────────────────────────

  /**
   * Crea una nueva categoría o subcategoría.
   * @param {{ name, description?, parent_id?, color?, icon? }} payload
   */
  createCategory: (payload) => ipcRenderer.invoke('inventory:create-category', payload),

  /**
   * Retorna todas las categorías en formato de árbol anidado.
   */
  getCategories: () => ipcRenderer.invoke('inventory:get-categories'),

  /**
   * Actualiza los campos de una categoría existente.
   * @param {{ id, name, description?, parent_id?, color?, icon? }} payload
   */
  updateCategory: (payload) => ipcRenderer.invoke('inventory:update-category', payload),

  /**
   * Elimina una categoría si no tiene subcategorías ni productos asociados.
   * @param {{ id: string }} payload
   */
  deleteCategory: (payload) => ipcRenderer.invoke('inventory:delete-category', payload),

  /**
   * Crea múltiples categorías raíz en una sola transacción.
   * @param {{ categories: Array<{ name, description?, color?, icon? }> }} payload
   */
  bulkCreateCategories: (payload) => ipcRenderer.invoke('inventory:bulk-create-categories', payload),

  // ── Tarea 5B: Productos ──────────────────────────────────────────────────

  /**
   * Crea o actualiza un producto (upsert por id).
   * @param {{ id?, category_id, barcode?, name, description?, unit_type,
   *           price_usd, stock, min_stock?, status? }} payload
   */
  saveProduct: (payload) => ipcRenderer.invoke('inventory:save-product', payload),

  /**
   * Retorna todos los productos con category_name y campo is_low_stock.
   * Soporta paginación y filtros: { page, pageSize, filters: { name, category_id, price_min, price_max, low_stock, status } }
   */
  getProducts: (payload) => ipcRenderer.invoke('inventory:get-products', payload),

  /**
   * Tarea 5G: Actualiza el stock de un producto inline y genera movimiento de corrección.
   * @param {{ productId, newStock, userId, notes? }} payload
   */
  quickUpdateStock: (payload) => ipcRenderer.invoke('inventory:quick-update-stock', payload),

  /**
   * Elimina un producto solo si su stock es 0.
   * @param {{ id: string }} payload
   */
  deleteProduct: (payload) => ipcRenderer.invoke('inventory:delete-product', payload),

  /**
   * Busca un producto por código de barras exacto (validación en tiempo real).
   * Si es combo, incluye sus componentes.
   * @param {{ barcode: string }} payload
   */
  getProductByBarcode: (payload) => ipcRenderer.invoke('inventory:get-product-by-barcode', payload),

  /**
   * Tarea 5E: Retorna los componentes de un combo.
   * @param {{ comboId: string }} payload
   */
  getBundleComponents: (payload) => ipcRenderer.invoke('inventory:get-bundle-components', payload),

  /**
   * Tarea 5C: Importa un array de productos validados desde Excel/CSV.
   * Crea categorías faltantes automáticamente.
   * @param {Array} rows - Filas validadas del Excel
   */
  importExcel: (rows) => ipcRenderer.invoke('inventory:import-excel', rows),

  /**
   * Tarea 5C: Busca productos en Open Food Facts desde el Main Process.
   * Se delega al Main para evitar el bloqueo del CSP en el renderer.
   * @param {{ query: string }} payload
   */
  searchOpenFoodFacts: (payload) => ipcRenderer.invoke('catalog:search-open-food-facts', payload),

  /**
   * Task 28: Sube la imagen de un producto al servidor y retorna la ruta relativa.
   * @param {{ productId: string, imageData: string, mimeType: string }} payload
   */
  uploadProductImage: (payload) => ipcRenderer.invoke('inventory:upload-image', payload),

  /**
   * Task 28: Obtiene la imagen de un producto como data URL (base64).
   * Necesario porque Electron no permite cargar recursos locales con file://
   * @param {{ imagePath: string }} payload
   */
  getProductImage: (payload) => ipcRenderer.invoke('inventory:get-product-image', payload),

  // ── Tarea 7: Turnos de caja ──────────────────────────────────────────────

  /**
   * Obtiene el turno activo del usuario (status = 'open').
   * @param {{ userId: string }} payload
   */
  getActiveShift: (payload) => ipcRenderer.invoke('shifts:get-active', payload),

  /**
   * Abre un nuevo turno de caja.
   * @param {{ userId: string, initialCashUsd?: number, initialCashVes?: number }} payload
   */
  openShift: (payload) => ipcRenderer.invoke('shifts:open', payload),

  /**
   * Cierra el turno activo del usuario.
   * @param {{ shiftId: string, userId: string, finalCashUsd?: number,
   *           finalCashVes?: number, notes?: string }} payload
   */
  closeShift: (payload) => ipcRenderer.invoke('shifts:close', payload),

  /**
   * Tarea 7: Retorna el resumen agregado del turno (totales + desglose por método de pago).
   * @param {{ shiftId: string }} payload
   */
  getShiftSummary: (payload) => ipcRenderer.invoke('shifts:get-summary', payload),

  /**
   * Task 26: Emite Reporte X (lectura sin cierre) - Comando I0X
   * @param {{ shiftId: string, spoolerPath?: string }} payload
   */
  emitXReport: (payload) => ipcRenderer.invoke('shifts:emit-x-report', payload),

  /**
   * Obtiene el historial de turnos con paginación y filtros server-side.
   * @param {{ dateFrom: string, dateTo: string, page?: number, pageSize?: number,
   *           cashierName?: string, fiscalStatus?: string,
   *           minTotalUsd?: number, maxTotalUsd?: number, zReportNumber?: number }} payload
   */
  getShiftHistory: (payload) => ipcRenderer.invoke('shifts:get-history', payload),

  /**
   * Obtiene el resumen completo de un turno cerrado (payments, IVA, IGTF).
   * @param {{ shiftId: string }} payload
   */
  getShiftHistorySummary: (payload) => ipcRenderer.invoke('shifts:get-history-summary', payload),

  /**
   * Task 27: Obtiene datos diarios de ventas para gráficos
   * @param {{ dateFrom: string, dateTo: string }} payload
   */
  getDailySalesData: (payload) => ipcRenderer.invoke('reports:get-daily-sales-data', payload),

  // ── Reportes de Auditoría (Task 26) ───────────────────────────────────────

  /**
   * Genera el Libro de Ventas en formato CSV para auditoría SENIAT
   * @param {{ dateFrom: string, dateTo: string }} payload
   */
  getSalesBook: (payload) => ipcRenderer.invoke('reports:get-sales-book', payload),

  /**
   * Obtiene resumen de ventas por período para auditoría
   * @param {{ dateFrom: string, dateTo: string }} payload
   */
  getSalesSummary: (payload) => ipcRenderer.invoke('reports:get-sales-summary', payload),

  // ── Tarea 5F: Ajustes de inventario (mermas) ─────────────────────────────

  /**
   * Registra un ajuste de stock (merma, corrección, etc.) en transacción atómica.
   * @param {{ productId, userId, type, quantity, notes? }} payload
   */
  adjustStock: (payload) => ipcRenderer.invoke('inventory:adjust-stock', payload),

  /**
   * Retorna el historial de movimientos de un producto.
   * @param {{ productId: string, limit?: number }} payload
   */
  getMovements: (payload) => ipcRenderer.invoke('inventory:get-movements', payload),

  // ── Tarea 6A: Motor de ventas ────────────────────────────────────────────

  /**
   * Procesa una venta completa en transacción atómica.
   * @param {{ items, payments, totalUsd, totalVes, exchangeRate, userId, shiftId }} payload
   */
  processSale: (payload) => ipcRenderer.invoke('sales:process-sale', payload),

  /**
   * Busca productos por nombre o barcode para el buscador del POS.
   * @param {{ query: string }} payload
   */
  searchProducts: (payload) => ipcRenderer.invoke('sales:search-products', payload),

  /**
   * Tarea 6C: Retorna los detalles completos de una venta (cabecera, ítems, pagos, cajero).
   * @param {{ saleId: string }} payload
   */
  getSaleDetails: (payload) => ipcRenderer.invoke('sales:get-sale-details', payload),

  /**
   * Tarea 8: Retorna el historial de ventas paginado con nombre del cajero.
   * @param {{ limit?: number, offset?: number }} payload
   */
  getSalesHistory: (payload) => ipcRenderer.invoke('sales:get-history', payload),

  /**
   * Tarea 8: Anula una venta en transacción atómica y revierte el stock.
   * @param {{ saleId: string, userId: string }} payload
   */
  annulSale: (payload) => ipcRenderer.invoke('sales:annul-sale', payload),

  // ── Task 9: CRM de clientes ────────────────────────────────────────────────

  /**
   * Busca un cliente por Cédula/RIF. Retorna el cliente o null.
   * @param {{ taxId: string }} payload
   */
  getCustomerByTaxId: (payload) => ipcRenderer.invoke('customers:get-by-tax-id', payload),

  /**
  /**
   * Busca clientes con deuda por nombre, cédula o teléfono.
   * @param {{ query: string }} payload
   */
  searchDebtors: (payload) => ipcRenderer.invoke('customers:search-debtors', payload),

  /**
   * Lista clientes paginados con filtros por nombre y taxId.
   * @param {{ page?, pageSize?, filters?: { name?, taxId? } }} payload
   */
  listCustomers: (payload) => ipcRenderer.invoke('customers:list', payload),

  /**
   * Crea o actualiza un cliente por taxId (upsert).
   * @param {{ taxId, name, phone?, email? }} payload
   */
  upsertCustomer: (payload) => ipcRenderer.invoke('customers:upsert', payload),

  /**
   * Retorna las ventas asociadas a un cliente (estado de cuenta).
   * @param {{ customerId: string }} payload
   */
  getCustomerSales: (payload) => ipcRenderer.invoke('customers:get-sales', payload),

  /**
   * Retorna detalles completos de crédito de un cliente: ventas, items y abonos.
   * @param {{ customerId: string }} payload
   */
  getCreditDetail: (payload) => ipcRenderer.invoke('customers:get-credit-detail', payload),

  /**
   * Registra un abono multi-método al crédito de un cliente.
   * @param {{ customerId: string, userId: string, exchangeRate: number, payments: Array }} payload
   */
  payCredit: (payload) => ipcRenderer.invoke('customers:pay-credit', payload),

  /**
   * Alterna el estado blocked de un cliente (bloquear/desbloquear).
   * @param {{ customerId: string }} payload
   * @returns {Promise<{ success, data: { blocked: boolean } }>}
   */
  toggleCustomerBlock: (payload) => ipcRenderer.invoke('customers:toggle-block', payload),

  // ── Task 14: Hardware (balanza serial) ────────────────────────────────────

  /**
   * Lista los puertos COM disponibles en el sistema.
   * @returns {Promise<{ success, data: Array<{path, manufacturer}> }>}
   */
  getSerialPorts: () => ipcRenderer.invoke('hardware:get-ports'),

  /**
   * Conecta la balanza al puerto especificado.
   * @param {{ path: string, baudRate?: number }} payload
   */
  connectScale: (payload) => ipcRenderer.invoke('hardware:connect-scale', payload),

  /**
   * Desconecta la balanza del puerto serie.
   */
  disconnectScale: () => ipcRenderer.invoke('hardware:disconnect-scale'),

  /**
   * Retorna si hay una balanza conectada actualmente.
   */
  getScaleStatus: () => ipcRenderer.invoke('hardware:get-scale-status'),

  /**
   * Modo simulación: emite un peso aleatorio en ~1 segundo (para desarrollo).
   */
  simulateWeight: () => ipcRenderer.invoke('hardware:simulate-weight'),

  /**
   * Suscribe un callback al evento scale:weight-update emitido por el Main Process.
   * @param {(weight: number) => void} callback
   * @returns {() => void} Función para desuscribirse
   */
  onWeightUpdate: (callback) => {
    const handler = (_event, data) => callback(data.weight)
    ipcRenderer.on('scale:weight-update', handler)
    // Retorna función de limpieza para usar en useEffect
    return () => ipcRenderer.removeListener('scale:weight-update', handler)
  },

  /**
   * Suscribe un callback al evento scale:error emitido por el Main Process.
   * @param {(error: string) => void} callback
   * @returns {() => void} Función para desuscribirse
   */
  onScaleError: (callback) => {
    const handler = (_event, data) => callback(data.error)
    ipcRenderer.on('scale:error', handler)
    return () => ipcRenderer.removeListener('scale:error', handler)
  },

  // ── Tasks 10-11: Red P2P ──────────────────────────────────────────────────

  /**
  /**
   * Verifica un código de supervisor (barcode) para autorizar voids.
   * @param {{ voidCode: string }} payload
   * @returns {Promise<{ success: boolean, data?: { id, username }, error?: string }>}
   */
  verifyVoidCode: (payload) => ipcRenderer.invoke('auth:verify-void-code', payload),

  /**
   * Registra en void_log la anulación de un item del carrito.
   * @param {{ productId: string, productName: string, quantity: number, voidedBy: string }} payload
   * @returns {Promise<{ success: boolean, data?: { id }, error?: string }>}
   */
  logVoid: (payload) => ipcRenderer.invoke('void:log-item', payload),

  /**
   * Retorna la configuración de red actual (role, port, node_id).
   */
  getNetworkConfig: () => ipcRenderer.invoke('network:get-config'),

  /**
   * Actualiza el rol de red y el puerto de sincronización.
   * @param {{ role: 'main'|'node', port: number }} payload
   */
  setNetworkConfig: (payload) => ipcRenderer.invoke('network:set-config', payload),

  /**
   * Retorna el estado actual de la red (servidor activo, conexión, última sync).
   */
  getNetworkStatus: () => ipcRenderer.invoke('network:get-status'),

  /**
   * Suscribe un callback al evento network:status-change emitido por el Main Process.
   * @param {(status: object) => void} callback
   * @returns {() => void} Función para desuscribirse
   */
  onNetworkStatusChange: (callback) => {
    const handler = (_event, data) => callback(data)
    ipcRenderer.on('network:status-change', handler)
    return () => ipcRenderer.removeListener('network:status-change', handler)
  },

  // ── Task 15: Cloud Sync ───────────────────────────────────────────────────

  /** Retorna la configuración de sincronización cloud. */
  getCloudConfig: () => ipcRenderer.invoke('cloud:get-config'),

  /**
   * Actualiza la configuración cloud y reinicia el worker.
   * @param {{ enabled: boolean, endpointUrl: string, apiKey: string }} payload
   */
  setCloudConfig: (payload) => ipcRenderer.invoke('cloud:set-config', payload),

  /** Retorna el conteo de registros en la cola por estado. */
  getCloudQueueStats: () => ipcRenderer.invoke('cloud:get-queue-stats'),

  /** Fuerza una sincronización inmediata. */
  forceCloudSync: () => ipcRenderer.invoke('cloud:force-sync'),

  // ── Task 16: Gestión de usuarios (RBAC) ───────────────────────────────────

  /** Retorna todos los usuarios sin exponer el password_hash. */
  listUsers: () => ipcRenderer.invoke('users:list'),

  /**
   * Crea un nuevo usuario con contraseña hasheada.
   * @param {{ username: string, password: string, role: 'admin'|'cashier' }} payload
   */
  createUser: (payload) => ipcRenderer.invoke('users:create', payload),

  /**
   * Activa o desactiva un usuario.
   * @param {{ userId: string, status: 'active'|'inactive' }} payload
   */
  updateUserStatus: (payload) => ipcRenderer.invoke('users:update-status', payload),

  /**
   * Actualiza datos de un usuario (void_code, etc.).
   * @param {{ userId: string, regenerateVoidCode?: boolean, voidCode?: string|null }} payload
   */
  updateUser: (payload) => ipcRenderer.invoke('users:update', payload),

  /**
   * Resetea la contraseña de un usuario.
   * @param {{ userId: string, newPassword: string }} payload
   */
  changeUserPassword: (payload) => ipcRenderer.invoke('users:change-password', payload),

  // ── Tarea 9: Analíticas del dashboard ────────────────────────────────────

  /**
   * Retorna métricas del dashboard: ventas hoy/ayer, top 5 productos, métodos de pago.
   */
  getDashboardData: () => ipcRenderer.invoke('analytics:get-dashboard-data'),

  /**
   * Retorna productos con stock <= min_stock para alertas de reposición.
   */
  getLowStock: () => ipcRenderer.invoke('analytics:get-low-stock'),

  // ── Task 21: Licenciamiento RSA ───────────────────────────────────────────

  /**
   * Retorna el hash SHA-256 del hardware de esta máquina (Machine ID).
   * El usuario lo copia y lo envía al desarrollador para generar la licencia.
   */
  getMachineId: () => ipcRenderer.invoke('license:get-machine-id'),

  /**
   * Retorna la ruta del directorio de datos de la aplicación.
   * Útil para construir URLs de archivos locales como imágenes.
   */
  getAppPath: () => ipcRenderer.invoke('app:get-path'),

  /**
   * Verifica el token JWT con la llave pública RSA sin persistir nada.
   * Usado por el SetupWizard para validar en el botón "Siguiente" antes
   * de avanzar al siguiente paso. Detecta firmas manipuladas.
   * @param {{ token: string, rif: string }} payload
   */
  verifyLicense: (payload) => ipcRenderer.invoke('license:verify-only', payload),

  /**
   * Verifica el token JWT con la llave pública RSA y lo guarda en la DB si es válido.
   * @param {{ token: string }} payload
   */
  verifyAndSaveLicense: (payload) => ipcRenderer.invoke('license:verify-and-save', payload),

  /**
   * Verifica si la licencia guardada en la DB sigue siendo válida.
   * Se llama al arrancar la app.
   */
  checkLicenseStatus: () => ipcRenderer.invoke('license:check-status'),

  // ── Task 19: Hold & Resume Sales ─────────────────────────────────────────

  /**
   * Guarda el carrito actual en held_sales para retomarlo después.
   * @param {{ reference_name: string, cart_payload: object }} payload
   */
  holdSale: (payload) => ipcRenderer.invoke('sales:hold', payload),

  /**
   * Retorna todas las ventas pausadas ordenadas por fecha descendente.
   */
  getHeldSales: () => ipcRenderer.invoke('sales:get-held'),

  /**
   * Retorna el carrito de una venta pausada y la elimina de la DB.
   * @param {{ id: string }} payload
   */
  resumeSale: (payload) => ipcRenderer.invoke('sales:resume', payload),

  /**
   * Elimina una venta pausada sin retomar el carrito.
   * @param {{ id: string }} payload
   */
  deleteHeldSale: (payload) => ipcRenderer.invoke('sales:delete-held', payload),

  // ── Task 23: Ofertas programadas de productos ─────────────────────────────

  /**
   * Crea o actualiza una oferta programada.
   * @param {{ id?, product_id, discount_type: 'percentage'|'fixed',
   *           discount_value: number, start_date: string, end_date: string,
   *           is_active?: 0|1 }} payload
   */
  saveOffer: (payload) => ipcRenderer.invoke('inventory:save-offer', payload),

  /**
   * Retorna todas las ofertas de un producto específico.
   * @param {{ product_id: string }} payload
   */
  getOffersByProduct: (payload) => ipcRenderer.invoke('inventory:get-offers-by-product', payload),

  /**
   * Elimina una oferta por su ID.
   * @param {{ id: number }} payload
   */
  deleteOffer: (payload) => ipcRenderer.invoke('inventory:delete-offer', payload),

  /**
   * Activa o desactiva una oferta.
   * @param {{ id: number, is_active: 0|1 }} payload
   */
  toggleOffer: (payload) => ipcRenderer.invoke('inventory:toggle-offer', payload),

  // ── Task IMPRESORA: Impresora térmica ESC/POS ────────────────────────────

  /**
   * Retorna la configuración actual de la impresora térmica.
   * @returns {Promise<{ success, data: { enabled, ip, port } }>}
   */
  getPrinterConfig: () => ipcRenderer.invoke('printer:get-config'),

  /**
   * Guarda la configuración de la impresora térmica.
   * @param {{ enabled: boolean, ip: string, port: number }} payload
   */
  setPrinterConfig: (payload) => ipcRenderer.invoke('printer:set-config', payload),

  /**
   * Imprime un ticket de venta en la impresora térmica.
   * @param {{ saleId: string }} payload
   */
  printReceipt: (payload) => ipcRenderer.invoke('printer:print-receipt', payload),

  /**
   * Imprime un ticket de prueba para verificar la conexión.
   * @param {{ ip: string, port: number }} payload
   */
  testPrinter: (payload) => ipcRenderer.invoke('printer:test', payload),

  /**
   * Verifica si la impresora es reachable en IP:puerto vía TCP.
   * @param {{ ip: string, port: number }} payload
   * @returns {Promise<{ success: boolean, error?: string }>}
   */
  checkPrinterConnection: (payload) => ipcRenderer.invoke('printer:check-connection', payload),

  /**
   * Imprime código de barras Code 128 para autorización de supervisor.
   * @param {{ voidCode: string }} payload
   */
  printVoidBarcode: (payload) => ipcRenderer.invoke('printer:print-void-barcode', payload)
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
