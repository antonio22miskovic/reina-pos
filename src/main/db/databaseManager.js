import Database from 'better-sqlite3'
import { join } from 'path'
import { MIGRATION_STATEMENTS } from './schema'

/**
 * Nombre del archivo de base de datos en el directorio de datos del usuario.
 * En producciÃ³n se almacena en: %APPDATA%/reina-pos/reina.sqlite (Windows)
 */
const DB_FILENAME = 'reina.sqlite'

/**
 * Resuelve la ruta por defecto usando app.getPath('userData') de Electron.
 * Se encapsula en una funciÃ³n para que los tests puedan omitirla sin importar Electron.
 * @returns {string} Ruta absoluta al archivo reina.sqlite
 */
function getDefaultDbPath() {
  // ImportaciÃ³n dinÃ¡mica para evitar que Electron se cargue en el entorno de tests
  const { app } = require('electron')
  return join(app.getPath('userData'), DB_FILENAME)
}

/**
 * Singleton que administra la conexiÃ³n a SQLite para todo el proceso principal.
 * Se garantiza una Ãºnica instancia activa durante el ciclo de vida de la app.
 */
class DatabaseManager {
  /**
   * Verifica si las columnas de identificaciÃ³n visual y almacÃ©n ya existen en la tabla products.
   * @returns {boolean} true si las columnas existen, false si no.
   * @private
   */
  hasVisualWarehouseColumns() {
    const columns = this._db.pragma('table_info(products)')
    const columnNames = columns.map((col) => col.name)
    // Verificamos que exista image_path como indicador de que la migraciÃ³n ya se ejecutÃ³
    return columnNames.includes('image_path')
  }

  /**
   * Ejecuta la migraciÃ³n Task 28: agregar columnas de identificaciÃ³n visual y almacÃ©n.
   * Es idempotente: solo agrega las columnas si no existen.
   * @private
   */
  _runVisualWarehouseMigration() {
    if (this.hasVisualWarehouseColumns()) {
      return // La migraciÃ³n ya fue ejecutada
    }

    // MIGRATION_28_VISUAL_WAREHOUSE: Agrega columnas para identificaciÃ³n visual
    this._db.exec('ALTER TABLE products ADD COLUMN image_path TEXT')
    this._db.exec('ALTER TABLE products ADD COLUMN use_case TEXT')
    this._db.exec('ALTER TABLE products ADD COLUMN warehouse_location TEXT')
    this._db.exec('ALTER TABLE products ADD COLUMN search_tags TEXT')
  }

  constructor() {
    // La instancia de better-sqlite3 se inicializa en connect()
    this._db = null
  }

  /**
   * Establece la conexiÃ³n con la base de datos SQLite, aplica los PRAGMAs
   * de configuraciÃ³n y ejecuta la migraciÃ³n del schema.
   *
   * @param {string} [dbPath] - Ruta opcional al archivo .sqlite.
   *   Si se omite, usa app.getPath('userData'). Pasar ':memory:' en tests.
   * @throws {Error} Si la ruta es invÃ¡lida o la conexiÃ³n falla.
   */
  connect(dbPath) {
    // ValidaciÃ³n estricta: si se provee una ruta debe ser un string no vacÃ­o
    if (dbPath !== undefined && (typeof dbPath !== 'string' || dbPath.trim().length === 0)) {
      throw new Error('La ruta de la base de datos debe ser un string no vacÃ­o.')
    }

    // Resuelve la ruta final: parÃ¡metro explÃ­cito o directorio de datos del usuario
    const resolvedPath = dbPath !== undefined ? dbPath : getDefaultDbPath()

    try {
      // Abre (o crea) el archivo SQLite; verbose solo en desarrollo para no saturar logs
      this._db = new Database(resolvedPath)

      // Habilita WAL para permitir lecturas concurrentes sin bloquear escrituras
      this._db.pragma('journal_mode = WAL')

      // Desactiva temporalmente las claves forÃ¡neas durante las migraciones
      // Esto es necesario porque algunas migraciones hacen DROP TABLE y SQLite
      // verificarÃ­a todas las foreign keys existentes al activarlas
      this._db.pragma('foreign_keys = OFF')

      // Ejecuta todas las sentencias de migraciÃ³n dentro de una transacciÃ³n atÃ³mica
      this._runMigrations()

      // Reactiva la verificaciÃ³n de claves forÃ¡neas despuÃ©s de las migraciones
      this._db.pragma('foreign_keys = ON')
    } catch (error) {
      // Asegura que no quede una conexiÃ³n parcial en caso de fallo
      this._db = null
      throw new Error(`Error al conectar con la base de datos: ${error.message}`)
    }
  }

  /**
   * Ejecuta todas las sentencias CREATE TABLE IF NOT EXISTS en una sola
   * transacciÃ³n para garantizar atomicidad: o se crean todas o ninguna.
   * TambiÃ©n aplica migraciones incrementales (ALTER TABLE) de forma segura.
   * @private
   */
  _runMigrations() {
    // Limpia cualquier tabla residual de migraciones previas que usaban
    // ALTER TABLE RENAME TO (bug: SQLite actualiza FKs internamente al
    // renombrar, dejando referencias huÃ©rfanas al dropear la tabla)
    this._db.exec('DROP TABLE IF EXISTS products_old')

    const migrate = this._db.transaction(() => {
      for (const statement of MIGRATION_STATEMENTS) {
        this._db.exec(statement)
      }

      // MigraciÃ³n incremental: agrega last_rate a business_settings si no existe.
      // SQLite no soporta IF NOT EXISTS en ALTER TABLE, por eso verificamos
      // primero en pragma table_info antes de intentar agregar la columna.
      const columns = this._db.pragma('table_info(business_settings)')
      const hasLastRate = columns.some((col) => col.name === 'last_rate')
      if (!hasLastRate) {
        this._db.exec('ALTER TABLE business_settings ADD COLUMN last_rate REAL DEFAULT 0')
      }

      // MigraciÃ³n incremental: agrega color e icon a categories si no existen.
      const catColumns = this._db.pragma('table_info(categories)')
      const catNames = catColumns.map((c) => c.name)
      if (!catNames.includes('color')) {
        this._db.exec("ALTER TABLE categories ADD COLUMN color TEXT DEFAULT '#6366f1'")
      }
      if (!catNames.includes('icon')) {
        this._db.exec("ALTER TABLE categories ADD COLUMN icon TEXT DEFAULT 'ðŸ“¦'")
      }

      // MigraciÃ³n incremental: agrega columnas nuevas a products (Tarea 5B).
      const prodColumns = this._db.pragma('table_info(products)')
      const prodNames = prodColumns.map((c) => c.name)
      if (!prodNames.includes('description')) {
        this._db.exec('ALTER TABLE products ADD COLUMN description TEXT')
      }
      if (!prodNames.includes('min_stock')) {
        this._db.exec('ALTER TABLE products ADD COLUMN min_stock REAL NOT NULL DEFAULT 5')
      }
      if (!prodNames.includes('status')) {
        this._db.exec("ALTER TABLE products ADD COLUMN status TEXT NOT NULL DEFAULT 'active'")
      }
      // Tarea 5E: is_combo indica si el producto es un bundle de otros productos
      if (!prodNames.includes('is_combo')) {
        this._db.exec('ALTER TABLE products ADD COLUMN is_combo INTEGER NOT NULL DEFAULT 0')
      }
      // Task 14: is_weighable indica si el producto se pesa en balanza (precio por kg)
      if (!prodNames.includes('is_weighable')) {
        this._db.exec('ALTER TABLE products ADD COLUMN is_weighable INTEGER NOT NULL DEFAULT 0')
      }

      // Tasks 10-11: MigraciÃ³n de red P2P.
      // Agrega network_role y sync_port a business_settings para configurar
      // si este nodo actÃºa como servidor principal ('main') o cliente ('node').
      const bsColumns = this._db.pragma('table_info(business_settings)')
      const bsNames = bsColumns.map((c) => c.name)
      if (!bsNames.includes('network_role')) {
        this._db.exec("ALTER TABLE business_settings ADD COLUMN network_role TEXT NOT NULL DEFAULT 'main'")
      }
      if (!bsNames.includes('sync_port')) {
        this._db.exec('ALTER TABLE business_settings ADD COLUMN sync_port INTEGER NOT NULL DEFAULT 4545')
      }
      if (!bsNames.includes('node_id')) {
        // Identificador Ãºnico de este nodo para el protocolo de sincronizaciÃ³n
        this._db.exec('ALTER TABLE business_settings ADD COLUMN node_id TEXT')
      }

      // Agrega updated_at a las tablas que participan en la sincronizaciÃ³n P2P.
      // Se usa para la resoluciÃ³n de conflictos Last-Write-Wins (LWW).
      const syncTables = ['products', 'customers', 'sales', 'categories']
      for (const tbl of syncTables) {
        const cols = this._db.pragma(`table_info(${tbl})`)
        const names = cols.map((c) => c.name)
        if (!names.includes('updated_at')) {
          this._db.exec(`ALTER TABLE ${tbl} ADD COLUMN updated_at TEXT`)
          // Inicializa updated_at con created_at si existe, o con la fecha actual
          if (names.includes('created_at')) {
            this._db.exec(`UPDATE ${tbl} SET updated_at = created_at WHERE updated_at IS NULL`)
          } else {
            this._db.exec(`UPDATE ${tbl} SET updated_at = '${new Date().toISOString()}' WHERE updated_at IS NULL`)
          }
        }
      }

      // MigraciÃ³n incremental: agrega columnas nuevas a cash_shifts (Tarea 7).
      // La tabla original usa opening_time/closing_time/opening_balance.
      // Agregamos los campos de moneda dual y notas para el cierre.
      const shiftColumns = this._db.pragma('table_info(cash_shifts)')
      const shiftNames = shiftColumns.map((c) => c.name)
      if (!shiftNames.includes('initial_cash_usd')) {
        this._db.exec('ALTER TABLE cash_shifts ADD COLUMN initial_cash_usd REAL NOT NULL DEFAULT 0')
      }
      if (!shiftNames.includes('initial_cash_ves')) {
        this._db.exec('ALTER TABLE cash_shifts ADD COLUMN initial_cash_ves REAL NOT NULL DEFAULT 0')
      }
      if (!shiftNames.includes('final_cash_usd')) {
        this._db.exec('ALTER TABLE cash_shifts ADD COLUMN final_cash_usd REAL')
      }
      if (!shiftNames.includes('final_cash_ves')) {
        this._db.exec('ALTER TABLE cash_shifts ADD COLUMN final_cash_ves REAL')
      }
      if (!shiftNames.includes('notes')) {
        this._db.exec('ALTER TABLE cash_shifts ADD COLUMN notes TEXT')
      }

      // MigraciÃ³n Tarea 6A: recrea inventory_movements si el CHECK no incluye 'sale'.
      // SQLite no permite ALTER TABLE para modificar CHECK constraints, por lo que
      // se usa la estrategia rename â†’ create â†’ copy â†’ drop.
      const movSql = this._db
        .prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='inventory_movements'")
        .get()
      if (movSql && !movSql.sql.includes("'sale'")) {
        this._db.exec(`
          ALTER TABLE inventory_movements RENAME TO inventory_movements_old;
          CREATE TABLE inventory_movements (
            id         TEXT PRIMARY KEY,
            product_id TEXT NOT NULL REFERENCES products(id),
            user_id    TEXT NOT NULL REFERENCES users(id),
            type       TEXT NOT NULL CHECK(type IN ('damaged','expired','internal_use','donation','correction','sale')),
            quantity   REAL NOT NULL,
            notes      TEXT,
            created_at TEXT NOT NULL
          );
          INSERT INTO inventory_movements SELECT * FROM inventory_movements_old;
          DROP TABLE inventory_movements_old;
        `)
      }
      // MigraciÃ³n Tarea 8: agrega status y annulled_by a sales.
      // status: 'completed' (por defecto) o 'annulled' (venta anulada).
      // annulled_by: userId del admin que realizÃ³ la anulaciÃ³n.
      const salesColumns = this._db.pragma('table_info(sales)')
      const salesNames = salesColumns.map((c) => c.name)
      if (!salesNames.includes('status')) {
        this._db.exec("ALTER TABLE sales ADD COLUMN status TEXT NOT NULL DEFAULT 'completed'")
      }
      if (!salesNames.includes('annulled_by')) {
        this._db.exec('ALTER TABLE sales ADD COLUMN annulled_by TEXT REFERENCES users(id)')
      }
      if (!salesNames.includes('annulled_at')) {
        this._db.exec('ALTER TABLE sales ADD COLUMN annulled_at TEXT')
      }

      // MigraciÃ³n Task 9 (CRM): extiende customers con campos adicionales y
      // agrega is_credit a sales para soporte de ventas a crÃ©dito.
      const custColumns = this._db.pragma('table_info(customers)')
      const custNames = custColumns.map((c) => c.name)
      // Agrega tax_id como alias de identification_number si no existe
      if (!custNames.includes('tax_id')) {
        this._db.exec('ALTER TABLE customers ADD COLUMN tax_id TEXT')
        // Copia los valores existentes de identification_number a tax_id
        this._db.exec('UPDATE customers SET tax_id = identification_number')
      }
      if (!custNames.includes('phone')) {
        this._db.exec('ALTER TABLE customers ADD COLUMN phone TEXT')
      }
      if (!custNames.includes('email')) {
        this._db.exec('ALTER TABLE customers ADD COLUMN email TEXT')
      }
      if (!custNames.includes('balance')) {
        this._db.exec('ALTER TABLE customers ADD COLUMN balance REAL NOT NULL DEFAULT 0')
      }
      if (!custNames.includes('created_at')) {
        this._db.exec('ALTER TABLE customers ADD COLUMN created_at TEXT')
      }
      if (!custNames.includes('blocked')) {
        this._db.exec('ALTER TABLE customers ADD COLUMN blocked INTEGER NOT NULL DEFAULT 0')
      }
      // Agrega is_credit a sales para marcar ventas a crÃ©dito
      const salesCols2 = this._db.pragma('table_info(sales)')
      const salesNames2 = salesCols2.map((c) => c.name)
      if (!salesNames2.includes('is_credit')) {
        this._db.exec('ALTER TABLE sales ADD COLUMN is_credit INTEGER NOT NULL DEFAULT 0')
      }
      if (!salesNames2.includes('credit_amount_usd')) {
        this._db.exec('ALTER TABLE sales ADD COLUMN credit_amount_usd REAL NOT NULL DEFAULT 0')
      }
      // Task 16: MigraciÃ³n RBAC â€” agrega status a users para activar/desactivar cuentas.
      const userCols = this._db.pragma('table_info(users)')
      const userNames = userCols.map((c) => c.name)
      if (!userNames.includes('status')) {
        this._db.exec("ALTER TABLE users ADD COLUMN status TEXT NOT NULL DEFAULT 'active'")
      }

      // Task 19: Crea la tabla held_sales para ventas pausadas (Hold & Resume).
      // Permite al cajero guardar el carrito actual y atender a otro cliente.
      this._db.exec(`
        CREATE TABLE IF NOT EXISTS held_sales (
          id             TEXT PRIMARY KEY,
          reference_name TEXT NOT NULL,
          cart_payload   TEXT NOT NULL,
          created_at     TEXT NOT NULL DEFAULT (datetime('now'))
        )
      `)

      // Task 21: Agrega license_token a business_settings para almacenar el JWT de licencia RSA.
      const bsColsLic = this._db.pragma('table_info(business_settings)')
      const bsNamesLic = bsColsLic.map((c) => c.name)
      if (!bsNamesLic.includes('license_token')) {
        this._db.exec('ALTER TABLE business_settings ADD COLUMN license_token TEXT')
      }

      // Task 22: Agrega last_clock_check para anti-rollback protection.
      if (!bsNamesLic.includes('last_clock_check')) {
        this._db.exec('ALTER TABLE business_settings ADD COLUMN last_clock_check TEXT')
      }

      // Task 23: Crea Ã­ndices para optimizar la bÃºsqueda de ofertas activas.
      // El Ã­ndice compuesto en (product_id, is_active) acelera la consulta
      // de ofertas activas al escanear productos en el POS.
      this._db.exec(`
        CREATE INDEX IF NOT EXISTS idx_product_offers_product_active
        ON product_offers(product_id, is_active)
      `)

      // Task 24: MigraciÃ³n de impuestos (IVA + IGTF).
      // Agrega tax_type a products si no existe.
      const prodColsTax = this._db.pragma('table_info(products)')
      const prodNamesTax = prodColsTax.map((c) => c.name)
      if (!prodNamesTax.includes('tax_type')) {
        this._db.exec("ALTER TABLE products ADD COLUMN tax_type TEXT NOT NULL DEFAULT 'G'")
      }

      // Agrega igtf_amount a sale_payments si no existe.
      const payCols = this._db.pragma('table_info(sale_payments)')
      const payNames = payCols.map((c) => c.name)
      if (!payNames.includes('igtf_amount')) {
        this._db.exec('ALTER TABLE sale_payments ADD COLUMN igtf_amount REAL NOT NULL DEFAULT 0')
      }

      // Task 26: Agrega z_report_number a cash_shifts para auditorÃ­a fiscal.
      const shiftColsZ = this._db.pragma('table_info(cash_shifts)')
      const shiftNamesZ = shiftColsZ.map((c) => c.name)
      if (!shiftNamesZ.includes('z_report_number')) {
        this._db.exec('ALTER TABLE cash_shifts ADD COLUMN z_report_number INTEGER')
      }
      if (!shiftNamesZ.includes('x_report_number')) {
        this._db.exec('ALTER TABLE cash_shifts ADD COLUMN x_report_number INTEGER')
      }
      if (!shiftNamesZ.includes('fiscal_closure_status')) {
        this._db.exec("ALTER TABLE cash_shifts ADD COLUMN fiscal_closure_status TEXT DEFAULT 'pending'")
      }
      if (!shiftNamesZ.includes('total_sales_usd')) {
        this._db.exec('ALTER TABLE cash_shifts ADD COLUMN total_sales_usd REAL NOT NULL DEFAULT 0')
      }
      if (!shiftNamesZ.includes('total_sales_ves')) {
        this._db.exec('ALTER TABLE cash_shifts ADD COLUMN total_sales_ves REAL NOT NULL DEFAULT 0')
      }

      // Task 15: MigraciÃ³n de sincronizaciÃ³n en la nube (Cloud Sync).
      // Agrega columnas de configuraciÃ³n cloud a business_settings.
      const bsColsCloud = this._db.pragma('table_info(business_settings)')
      const bsNamesCloud = bsColsCloud.map((c) => c.name)
      if (!bsNamesCloud.includes('cloud_sync_enabled')) {
        this._db.exec('ALTER TABLE business_settings ADD COLUMN cloud_sync_enabled INTEGER NOT NULL DEFAULT 0')
      }
      if (!bsNamesCloud.includes('cloud_endpoint_url')) {
        this._db.exec('ALTER TABLE business_settings ADD COLUMN cloud_endpoint_url TEXT')
      }
      if (!bsNamesCloud.includes('cloud_api_key')) {
        this._db.exec('ALTER TABLE business_settings ADD COLUMN cloud_api_key TEXT')
      }

      // Crea la tabla de cola de sincronizaciÃ³n cloud si no existe.
      // Almacena los payloads pendientes de envÃ­o con reintentos automÃ¡ticos.
      this._db.exec(`
        CREATE TABLE IF NOT EXISTS cloud_sync_queue (
          id           TEXT PRIMARY KEY,
          payload_type TEXT NOT NULL,
          payload_data TEXT NOT NULL,
          status       TEXT NOT NULL DEFAULT 'pending'
                       CHECK(status IN ('pending', 'failed', 'synced')),
          attempts     INTEGER NOT NULL DEFAULT 0,
          created_at   TEXT NOT NULL
        )
      `)

      // Task 28: MigraciÃ³n de identificaciÃ³n visual y ubicaciÃ³n en almacÃ©n.
      // Agrega columnas para almacenar imagen del producto, caso de uso,
      // ubicaciÃ³n fÃ­sica en el almacÃ©n y etiquetas de bÃºsqueda.
      this._runVisualWarehouseMigration()

      // Task 31: MigraciÃ³n para agregar soporte de litros ('lt') al constraint CHECK de unit_type.
      // SQLite no permite ALTER TABLE para modificar CHECK constraints, por lo que
      // se usa la estrategia: CREATE new â†’ INSERT â†’ DROP old â†’ RENAME.
      // NOTA: NO usar ALTER TABLE RENAME TO en la tabla original porque SQLite
      // actualiza internamente las FK constraints de otras tablas para apuntar
      // al nuevo nombre (products_old), y al dropearlo quedan huÃ©rfanas.
      const prodSql = this._db
        .prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='products'")
        .get()
      if (prodSql && !prodSql.sql.includes("'lt'")) {
        this._db.exec(`
          CREATE TABLE products_v2 (
            id          TEXT PRIMARY KEY,
            category_id TEXT NOT NULL REFERENCES categories(id),
            barcode     TEXT UNIQUE,
            name        TEXT NOT NULL,
            unit_type   TEXT NOT NULL CHECK(unit_type IN ('unit', 'kg', 'lt')),
            price_usd   REAL NOT NULL DEFAULT 0,
            stock       REAL NOT NULL DEFAULT 0,
            tax_type    TEXT NOT NULL DEFAULT 'G' CHECK(tax_type IN ('G', 'R', 'E', 'A')),
            image_path        TEXT,
            use_case          TEXT,
            warehouse_location TEXT,
            search_tags       TEXT,
            description       TEXT,
            min_stock         REAL NOT NULL DEFAULT 5,
            status            TEXT NOT NULL DEFAULT 'active',
            is_combo          INTEGER NOT NULL DEFAULT 0,
            is_weighable      INTEGER NOT NULL DEFAULT 0,
            updated_at        TEXT
          );
          INSERT INTO products_v2 (
            id, category_id, barcode, name, unit_type, price_usd, stock, tax_type,
            image_path, use_case, warehouse_location, search_tags,
            description, min_stock, status, is_combo, is_weighable, updated_at
          ) SELECT 
            id, category_id, barcode, name, unit_type, price_usd, stock, tax_type,
            image_path, use_case, warehouse_location, search_tags,
            description, min_stock, status, is_combo, is_weighable, updated_at
          FROM products;
          DROP TABLE products;
          ALTER TABLE products_v2 RENAME TO products;
        `)
      }

      // Agrega void_code a users (cÃ³digo de barras para autorizar voids)
      // NOTA: SQLite no permite UNIQUE en ALTER TABLE ADD COLUMN, se crea Ã­ndice aparte.
      const userCols2 = this._db.pragma('table_info(users)')
      const userNames2 = userCols2.map((c) => c.name)
      if (!userNames2.includes('void_code')) {
        this._db.exec('ALTER TABLE users ADD COLUMN void_code TEXT')
      }
      this._db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_void_code ON users(void_code)')

      // Crea void_log si no existe
      this._db.exec(`
        CREATE TABLE IF NOT EXISTS void_log (
          id         TEXT PRIMARY KEY,
          product_id TEXT NOT NULL,
          product_name TEXT NOT NULL,
          quantity   REAL NOT NULL,
          voided_by  TEXT NOT NULL REFERENCES users(id),
          voided_at  TEXT NOT NULL
        )
      `)

      // ReparaciÃ³n de FKs corruptas: la migraciÃ³n anterior (RENAME TO) hizo que
      // SQLite reescribiera REFERENCES products(id) â†’ REFERENCES "products_old"(id)
      // en el DDL de todas las tablas que tenÃ­an FK a products. Esto dejÃ³ FKs
      // huÃ©rfanas al dropear products_old. Detectamos y reparamos automÃ¡ticamente.
      const FK_TABLES_TO_REPAIR = ['sale_items', 'inventory_movements', 'product_bundles', 'product_offers']
      for (const tbl of FK_TABLES_TO_REPAIR) {
        const row = this._db
          .prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name=?")
          .get(tbl)
        if (row && row.sql && row.sql.includes('products_old')) {
          const data = this._db.prepare(`SELECT * FROM "${tbl}"`).all()
          const correctedSql = row.sql
            .replace(/"products_old"/g, 'products')
            .replace(/products_old/g, 'products')
          this._db.exec(`DROP TABLE "${tbl}"`)
          this._db.exec(correctedSql)
          if (data.length > 0) {
            const cols = Object.keys(data[0])
            const ph = cols.map(() => '?').join(', ')
            const insert = this._db.prepare(
              `INSERT INTO "${tbl}" (${cols.join(', ')}) VALUES (${ph})`
            )
            for (const d of data) insert.run(...cols.map((c) => d[c]))
          }
        }
      }

      // MigraciÃ³n: agrega columnas de pago multi-mÃ©todo a customer_ledger
      // para el sistema de abonos (CreditPaymentModal).
      const clCols = this._db.pragma('table_info(customer_ledger)')
      const clNames = clCols.map((c) => c.name)
      if (!clNames.includes('payment_method')) {
        this._db.exec('ALTER TABLE customer_ledger ADD COLUMN payment_method TEXT')
      }
      if (!clNames.includes('reference_code')) {
        this._db.exec('ALTER TABLE customer_ledger ADD COLUMN reference_code TEXT')
      }
      if (!clNames.includes('amount_bs')) {
        this._db.exec('ALTER TABLE customer_ledger ADD COLUMN amount_bs REAL NOT NULL DEFAULT 0')
      }
      if (!clNames.includes('created_at')) {
        this._db.exec('ALTER TABLE customer_ledger ADD COLUMN created_at TEXT')
        // Pobla created_at retroactivamente con la fecha actual si hay registros
        this._db.exec(
          "UPDATE customer_ledger SET created_at = datetime('now') WHERE created_at IS NULL"
        )
      }

      // Task NUEVO: Columnas de configuraciÃ³n del negocio para facturaciÃ³n venezolana
      const bizCols = this._db.pragma('table_info(business_settings)')
      const bizNames = bizCols.map((c) => c.name)
      if (!bizNames.includes('business_address')) {
        this._db.exec('ALTER TABLE business_settings ADD COLUMN business_address TEXT')
      }
      if (!bizNames.includes('business_phone')) {
        this._db.exec('ALTER TABLE business_settings ADD COLUMN business_phone TEXT')
      }
      if (!bizNames.includes('invoice_type')) {
        this._db.exec("ALTER TABLE business_settings ADD COLUMN invoice_type TEXT NOT NULL DEFAULT 'simplified'")
      }
      if (!bizNames.includes('next_invoice_number')) {
        this._db.exec('ALTER TABLE business_settings ADD COLUMN next_invoice_number INTEGER NOT NULL DEFAULT 1')
      }

      // Task NUEVO: NÃºmero de factura secuencial en sales
      const salesColsNum = this._db.pragma('table_info(sales)')
      const salesNamesNum = salesColsNum.map((c) => c.name)
      if (!salesNamesNum.includes('invoice_number')) {
        this._db.exec('ALTER TABLE sales ADD COLUMN invoice_number INTEGER')
      }

      // Task IMPRESORA: ConfiguraciÃ³n de impresora tÃ©rmica ESC/POS
      const bizColsPrinter = this._db.pragma('table_info(business_settings)')
      const bizNamesPrinter = bizColsPrinter.map((c) => c.name)
      if (!bizNamesPrinter.includes('printer_enabled')) {
        this._db.exec('ALTER TABLE business_settings ADD COLUMN printer_enabled INTEGER NOT NULL DEFAULT 0')
      }
      if (!bizNamesPrinter.includes('printer_ip')) {
        this._db.exec('ALTER TABLE business_settings ADD COLUMN printer_ip TEXT')
      }
      if (!bizNamesPrinter.includes('printer_port')) {
        this._db.exec('ALTER TABLE business_settings ADD COLUMN printer_port INTEGER NOT NULL DEFAULT 9100')
      }
      if (!bizNamesPrinter.includes('printer_paper_width')) {
        this._db.exec('ALTER TABLE business_settings ADD COLUMN printer_paper_width INTEGER NOT NULL DEFAULT 42')
      }
      if (!bizNamesPrinter.includes('printer_encoding')) {
        this._db.exec("ALTER TABLE business_settings ADD COLUMN printer_encoding TEXT NOT NULL DEFAULT 'CP850'")
      }
      if (!bizNamesPrinter.includes('printer_cut_type')) {
        this._db.exec("ALTER TABLE business_settings ADD COLUMN printer_cut_type TEXT NOT NULL DEFAULT 'standard'")
      }

      // CRYPTO: agrega 'CRYPTO' al CHECK de sale_payments.method
      const spSql = this._db
        .prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='sale_payments'")
        .get()
      if (spSql && !spSql.sql.includes("'CRYPTO'")) {
        this._db.exec(`
          ALTER TABLE sale_payments RENAME TO sale_payments_old;
          CREATE TABLE sale_payments (
            id             TEXT PRIMARY KEY,
            sale_id        TEXT NOT NULL REFERENCES sales(id),
            method         TEXT NOT NULL CHECK(method IN ('CASH_USD','CASH_BS','PAGO_MOVIL','ZELLE','CARD','CASHEA','CRYPTO')),
            amount_usd     REAL NOT NULL DEFAULT 0,
            amount_bs      REAL NOT NULL DEFAULT 0,
            exchange_rate  REAL NOT NULL DEFAULT 1,
            reference_code TEXT,
            igtf_amount    REAL NOT NULL DEFAULT 0,
            created_at     TEXT NOT NULL
          );
          INSERT INTO sale_payments SELECT * FROM sale_payments_old;
          DROP TABLE sale_payments_old;
        `)
      }

      // Repara datos corruptos de sale_payments causados por SELECT * con
      // distinto orden de columnas entre la tabla vieja y la nueva.
      // La migraciÃ³n CRYPTO recreÃ³ la tabla intercambiando created_at â†” igtf_amount
      // en el orden posicional, pero el INSERT INTO ... SELECT * copiÃ³ por posiciÃ³n.
      // Detecta filas corruptas: created_at (texto) no parece fecha ISO (sin guiones)
      // y igtf_amount (real) es anÃ³malamente grande.
      const spCols = this._db.pragma('table_info(sale_payments)')
      const spNames = spCols.map((c) => c.name)
      if (spNames.includes('igtf_amount') && spNames.includes('created_at')) {
        const corrupted = this._db.prepare(
          `SELECT COUNT(*) AS cnt FROM sale_payments
           WHERE created_at NOT LIKE '%-%'
             AND CAST(igtf_amount AS REAL) > 100`
        ).get()
        if (corrupted && corrupted.cnt > 0) {
          this._db.exec(`
            UPDATE sale_payments SET
              igtf_amount = ROUND(CAST(created_at AS REAL), 2),
              created_at = COALESCE(
                (SELECT s.created_at FROM sales s WHERE s.id = sale_id),
                datetime('now')
              )
            WHERE created_at NOT LIKE '%-%'
              AND CAST(igtf_amount AS REAL) > 100
          `)
        }
      }
    })

    migrate()

    // Backfill: asigna invoice_number secuencial retroactivo a ventas existentes
    const { maxInvoice } = this._db.prepare(
      "SELECT COALESCE(MAX(invoice_number), 0) AS maxInvoice FROM sales"
    ).get()
    if (maxInvoice === 0) {
      const nullInvoices = this._db.prepare(
        "SELECT id FROM sales WHERE invoice_number IS NULL ORDER BY created_at ASC"
      ).all()
      if (nullInvoices.length > 0) {
        const updateStmt = this._db.prepare(
          "UPDATE sales SET invoice_number = ? WHERE id = ?"
        )
        let counter = 1
        for (const row of nullInvoices) {
          updateStmt.run(counter, row.id)
          counter++
        }
        // Actualiza el contador global de business_settings
        const { current } = this._db.prepare(
          "SELECT COALESCE(next_invoice_number, 1) AS current FROM business_settings LIMIT 1"
        ).get()
        if (current) {
          this._db.prepare(
            "UPDATE business_settings SET next_invoice_number = ?"
          ).run(Math.max(current, counter))
        }
      }
    }

    // Seguridad: elimina cualquier tabla residual de migraciones fallidas
    this._db.exec('DROP TABLE IF EXISTS products_old')
    this._db.exec('DROP TABLE IF EXISTS products_v2')
  }

  /**
   * Retorna la instancia activa de better-sqlite3.
   * @returns {import('better-sqlite3').Database}
   * @throws {Error} Si se llama antes de connect().
   */
  getDb() {
    if (!this._db) {
      throw new Error('La base de datos no estÃ¡ inicializada. Llama a connect() primero.')
    }
    return this._db
  }

  /**
   * Cierra la conexiÃ³n de forma segura.
   * Debe llamarse cuando la aplicaciÃ³n se cierra (evento 'before-quit').
   */
  close() {
    if (this._db) {
      this._db.close()
      this._db = null
    }
  }

  /**
   * Indica si la conexiÃ³n estÃ¡ activa.
   * @returns {boolean}
   */
  get isConnected() {
    return this._db !== null && this._db.open
  }
}

// Exportamos la clase para poder instanciarla en los tests con ':memory:'
// y el singleton para uso en el proceso principal de producciÃ³n
export { DatabaseManager }
export const databaseManager = new DatabaseManager()
