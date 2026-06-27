/**
 * Schema SQL completo de Reina POS.
 * Cada sentencia usa CREATE TABLE IF NOT EXISTS para que la migraciÃ³n
 * sea idempotente y segura de ejecutar en cada arranque de la aplicaciÃ³n.
 *
 * Tipos SQLite usados:
 *   TEXT    â†’ strings, UUIDs, fechas ISO-8601, enums
 *   INTEGER â†’ booleanos (0/1), conteos
 *   REAL    â†’ valores monetarios y tasas de cambio
 */

// --- ConfiguraciÃ³n del negocio y licencia ---
const CREATE_BUSINESS_SETTINGS = `
  CREATE TABLE IF NOT EXISTS business_settings (
    id                  TEXT PRIMARY KEY,
    business_name       TEXT NOT NULL,
    rif                 TEXT NOT NULL,
    tenant_id           TEXT NOT NULL,
    license_key         TEXT NOT NULL,
    license_mode        TEXT NOT NULL CHECK(license_mode IN ('FLAT', 'PER_NODE')),
    max_nodes           INTEGER NOT NULL DEFAULT 1,
    enable_credit_system INTEGER NOT NULL DEFAULT 0 CHECK(enable_credit_system IN (0, 1)),
    enable_cloud_sync   INTEGER NOT NULL DEFAULT 0 CHECK(enable_cloud_sync IN (0, 1)),
    last_clock_check    TEXT               -- Anti-rollback: Ãºltima verificaciÃ³n de reloj (ISO 8601)
  );
`

// --- Usuarios del sistema ---
const CREATE_USERS = `
  CREATE TABLE IF NOT EXISTS users (
    id            TEXT PRIMARY KEY,
    username      TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role          TEXT NOT NULL CHECK(role IN ('admin', 'cashier')),
    p2p_token     TEXT
  );
`

// --- Turnos de caja ---
const CREATE_CASH_SHIFTS = `
  CREATE TABLE IF NOT EXISTS cash_shifts (
    id               TEXT PRIMARY KEY,
    user_id          TEXT NOT NULL REFERENCES users(id),
    opening_time     TEXT NOT NULL,
    closing_time     TEXT,
    opening_balance  REAL NOT NULL DEFAULT 0,
    expected_balance REAL,
    actual_balance   REAL,
    status           TEXT NOT NULL CHECK(status IN ('open', 'closed'))
  );
`

// --- CategorÃ­as jerÃ¡rquicas de inventario (parent_id permite sub-categorÃ­as) ---
const CREATE_CATEGORIES = `
  CREATE TABLE IF NOT EXISTS categories (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    description TEXT,
    parent_id   TEXT REFERENCES categories(id),
    updated_at  TEXT NOT NULL
  );
`

// --- Productos del inventario ---
// Task 28: Agregadas columnas image_path, use_case, warehouse_location, search_tags
const CREATE_PRODUCTS = `
  CREATE TABLE IF NOT EXISTS products (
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
    search_tags       TEXT
  );
`

// --- Ventas (cabecera) ---
const CREATE_SALES = `
  CREATE TABLE IF NOT EXISTS sales (
    id            TEXT PRIMARY KEY,
    user_id       TEXT NOT NULL REFERENCES users(id),
    shift_id      TEXT NOT NULL REFERENCES cash_shifts(id),
    customer_id   TEXT REFERENCES customers(id),
    total_usd     REAL NOT NULL DEFAULT 0,
    exchange_rate REAL NOT NULL DEFAULT 1,
    total_bs      REAL NOT NULL DEFAULT 0,
    created_at    TEXT NOT NULL
  );
`

// --- Ãtems de cada venta ---
const CREATE_SALE_ITEMS = `
  CREATE TABLE IF NOT EXISTS sale_items (
    id          TEXT PRIMARY KEY,
    sale_id     TEXT NOT NULL REFERENCES sales(id),
    product_id  TEXT NOT NULL REFERENCES products(id),
    quantity    REAL NOT NULL DEFAULT 1,
    price_usd   REAL NOT NULL DEFAULT 0,
    total_usd   REAL NOT NULL DEFAULT 0
  );
`

// --- Pagos asociados a una venta (soporta pagos mixtos) ---
const CREATE_SALE_PAYMENTS = `
  CREATE TABLE IF NOT EXISTS sale_payments (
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
`

// --- Clientes (usan UUIDv5 basado en nÃºmero de identificaciÃ³n para evitar duplicados offline) ---
const CREATE_CUSTOMERS = `
  CREATE TABLE IF NOT EXISTS customers (
    id                    TEXT PRIMARY KEY,
    identification_number TEXT NOT NULL UNIQUE,
    full_name             TEXT NOT NULL
  );
`

// --- Libro mayor de crÃ©ditos (fiados) ---
const CREATE_CUSTOMER_LEDGER = `
  CREATE TABLE IF NOT EXISTS customer_ledger (
    id            TEXT PRIMARY KEY,
    customer_id   TEXT NOT NULL REFERENCES customers(id),
    sale_id       TEXT REFERENCES sales(id),
    user_id       TEXT NOT NULL REFERENCES users(id),
    type          TEXT NOT NULL CHECK(type IN ('CHARGE', 'PAYMENT')),
    amount_usd    REAL NOT NULL DEFAULT 0,
    exchange_rate REAL NOT NULL DEFAULT 1
  );
`

// --- HistÃ³rico de tasas de cambio BCV (auditorÃ­a completa) ---
const CREATE_EXCHANGE_RATES_HISTORY = `
  CREATE TABLE IF NOT EXISTS exchange_rates_history (
    id         TEXT PRIMARY KEY,
    rate       REAL NOT NULL CHECK(rate > 0),
    user_id    TEXT NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL
  );
`

// --- Componentes de combos/bundles de productos ---
// combo_id apunta al producto padre (is_combo = 1)
// product_id apunta al componente individual
const CREATE_PRODUCT_BUNDLES = `
  CREATE TABLE IF NOT EXISTS product_bundles (
    id         TEXT PRIMARY KEY,
    combo_id   TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    product_id TEXT NOT NULL REFERENCES products(id),
    quantity   REAL NOT NULL DEFAULT 1 CHECK(quantity > 0)
  );
`

// --- Movimientos de inventario (mermas, ajustes, correcciones) ---
// Tarea 5F: trazabilidad completa de cada cambio de stock fuera de ventas.
// quantity puede ser negativo solo en tipo 'correction' (para sumar stock).
const CREATE_INVENTORY_MOVEMENTS = `
  CREATE TABLE IF NOT EXISTS inventory_movements (
    id         TEXT PRIMARY KEY,
    product_id TEXT NOT NULL REFERENCES products(id),
    user_id    TEXT NOT NULL REFERENCES users(id),
    type       TEXT NOT NULL CHECK(type IN ('damaged','expired','internal_use','donation','correction','sale')),
    quantity   REAL NOT NULL,
    notes      TEXT,
    created_at TEXT NOT NULL
  );
`

// --- Task 23: Ofertas programadas de productos ---
// Permite definir descuentos con fecha de inicio y fin para campaÃ±asä¿ƒé”€.
const CREATE_PRODUCT_OFFERS = `
  CREATE TABLE IF NOT EXISTS product_offers (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id     TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    discount_type  TEXT NOT NULL CHECK(discount_type IN ('percentage', 'fixed')),
    discount_value REAL NOT NULL,
    start_date     TEXT NOT NULL,
    end_date       TEXT NOT NULL,
    is_active      INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0, 1))
  );
`

// --- Registro de voids autorizados por supervisor ---
const CREATE_VOID_LOG = `
  CREATE TABLE IF NOT EXISTS void_log (
    id           TEXT PRIMARY KEY,
    product_id   TEXT NOT NULL,
    product_name TEXT NOT NULL,
    quantity     REAL NOT NULL,
    voided_by    TEXT NOT NULL REFERENCES users(id),
    voided_at    TEXT NOT NULL
  );
`

/**
 * Lista ordenada de todas las sentencias de migraciÃ³n.
 */
export const MIGRATION_STATEMENTS = [
  CREATE_BUSINESS_SETTINGS,
  CREATE_USERS,
  CREATE_CASH_SHIFTS,
  CREATE_CATEGORIES,
  CREATE_PRODUCTS,
  CREATE_CUSTOMERS,
  CREATE_SALES,
  CREATE_SALE_ITEMS,
  CREATE_SALE_PAYMENTS,
  CREATE_CUSTOMER_LEDGER,
  CREATE_EXCHANGE_RATES_HISTORY,
  CREATE_PRODUCT_BUNDLES,
  CREATE_INVENTORY_MOVEMENTS,
  CREATE_PRODUCT_OFFERS,
  CREATE_VOID_LOG
]

/**
 * Nombres de todas las tablas del schema, usados en los tests para verificar
 * que la migraciÃ³n las creÃ³ correctamente.
 */
export const ALL_TABLE_NAMES = [
  'business_settings',
  'users',
  'cash_shifts',
  'categories',
  'products',
  'customers',
  'sales',
  'sale_items',
  'sale_payments',
  'customer_ledger',
  'exchange_rates_history',
  'product_bundles',
  'inventory_movements',
  'product_offers',
  'void_log'
]
