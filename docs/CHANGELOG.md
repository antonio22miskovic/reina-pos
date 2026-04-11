# NEXA POS — CHANGELOG DE DESARROLLO

> Historial completo de cambios, commit a commit, test a test.
> Última actualización: Abril 2026

---

## Stack Tecnológico

| Capa | Tecnología |
|---|---|
| Runtime | Electron.js + electron-vite |
| Frontend | React 19 + Vite + Tailwind CSS v4 |
| State | Zustand |
| Base de Datos | SQLite (better-sqlite3, WAL mode) |
| Autenticación | bcryptjs |
| IDs | uuid (v4/v5) |
| Hardware | systeminformation |
| HTTP | axios + cheerio |
| Excel | xlsx |
| Tests | Vitest |

## Reglas Globales de Código

- **Idioma:** Código en inglés, comentarios en español
- **Validación:** Estricta en cada función y handler IPC
- **Respuesta IPC:** Siempre `{ success, data?, error? }`
- **Errores:** `try/catch` en todas las operaciones async del Main Process
- **Tests:** Obligatorios por cada módulo nuevo

---

## `33a12c6` — feat(task-0): Hardware Fingerprint (Licenciamiento)

### Objetivo
Generar un identificador único e inmutable por máquina para el sistema de licenciamiento anti-piratería.

### Archivos
- `src/main/utils/hardware.js`
- `tests/main/utils/hardware.test.js`

### Cambios
- `getHardwareFingerprint()`: lee `baseboard.serial` + `cpu.processorId` via `systeminformation` en paralelo, genera SHA-256 con `crypto` nativo de Node
- `isValidHardwareString()`: rechaza null, vacíos, solo espacios y caracteres de control (ASCII 0-31)
- Fallbacks seguros: `UNKNOWN_BASEBOARD` / `UNKNOWN_CPU` para VMs sin acceso a WMI
- Handler IPC `get-hardware-id` con respuesta `{ success, data: hash }`
- Verificación de salida: hash debe tener exactamente 64 chars hex
- Mostrado en `App.jsx` para verificación visual

### Tests (7)
| # | Descripción | Estado |
|---|---|---|
| 1 | Retorna hash SHA-256 válido (64 chars hex) en lectura exitosa | ✅ |
| 2 | Determinismo: misma entrada = mismo hash siempre | ✅ |
| 3 | Fallback cuando hardware retorna null | ✅ |
| 4 | Fallback cuando hardware retorna strings vacíos | ✅ |
| 5 | Fallback a cpu.brand cuando processorId no disponible | ✅ |
| 6 | Lanza error cuando systeminformation falla completamente | ✅ |
| 7 | Hashes distintos para máquinas con hardware diferente | ✅ |

---

## `b613eb2` — feat(task-2a): Motor SQLite + WAL + Schema Migration

### Objetivo
Establecer la capa de persistencia del proceso principal con SQLite en modo WAL.

### Archivos
- `src/main/db/schema.js`
- `src/main/db/databaseManager.js`
- `tests/main/db/databaseManager.test.js`

### Cambios
- 11 tablas con `CREATE TABLE IF NOT EXISTS` (idempotente)
- `PRAGMA journal_mode = WAL` + `PRAGMA foreign_keys = ON`
- Clase `DatabaseManager`: `connect()`, `_runMigrations()`, `getDb()`, `close()`
- Importación dinámica de `electron` para compatibilidad con Vitest
- Exporta clase (tests) y singleton (producción)
- Migración en transacción atómica: o se crean todas las tablas o ninguna

### Tests (12)
| # | Descripción | Estado |
|---|---|---|
| 1 | Se conecta correctamente a DB en memoria | ✅ |
| 2 | Activa WAL (o 'memory' en :memory: que no soporta WAL) | ✅ |
| 3 | Activa foreign_keys = 1 | ✅ |
| 4 | isConnected false antes de connect() | ✅ |
| 5 | isConnected false después de close() | ✅ |
| 6 | Crea todas las tablas del schema (sqlite_master) | ✅ |
| 7 | Migración idempotente: connect() dos veces sin error | ✅ |
| 8 | Error si getDb() antes de connect() | ✅ |
| 9 | Error si ruta es string vacío | ✅ |
| 10 | Error si ruta es solo espacios | ✅ |
| 11 | Error si ruta no es string | ✅ |
| 12 | Error si ruta apunta a directorio inexistente | ✅ |

---

## `ec15635` — feat(task-2b): First-Run Wizard UI & Logic

### Objetivo
Implementar el flujo de primer arranque con wizard de 3 pasos y validación de RIF venezolano.

### Archivos
- `src/main/ipc/setupHandlers.js`
- `src/preload/index.js`
- `src/renderer/src/store/appStore.js`
- `src/renderer/src/utils/validators.js`
- `src/renderer/src/utils/validators.test.js`
- `src/renderer/src/components/SetupWizard.jsx`
- `src/renderer/src/components/LoginScreen.jsx` (placeholder)
- `src/renderer/src/App.jsx`

### Cambios
- `check-setup-status`: verifica si `business_settings` tiene datos
- `save-initial-config`: bcrypt 12 rondas + transacción atómica (INSERT business_settings + users)
- Wizard 3 pasos dark mode: Licencia, Negocio (RIF venezolano), Admin
- Validación RIF: `/^[VJGEPvjgep]-\d{8,9}(-\d)?$/`
- Toggle Enable Credit System
- Zustand store: vistas `loading/wizard/login/dashboard`
- `App.jsx`: `checkSetupStatus()` al montar → wizard o login

### Tests (25)
**isValidVenezuelanRif — válidos (7)**
| # | Caso | Estado |
|---|---|---|
| 1 | J-12345678-0 (8 dígitos + verificador) | ✅ |
| 2 | V-09876543 (8 dígitos sin verificador) | ✅ |
| 3 | G-123456789 (9 dígitos) | ✅ |
| 4 | E-12345678-1 | ✅ |
| 5 | P-98765432-3 | ✅ |
| 6 | j-12345678-0 (minúscula) | ✅ |
| 7 | v-09876543 (minúscula) | ✅ |

**isValidVenezuelanRif — inválidos (8)**
| # | Caso | Estado |
|---|---|---|
| 8 | A-12345678 (letra no permitida) | ✅ |
| 9 | A-123 (menos de 8 dígitos) | ✅ |
| 10 | J12345678 (sin guion) | ✅ |
| 11 | 12345678 (solo números) | ✅ |
| 12 | '' (vacío) | ✅ |
| 13 | null | ✅ |
| 14 | undefined | ✅ |
| 15 | J-1234567A (char no numérico) | ✅ |
| 16 | J-1234 5678 (espacio interno) | ✅ |

**isValidPassword (5)**
| # | Caso | Estado |
|---|---|---|
| 17 | Acepta exactamente 8 caracteres | ✅ |
| 18 | Acepta más de 8 caracteres | ✅ |
| 19 | Rechaza menos de 8 caracteres | ✅ |
| 20 | Rechaza string vacío | ✅ |
| 21-25 | Rechaza null, undefined, etc. | ✅ |

---

## `010a891` — feat(task-3): Authentication & IPC Bridge Security

### Objetivo
Sistema de login seguro con protección contra timing attacks y user enumeration.

### Archivos
- `src/main/ipc/authHandlers.js`
- `tests/main/ipc/authHandlers.test.js`
- `src/renderer/src/components/LoginScreen.jsx`
- `src/renderer/src/components/Layout.jsx`
- `src/renderer/src/components/Dashboard.jsx` (placeholder)
- `src/renderer/src/store/appStore.js` (actualizado)

### Cambios
- `auth:login` con timing attack prevention (bcrypt.compare con hash ficticio si usuario no existe)
- User enumeration prevention: mensaje genérico `"Invalid credentials."` siempre
- Nunca retorna `password_hash` en la respuesta
- Validación longitud máxima 256 chars en username y password
- Normalización username a minúsculas antes de consulta
- `LoginScreen`: toggle show/hide password + spinner de carga
- `Layout`: avatar con inicial, nombre, rol y botón Logout
- Store: `login(user)`, `logout()`, `currentUser`

### Tests (13)
| # | Descripción | Estado |
|---|---|---|
| 1 | validateLoginPayload: retorna null para payload válido | ✅ |
| 2 | Error si payload null | ✅ |
| 3 | Error si username vacío | ✅ |
| 4 | Error si password vacío | ✅ |
| 5 | Error si username > 256 chars | ✅ |
| 6 | Error si password > 256 chars | ✅ |
| 7 | loginLogic: retorna success:true con { id, username, role } | ✅ |
| 8 | Nunca incluye password_hash en respuesta exitosa | ✅ |
| 9 | Acepta username en mayúsculas (normalización) | ✅ |
| 10 | Contraseña incorrecta → "Invalid credentials." | ✅ |
| 11 | Usuario inexistente → mismo mensaje genérico (anti user enumeration) | ✅ |
| 12 | Payload null → success:false | ✅ |
| 13 | Username numérico → success:false | ✅ |

---

## `9926925` — feat(task-4): BCV Exchange Rate Module

### Objetivo
Gestión de tasa de cambio USD/VES con histórico de auditoría e indicador visual en el header.

### Archivos
- `src/main/ipc/settingsHandlers.js`
- `tests/main/ipc/settingsHandlers.test.js`
- `src/renderer/src/components/CurrencySettings.jsx`
- `src/renderer/src/components/Layout.jsx` (actualizado)
- `src/renderer/src/utils/currency.js`
- `tests/renderer/utils/currency.test.js`
- `src/main/db/databaseManager.js` (migración `last_rate`)

### Cambios
- Tabla `exchange_rates_history` + columna `last_rate` en `business_settings`
- `settings:update-exchange-rate`: valida rate > 0, inserta histórico, actualiza caché en transacción
- `settings:get-current-rate`: JOIN con users para traer username
- `settings:get-rate-history`: últimos N registros (límite validado 1-100)
- Indicador BCV en header: 🟢 verde (hoy), �� ámbar (desactualizada), ⚫ gris (sin tasa)
- Tooltip con fecha y usuario de última actualización
- `currency.js`: `formatUSD()`, `formatVES()`, `toVES()`, `toUSD()` con `toFixed(2)`

### Tests (32)
**validateRatePayload (8)**
| # | Caso | Estado |
|---|---|---|
| 1 | Acepta payload válido | ✅ |
| 2 | Rechaza rate = 0 | ✅ |
| 3 | Rechaza rate negativa | ✅ |
| 4 | Rechaza rate string | ✅ |
| 5 | Rechaza rate Infinity | ✅ |
| 6 | Rechaza rate NaN | ✅ |
| 7 | Rechaza userId vacío | ✅ |
| 8 | Rechaza payload null | ✅ |

**Auditoría (4)**
| # | Caso | Estado |
|---|---|---|
| 9 | Guarda user_id correcto en el registro | ✅ |
| 10 | Guarda la tasa correcta | ✅ |
| 11 | Actualiza last_rate en business_settings | ✅ |
| 12 | Acumula múltiples registros correctamente | ✅ |

**currency.js (20)**
| # | Caso | Estado |
|---|---|---|
| 13-16 | formatUSD: positivo, cero, no numérico, Infinity | ✅ |
| 17-18 | formatVES: positivo, no numérico | ✅ |
| 19 | toVES: $10 × 36.55 = exactamente 365.50 (no 365.5000000001) | ✅ |
| 20-25 | toVES: $1, $0, rate=0, negativa, no numérico, 2 decimales | ✅ |
| 26-28 | toUSD: 365.50÷36.55=$10, rate=0, null | ✅ |

---

## `8596ef9` — feat(task-4-addon): BCV Web Scraper

### Objetivo
Obtener la tasa oficial del BCV via scraping para autocompletar el input sin guardar automáticamente.

### Archivos
- `src/main/ipc/settingsHandlers.js` (función `scrapeBcvRate`)
- `src/renderer/src/components/CurrencySettings.jsx` (botón BCV)

### Cambios
- `settings:fetch-bcv-rate`: GET a `bcv.org.ve`, SSL desactivado (`rejectUnauthorized: false`), User-Agent Chrome, cheerio parsea `#dolar strong`
- Limpieza de datos: coma venezolana → punto, `parseFloat`
- Botón "⚡ Obtener del BCV" autocompleta input **SIN guardar**
- Spinner durante consulta, error en rojo si falla

### Tests (4)
| # | Caso | Estado |
|---|---|---|
| 1 | HTML mock exitoso: `36,5521` → `36.5521` | ✅ |
| 2 | Timeout de red → error controlado | ✅ |
| 3 | HTML sin elemento esperado → error | ✅ |
| 4 | Valor no numérico en elemento → error | ✅ |

---

## `6c4631f` — refactor: Migración de Tests a `tests/`

### Objetivo
Separar archivos de prueba del código de producción.

### Cambios
- 6 archivos `.test.js` movidos de `src/` a `tests/`
- Estructura: `tests/main/db/`, `tests/main/ipc/`, `tests/main/utils/`, `tests/renderer/utils/`
- Imports actualizados a `../../../src/...`
- Vitest detecta automáticamente con `**/*.test.js`

---

## `d2a926c` + `77f0bc9` — feat(task-5a): Inventory Categories CRUD

### Objetivo
Gestión completa de categorías jerárquicas con límite de profundidad y prevención de ciclos.

### Archivos
- `src/main/ipc/categoryHandlers.js`
- `tests/main/ipc/categoryHandlers.test.js`
- `src/renderer/src/components/inventory/CategoryManager.jsx`
- `src/main/db/databaseManager.js` (migración `color`, `icon`)

### Cambios
- CRUD completo con árbol anidado (`buildCategoryTree` O(1) via mapa)
- Migración incremental: columnas `color` e `icon` en `categories`
- `MAX_CATEGORY_DEPTH = 3` (Categoría > Subcategoría > Sección)
- `getCategoryDepth()`: sube cadena de `parent_id` hasta la raíz
- `isDescendant()`: previene ciclos al reasignar padre
- Botón `+` en cada nodo: abre formulario con `parent_id` preseleccionado (1 clic)
- Select de padre con indentación visual y badge de nivel
- Barra de color lateral por profundidad (indigo/violet/teal)

### Tests (28)
**validateCategoryPayload (5)**
| # | Caso | Estado |
|---|---|---|
| 1 | Acepta payload válido | ✅ |
| 2 | Rechaza null | ✅ |
| 3 | Rechaza nombre vacío | ✅ |
| 4 | Rechaza solo espacios | ✅ |
| 5 | Rechaza nombre > 100 caracteres | ✅ |

**buildCategoryTree (5)**
| # | Caso | Estado |
|---|---|---|
| 6 | Lista vacía → [] | ✅ |
| 7 | Raíces sin hijos | ✅ |
| 8 | Anida subcategorías en padre correcto | ✅ |
| 9 | Múltiples niveles (Víveres > Harinas > Maíz) | ✅ |
| 10 | Múltiples raíces con hijos distintos | ✅ |

**getCategoryDepth (3)**
| # | Caso | Estado |
|---|---|---|
| 11 | Nivel 1 para categoría raíz | ✅ |
| 12 | Nivel 2 para subcategoría directa | ✅ |
| 13 | Nivel 3 para sección (tercer nivel) | ✅ |

**Límite de profundidad (3)**
| # | Caso | Estado |
|---|---|---|
| 14 | MAX_CATEGORY_DEPTH = 3 | ✅ |
| 15 | Bloquea creación de nivel 4 | ✅ |
| 16 | Permite exactamente nivel 3 | ✅ |

**isDescendant (4)**
| # | Caso | Estado |
|---|---|---|
| 17 | false si no hay relación de descendencia | ✅ |
| 18 | true si target es hijo directo del ancestro | ✅ |
| 19 | true si target es nieto del ancestro | ✅ |
| 20 | false para self-check | ✅ |

**Creación, Lectura y Borrado (8)**
| # | Caso | Estado |
|---|---|---|
| 21 | Crea categoría principal correctamente | ✅ |
| 22 | Crea subcategoría con parent_id válido | ✅ |
| 23 | Guarda color e ícono correctamente | ✅ |
| 24 | Árbol con subcategorías anidadas | ✅ |
| 25 | Categorías sin padre aparecen como raíces | ✅ |
| 26 | No permite borrar si tiene subcategorías | ✅ |
| 27 | Permite borrar sin hijos ni productos | ✅ |
| 28 | No permite borrar si tiene productos asociados | ✅ |

---

## `6e2a791` — feat(task-5b): Product CRUD, Pricing & Stock Alerts

### Objetivo
Gestión de productos con precios multimoneda, alertas de stock bajo y validaciones de integridad.

### Archivos
- `src/main/ipc/productHandlers.js`
- `tests/main/ipc/productHandlers.test.js`
- `src/renderer/src/components/inventory/ProductManager.jsx`
- `src/main/db/databaseManager.js` (migración `description`, `min_stock`, `status`)

### Cambios
- Migración incremental: `description`, `min_stock` (DEFAULT 5), `status` (DEFAULT active) en `products`
- `inventory:save-product`: upsert por id, barcode único, FK categoría validada
- `inventory:get-products`: JOIN + `is_low_stock` calculado en SQL
- `inventory:delete-product`: bloquea si `stock > 0`
- `StockBadge`: "Agotado" rojo si `stock=0`, ⚠️ ámbar si `stock<=min_stock`
- Conversión USD→Bs en tiempo real con `currentRate` del store
- Selector de categoría con indentación jerárquica

### Tests (24)
| # | Descripción | Estado |
|---|---|---|
| 1 | validateProductPayload: acepta payload válido | ✅ |
| 2-4 | Rechaza null, nombre vacío, category_id vacío | ✅ |
| 5 | Rechaza unit_type inválido | ✅ |
| 6 | Acepta kg y lt | ✅ |
| 7 | Rechaza price_usd negativo | ✅ |
| 8 | Acepta price_usd = 0 | ✅ |
| 9 | Rechaza stock negativo | ✅ |
| 10 | Rechaza min_stock negativo | ✅ |
| 11 | Rechaza status inválido | ✅ |
| 12 | Permite dos productos sin barcode (null no viola UNIQUE) | ✅ |
| 13 | Bloquea mismo barcode | ✅ |
| 14 | Permite barcodes distintos | ✅ |
| 15 | isLowStock: true cuando stock < min_stock (3 < 5) | ✅ |
| 16 | isLowStock: true cuando stock === min_stock (5 = 5) | ✅ |
| 17 | isLowStock: false cuando stock > min_stock (6 > 5) | ✅ |
| 18 | isLowStock: true cuando stock = 0 | ✅ |
| 19 | isLowStock: false para inputs inválidos | ✅ |
| 20 | Precio float almacenado con precisión | ✅ |
| 21 | Precio 0 almacenado correctamente | ✅ |
| 22 | $10 × 36.55 = exactamente 365.50 Bs | ✅ |
| 23 | Permite borrar producto con stock 0 | ✅ |
| 24 | Bloquea borrar producto con stock > 0 | ✅ |

---

## `d11b259` — feat(barcode-ux): Escáner de Barras y Validación en Tiempo Real

### Objetivo
Optimizar el formulario de productos para trabajar con lectores de códigos de barras físicos.

### Archivos
- `src/main/ipc/productHandlers.js` (handler `get-product-by-barcode`)
- `src/renderer/src/components/inventory/ProductManager.jsx`
- `src/preload/index.js`

### Cambios
- `inventory:get-product-by-barcode`: busca por barcode exacto con JOIN a categories
- `autoFocus` en campo barcode (primer campo del formulario)
- `onKeyDown` en barcode: Enter mueve foco al nombre (flujo lector físico)
- Validación de duplicados con debounce 300ms
- Borde ámbar + banner + botón "Editar existente" si hay duplicado
- Botón principal cambia a "Editar Producto Existente" si hay duplicado
- `tabIndex` 1-8: Barcode→Nombre→Categoría→Unidad→Precio→Stock→MinStock→Desc
- Enter en `min_stock` (último campo) envía el formulario automáticamente

### Tests (4)
| # | Descripción | Estado |
|---|---|---|
| 1 | Retorna producto correcto al buscar por barcode existente | ✅ |
| 2 | Retorna null si barcode no existe | ✅ |
| 3 | La búsqueda previa previene duplicados antes del INSERT | ✅ |
| 4 | Permite buscar con trim() (espacios ignorados) | ✅ |

---

## `8c9106d` — feat(task-7): Shift Management (Turnos de Caja)

### Objetivo
Apertura, seguimiento y cierre de turnos con bloqueo de seguridad en el dashboard.

### Archivos
- `src/main/ipc/shiftHandlers.js`
- `tests/main/ipc/shiftHandlers.test.js`
- `src/renderer/src/components/shifts/OpenShiftScreen.jsx`
- `src/renderer/src/components/shifts/CloseShiftView.jsx`
- `src/renderer/src/components/Dashboard.jsx` (reescrito)
- `src/renderer/src/store/appStore.js` (activeShift)
- `src/main/db/databaseManager.js` (migración cash_shifts)

### Cambios
- Migración incremental: `initial_cash_usd`, `initial_cash_ves`, `final_cash_usd`, `final_cash_ves`, `notes` en `cash_shifts`
- `shifts:get-active`: JOIN con users, `total_sales_usd` preparado para Tarea 8
- `shifts:open`: bloquea si ya hay turno abierto para el usuario
- `shifts:close`: calcula `expected_balance` sumando ventas del turno
- `OpenShiftScreen`: pantalla de bloqueo con formulario de efectivo inicial USD y Bs
- `CloseShiftView`: resumen de jornada (duración, ventas, montos) + formulario de cierre
- `Dashboard`: verifica turno al montar, bloquea si no hay turno activo
- Store: `activeShift`, `fetchActiveShift()`, `logout()` limpia el turno

### Tests (19)
**validateOpenPayload (7)**
| # | Caso | Estado |
|---|---|---|
| 1 | Acepta payload válido (solo userId) | ✅ |
| 2 | Acepta con montos iniciales válidos | ✅ |
| 3 | Rechaza payload null | ✅ |
| 4 | Rechaza userId vacío | ✅ |
| 5 | Rechaza initialCashUsd negativo | ✅ |
| 6 | Rechaza initialCashVes negativo | ✅ |
| 7 | Acepta montos iniciales en cero | ✅ |

**validateClosePayload (4)**
| # | Caso | Estado |
|---|---|---|
| 8 | Acepta payload válido | ✅ |
| 9 | Rechaza shiftId vacío | ✅ |
| 10 | Rechaza userId vacío | ✅ |
| 11 | Rechaza finalCashUsd negativo | ✅ |

**Apertura (4)**
| # | Caso | Estado |
|---|---|---|
| 12 | Crea turno con status 'open' correctamente | ✅ |
| 13 | Persiste montos iniciales USD y Bs | ✅ |
| 14 | No permite doble turno para mismo usuario | ✅ |
| 15 | Permite turnos simultáneos a usuarios distintos | ✅ |

**Cierre (4)**
| # | Caso | Estado |
|---|---|---|
| 16 | Guarda timestamp de closing_time | ✅ |
| 17 | Persiste montos finales USD y Bs | ✅ |
| 18 | Turno cerrado no aparece como activo | ✅ |
| 19 | Persiste notas del cierre | ✅ |

---

## `c182d56` + `3176831` — feat(task-5e): Sistema de Combos (Bundles)

### Objetivo
Registrar combos con códigos manuales y precios de oferta, descontando automáticamente los productos individuales al venderse.

### Archivos
- `src/main/db/schema.js` (tabla `product_bundles`)
- `src/main/ipc/productHandlers.js` (combos + `resolveSaleItems`)
- `tests/main/ipc/productHandlers.test.js`
- `src/renderer/src/components/inventory/ProductManager.jsx` (reescrito)
- `src/main/db/databaseManager.js` (migración `is_combo`)

### Cambios
- Tabla `product_bundles`: `id`, `combo_id` FK `ON DELETE CASCADE`, `product_id` FK, `quantity`
- Migración incremental: `is_combo INTEGER DEFAULT 0` en `products`
- `save-product`: guarda componentes en transacción atómica si `is_combo=true`
- `get-product-by-barcode`: adjunta componentes si es combo
- `delete-product`: bloquea si el producto es componente de un combo activo
- `get-bundle-components`: nuevo handler
- `resolveSaleItems()`: explota combos para descuento de stock (preparación Tarea 6)
- Switch "¿Es un Combo?" en formulario
- `BundleComponentSelector`: buscador dropdown + control de cantidad
- Badge "Combo" en tabla, `StockBadge` muestra "Dinámico"

### Fix incluido
- `ProductManager.jsx` tenía bytes nulos (0x00) que impedían a esbuild detectar el `export default`
- Síntoma: pantalla en blanco al arrancar la app
- Solución: reescribir con PowerShell `[System.IO.File]::WriteAllText()` UTF-8 sin BOM

### Tests (12 nuevos)
**Combos (4)**
| # | Caso | Estado |
|---|---|---|
| 1 | Identifica combo por barcode (is_combo = 1) | ✅ |
| 2 | Precio de oferta manual ≠ suma de componentes | ✅ |
| 3 | No permite borrar componente de combo activo | ✅ |
| 4 | Stock del combo = 0 (dinámico) | ✅ |

**resolveSaleItems (4)**
| # | Caso | Estado |
|---|---|---|
| 5 | Pasa productos simples sin modificar | ✅ |
| 6 | Explota combo en componentes para descuento de stock | ✅ |
| 7 | Multiplica cantidad: 2 combos × 3 uds = 6 uds | ✅ |
| 8 | Conserva display_name y display_price del combo para el recibo | ✅ |

**Búsqueda barcode (4)**
| # | Caso | Estado |
|---|---|---|
| 9 | Retorna producto correcto | ✅ |
| 10 | Retorna null si no existe | ✅ |
| 11 | Previene duplicados antes del INSERT | ✅ |
| 12 | Permite buscar con trim() | ✅ |

---

## `b0d5e06` + `633b07b` + `a288102` — feat(task-5c): Importación Masiva Excel + Catálogo Web

### Objetivo
Importar productos masivamente desde Excel/CSV y desde la API de Open Food Facts.

### Archivos
- `src/renderer/src/utils/excelImport.js`
- `tests/renderer/utils/excelImport.test.js`
- `src/renderer/src/components/inventory/ImportPreviewModal.jsx`
- `src/renderer/src/components/inventory/WebCatalogModal.jsx`
- `src/renderer/src/components/inventory/ProductManager.jsx` (botones importación)
- `src/main/ipc/productHandlers.js` (handler `inventory:import-excel`)
- `src/main/ipc/settingsHandlers.js` (handler `catalog:search-open-food-facts`)
- `src/preload/index.js` (`importExcel`, `searchOpenFoodFacts`)
- `src/renderer/index.html` (CSP actualizado)

### Cambios
**excelImport.js**
- `parseExcelFile()`: lee `File` con `FileReader` + XLSX, normaliza headers a minúsculas
- `validateRow()`: valida `name` y `price_usd`, marca `_valid`/`_errors` por fila
- `downloadTemplate()`: genera y descarga CSV plantilla con columnas correctas
- `TEMPLATE_COLUMNS` y `REQUIRED_COLUMNS` exportadas

**inventory:import-excel (Main Process)**
- Crea categorías faltantes automáticamente (caché por nombre en la transacción)
- Omite barcodes duplicados (`skipped++`)
- Transacción atómica con contadores `inserted/skipped/errors`

**ImportPreviewModal.jsx**
- Tabla paginada (`PAGE_SIZE=20`) con checkboxes por fila
- Checkbox maestro por página (selecciona/deselecciona válidas)
- Filas inválidas en rojo con mensajes de error
- Pre-selecciona todas las filas válidas al abrir
- Botón "Importar X productos seleccionados"

**WebCatalogModal.jsx**
- Búsqueda en Open Food Facts via IPC (Main Process, no `fetch` directo)
- Lista paginada (`PAGE_SIZE=10`) con foto, nombre, marca y checkbox
- Sub-modal para asignar precio USD y categoría local antes de importar
- Retry automático con espera 1s si Open Food Facts responde 503

**ProductManager.jsx**
- Botones "📥 Importar Excel", "🌐 Catálogo Web", "�� Descargar Plantilla"
- Input file oculto para selección de Excel
- Banner verde de resultado tras importación exitosa

**Fix arquitectónico**
- El renderer no puede hacer `fetch()` a dominios externos en Electron por el CSP
- Solución: delegar la petición al Main Process via IPC usando `axios`
- CSP actualizado: `img-src` agrega `https://images.openfoodfacts.org`

### Tests (18 nuevos)
**validateRow (12)**
| # | Caso | Estado |
|---|---|---|
| 1 | Fila completa y correcta → _valid: true | ✅ |
| 2 | Sin nombre → _valid: false, error incluye 'nombre' | ✅ |
| 3 | Sin nombre (undefined) → _valid: false | ✅ |
| 4 | Precio negativo → _valid: false | ✅ |
| 5 | Precio no numérico → _valid: false | ✅ |
| 6 | Precio = 0 → _valid: true | ✅ |
| 7 | Sin barcode → _valid: true, barcode: null | ✅ |
| 8 | Barcode con espacios → trim() aplicado | ✅ |
| 9 | Sin categoría → usa 'Importados' por defecto | ✅ |
| 10 | unit_type inválido → usa 'unit' por defecto | ✅ |
| 11 | _index = fila + 2 (header ocupa fila 1 en Excel) | ✅ |
| 12 | Múltiples errores acumulados en una sola fila | ✅ |

**Paginación 500 filas (4)**
| # | Caso | Estado |
|---|---|---|
| 13 | 500 items / PAGE_SIZE 20 = 25 páginas | ✅ |
| 14 | Última página con items restantes correctos (503 → 3) | ✅ |
| 15 | 500 filas válidas generadas sin errores de rendimiento | ✅ |
| 16 | Filtro: cada 10 filas inválida → 50 inválidas de 500 | ✅ |

**TEMPLATE_COLUMNS (2)**
| # | Caso | Estado |
|---|---|---|
| 17 | Incluye name, price_usd, barcode, category, stock, min_stock | ✅ |
| 18 | Columnas requeridas presentes | ✅ |

---

---

## Problemas Encontrados y Soluciones

### 1. NODE_MODULE_VERSION mismatch (better-sqlite3)
- **Causa:** `better-sqlite3` es un módulo nativo que necesita binarios distintos para Node.js estándar (Vitest) y Electron.
- **Para tests:** `npm rebuild better-sqlite3`
- **Para la app:** `npx electron-rebuild -f -w better-sqlite3`

### 2. Archivo bloqueado por Electron al escribir
- **Causa:** Electron tiene el archivo `.node` en uso en memoria.
- **Solución:** `Get-Process | Where-Object {$_.Name -match "electron"} | Stop-Process -Force`

### 3. ProductManager.jsx con bytes nulos (0x00)
- **Causa:** Múltiples `fsAppend` sobre archivo recién creado generaron bytes nulos intercalados.
- **Síntoma:** esbuild no detecta `export default` → pantalla en blanco al arrancar.
- **Solución:** Reescribir con PowerShell `[System.IO.File]::WriteAllText()` UTF-8 sin BOM.

### 4. productHandlers.js con handlers duplicados y sintaxis rota
- **Causa:** `strReplace` insertó código fuera de la función `registerProductHandlers`.
- **Solución:** Reescribir el archivo completo con PowerShell.

### 5. fetch() bloqueado en renderer (Open Food Facts)
- **Causa:** CSP de Electron bloquea peticiones a dominios externos desde el renderer.
- **Solución:** Delegar la petición al Main Process via IPC usando `axios`.

### 6. Open Food Facts responde 503 ocasionalmente
- **Causa:** Servidor inestable bajo carga alta.
- **Solución:** Retry automático con espera de 1 segundo antes del segundo intento.

---

## Resumen de Tests por Archivo

| Archivo | Tests | Estado |
|---|---|---|
| `tests/main/ipc/productHandlers.test.js` | 40 | ✅ |
| `tests/main/ipc/categoryHandlers.test.js` | 28 | ✅ |
| `tests/renderer/utils/validators.test.js` | 25 | ✅ |
| `tests/main/ipc/shiftHandlers.test.js` | 19 | ✅ |
| `tests/renderer/utils/excelImport.test.js` | 18 | ✅ |
| `tests/main/ipc/settingsHandlers.test.js` | 16 | ✅ |
| `tests/main/ipc/authHandlers.test.js` | 13 | ✅ |
| `tests/main/db/databaseManager.test.js` | 12 | ✅ |
| `tests/renderer/utils/currency.test.js` | 20 | ✅ |
| `tests/main/utils/hardware.test.js` | 7 | ✅ |
| **TOTAL** | **185** | **✅** |

---

## Tablas SQLite Activas (12)

| Tabla | Descripción |
|---|---|
| `business_settings` | Config del negocio, licencia, `last_rate` (caché BCV) |
| `users` | Credenciales y roles |
| `cash_shifts` | Turnos de caja con montos USD/Bs |
| `categories` | Inventario jerárquico (`parent_id`, `color`, `icon`) |
| `products` | Productos con `is_combo`, `min_stock`, `status` |
| `product_bundles` | Componentes de combos (`ON DELETE CASCADE`) |
| `customers` | Clientes UUIDv5 |
| `sales` | Cabecera de ventas |
| `sale_items` | Líneas de venta |
| `sale_payments` | Pagos mixtos (USD/Bs/Zelle/etc.) |
| `customer_ledger` | Libro mayor de fiados |
| `exchange_rates_history` | Histórico BCV con auditoría |

---

## Arquitectura de Archivos

```
nexa-pos/
├── docs/
│   ├── ARCHITECTURE.md
│   ├── ROADMAP.md
│   └── CHANGELOG.md          ← este archivo
├── src/
│   ├── main/
│   │   ├── index.js           ← Entry point Main Process
│   │   ├── db/
│   │   │   ├── schema.js      ← 12 tablas SQL
│   │   │   └── databaseManager.js
│   │   ├── ipc/
│   │   │   ├── setupHandlers.js
│   │   │   ├── authHandlers.js
│   │   │   ├── settingsHandlers.js  ← BCV + scraper + Open Food Facts
│   │   │   ├── categoryHandlers.js
│   │   │   ├── productHandlers.js   ← combos + barcode + import-excel
│   │   │   └── shiftHandlers.js
│   │   └── utils/
│   │       └── hardware.js
│   ├── preload/
│   │   └── index.js           ← contextBridge window.api
│   └── renderer/
│       ├── index.html         ← CSP configurado
│       └── src/
│           ├── App.jsx
│           ├── store/
│           │   └── appStore.js  ← view, currentUser, currentRate, activeShift
│           ├── components/
│           │   ├── SetupWizard.jsx
│           │   ├── LoginScreen.jsx
│           │   ├── Layout.jsx
│           │   ├── Dashboard.jsx
│           │   ├── CurrencySettings.jsx
│           │   ├── inventory/
│           │   │   ├── CategoryManager.jsx
│           │   │   ├── ProductManager.jsx
│           │   │   ├── ImportPreviewModal.jsx
│           │   │   └── WebCatalogModal.jsx
│           │   └── shifts/
│           │       ├── OpenShiftScreen.jsx
│           │       └── CloseShiftView.jsx
│           └── utils/
│               ├── validators.js    ← RIF, password
│               ├── currency.js      ← formatUSD, formatVES, toVES, toUSD
│               └── excelImport.js   ← parseExcelFile, validateRow, downloadTemplate
tests/
├── main/
│   ├── db/databaseManager.test.js
│   ├── ipc/
│   │   ├── authHandlers.test.js
│   │   ├── settingsHandlers.test.js
│   │   ├── categoryHandlers.test.js
│   │   ├── productHandlers.test.js
│   │   └── shiftHandlers.test.js
│   └── utils/hardware.test.js
└── renderer/
    └── utils/
        ├── validators.test.js
        ├── currency.test.js
        └── excelImport.test.js
```

---

## Historial de Commits

| Hash | Tipo | Descripción |
|---|---|---|
| `33a12c6` | feat | Hardware fingerprint (Tarea 0) |
| `b613eb2` | feat | Motor SQLite + WAL + schema (Tarea 2A) |
| `ec15635` | feat | First-Run Wizard (Tarea 2B) |
| `010a891` | feat | Autenticación segura (Tarea 3) |
| `9926925` | feat | Módulo tasa BCV (Tarea 4) |
| `8596ef9` | feat | Scraper BCV (Tarea 4 Add-on) |
| `6c4631f` | refactor | Tests a directorio tests/ |
| `d2a926c` | feat | CRUD categorías (Tarea 5A) |
| `77f0bc9` | refactor | Jerarquía + límite profundidad (Tarea 5A) |
| `6e2a791` | feat | CRUD productos + alertas stock (Tarea 5B) |
| `d11b259` | feat | Escáner barras + validación duplicados |
| `8c9106d` | feat | Turnos de caja (Tarea 7) |
| `c182d56` | feat | Sistema de combos (Tarea 5E) |
| `3176831` | fix | ProductManager.jsx archivo corrupto |
| `b0d5e06` | feat | Importación Excel + catálogo web (Tarea 5C) |
| `633b07b` | fix | Búsqueda Open Food Facts via IPC |
| `a288102` | fix | Retry automático en Open Food Facts 503 |

**Último commit:** `a288102` — pusheado a `origin/main`
