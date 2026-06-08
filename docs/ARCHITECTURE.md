# NEXA POS — SYSTEM ARCHITECTURE

## 1. TECH STACK & CORE RULES

- **Runtime:** Electron.js (Desktop)
- **Frontend:** React 19 + Vite + Tailwind CSS v4
- **State:** Zustand
- **Database:** SQLite (better-sqlite3, WAL mode) en cada máquina
- **Bridge:** IPC (`ipcRenderer.invoke`). React NO accede a SQLite directamente.
- **Offline-First:** 100% funcional sin internet
- **Sync:** Cliente-Servidor LAN (sin P2P). Cloud es destino futuro.
- **Localization:** Venezuela (doble moneda USD/VES, tasa BCV)

---

## 2. ARQUITECTURA DE RED

### Filosofía

- **Cero punto único de fallo**: cada máquina es autónoma, vende aunque el servidor o internet estén caídos
- **Offline-first**: SQLite local + cola persistente con retry
- **Cloud como source of truth (futuro)**: stock, catálogo y ventas consolidadas vivirán en la nube
- **Admin es un cliente más**: no es intermediario, lee del cloud cuando exista

### Topología

```
HOY (sin cloud):
┌──────────────────┐       LAN HTTP       ┌──────────────────┐
│  Caja Cajero     │ ───POST /api/sale──▶ │  Admin PC         │
│  (SQLite local)  │ ◀─── resp OK ──────  │  (Express + SQL)  │
│  syncClient.js   │                      │  syncServer.js    │
│  Cola persistente│                      │  Stock authority   │
│  si admin caído  │                      │  temporal          │
└──────────────────┘                      └──────────────────┘
┌──────────────────┐
│  Caja Cajero 2   │ ─── (mismo flujo)
└──────────────────┘

FUTURO (con cloud):
┌──────────────────┐  HTTPS /w JWT   ┌──────────────────────┐
│  Caja Cajero     │ ──────────────▶ │  CLOUD (Laravel/VPS) │
│  syncClient.js   │                 │  PostgreSQL           │
│  Cola persistente│                 │  Stock = verdad       │
└──────────────────┘                 │  Catálogo central     │
                                     │  Reportes             │
┌──────────────────┐                 └───────────┬──────────┘
│  Admin PC        │  HTTPS /w JWT               │
│  (consulta stock,│ ────────────────────────────┘
│   reportes)      │  (ya NO tiene Express ni SQL central)
└──────────────────┘
```

### Roles de instalación (2 únicos)

| Rol | Qué ve | Qué hace |
|-----|--------|----------|
| **Admin** | Dashboard completo | Productos, usuarios, reportes. Corre Express server local (solo HOY, transición). También puede cobrar en la misma máquina (login como cajero). |
| **Cajero** | Solo POS | Vender y cobrar. Sin acceso a admin. Login con usuario cajero sync desde admin o cloud. |

### Setup (primera instalación)

```
1. Admin:
   - SetupWizard: selecciona "Admin"
   - Crea usuario admin + contraseña
   - Genera código de pairing (6 dígitos, expira 5 min)
   - Muestra su IP local
   - Abre Dashboard completo

2. Cajero:
   - SetupWizard: selecciona "Cajero"
   - Ingresa IP del admin + código pairing
   - Descarga catálogo + usuarios cajero (solo rol cashier)
   - Redirige a login POS
```

---

## 3. FLUJO DE VENTAS

### HOY (sin cloud)

```
Caja vende → SQLite local (siempre, garantizado)
          → syncClient.pushSale()
          → si admin responde OK: sale marcada synced
          → si admin caído: queda en cola (retry cada 30s)
          → cuando admin vuelve: FIFO automático

Admin recibe POST /api/sale:
  → guarda en BD local (volcado temporal)
  → actualiza stock en pantalla
  → encola en cloud_sync_queue (para futuro cloud)

Stock: vive en admin local — authority temporal hasta que exista cloud
```

### FUTURO (con cloud)

```
Caja vende → SQLite local (siempre)
          → syncClient.pushSale() vía HTTPS
          → si internet: cloud responde OK, sale synced
          → si no hay internet: cola local (retry 30s)
          → cuando internet vuelve: FIFO automático

Admin lee stock y reportes del cloud vía API REST.
Admin ya NO tiene Express ni SQLite central (opcional como cache).
```

---

## 4. STOCK CON EARMARK (Opción B)

El servidor admin mantiene:

```
products.stock              → stock físico REAL
terminal_earmarks           → { terminal_id, product_id, qty_earmarked }
```

Flujo:

1. Caja solicita earmark: `POST /api/stock/earmark { items: [{product_id, qty}] }`
2. Admin verifica: `stock_disponible - SUM(earmarks_activos) >= qty`
3. Si hay suficiente: registra earmark, responde `{ success: true, qty_approved }`
4. Si no: responde `{ success: true, qty_approved: max_disponible }`
5. Caja vende → `POST /api/sale` → admin descuenta stock real + libera earmark
6. Caja cierra turno → `POST /api/stock/release` → libera earmarks no vendidos

---

## 5. COLA PERSISTENTE (sync_queue)

Cada máquina (incluyendo admin) tiene una tabla SQLite local:

```sql
CREATE TABLE sync_queue (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  data_type TEXT NOT NULL,          -- 'sale', 'inventory_movement', 'product'
  payload TEXT NOT NULL,            -- JSON
  target TEXT DEFAULT 'server',     -- 'server' (LAN) | 'cloud' (internet)
  status TEXT DEFAULT 'pending',    -- pending | synced | failed
  attempts INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now')),
  last_attempt_at TEXT
);
```

- Máximo **5 intentos**, después marca `failed`
- Retry cada **30 segundos**
- FIFO estricto
- Las ventas se guardan en SQLite local ANTES de intentar envío (garantía de persistencia)

---

## 6. SEGURIDAD

| Capa | Método | Llave |
|------|--------|-------|
| **POS↔Admin (LAN)** | HMAC-SHA256 | Clave compartida generada durante pairing |
| **POS↔Cloud (internet)** | JWT RS256 + API Key | `public.key` para registro inicial, luego API Key de sesión |
| **Admin↔Cloud** | JWT RS256 | Mismo mecanismo |
| **App Móvil→Cloud** | JWT (email+password) | bcrypt + refresh tokens |

### Flujo de auth cloud (futuro)

```
1. POS enciende por primera vez → envía license JWT al cloud
2. Cloud verifica firma RSA con public.key → reconoce negocio legítimo
3. Cloud emite API Key de sesión (revocable)
4. Todas las peticiones posteriores usan HMAC con esa API Key
   Header: Authorization: Bearer <api_key>
   Header: X-Business-ID: J-12345678-0
5. Solo 1 operación RSA por sesión. El resto HMAC.
```

---

## 7. MULTI-TENANCY (formato cloud listo desde hoy)

Cada registro que se envía al destino (admin hoy, cloud mañana) incluye:

```json
{
  "business_id": "J-12345678-0",
  "terminal_id": "Caja-01",
  "sale_id": "uuid-de-la-venta",
  "timestamp": "2026-06-08T12:00:00.000Z",
  "data_type": "sale",
  "payload": { ... }
}
```

El `business_id` es el RIF del negocio (provisto por la licencia JWT). Ya existe en el sistema y es único por ley.

---

## 8. QUÉ SE SINCRONIZA vs QUÉ NO

| ✅ Subir al destino | ❌ Solo local |
|---------------------|---------------|
| `products` | `users` (empleados + passwords) |
| `sales` + `sale_items` + `sale_payments` | `business_settings` (impresora, red) |
| `customers` | `held_sales` (carritos pausados) |
| `cash_shifts` | `exchange_rates_history` |
| `inventory_movements` | `sync_queue` |
| `product_offers` | `customer_ledger` (abonos — local por privacidad) |
| `categories` | |

---

## 9. EVOLUCIÓN FUTURA (CLOUD)

### Repositorio separado: `nexa-cloud-api` (Laravel / Node.js — por definir)

### Endpoints cloud (contrato futuro)

```
POST /api/v1/auth/register     ← POS se registra con license JWT
POST /api/v1/auth/refresh      ← renueva API Key
POST /api/v1/sync/push         ← POS envía ventas/batch
GET  /api/v1/sync/pull         ← POS recibe catálogo actualizado
GET  /api/v1/reports/sales     ← Admin/app móvil consultan reportes
GET  /api/v1/reports/inventory ← Admin/app móvil consultan stock
```

### Tablas cloud (PostgreSQL)

Todas con `business_id` como partition key:

```sql
cloud_sales (business_id, sale_id, terminal_id, ...)
cloud_sale_items (business_id, sale_id, product_id, ...)
cloud_sale_payments (business_id, sale_id, method, ...)
cloud_products (business_id, product_id, name, price, stock, ...)
cloud_customers (business_id, customer_id, name, ...)
cloud_cash_shifts (business_id, shift_id, terminal_id, ...)
```

### App móvil (React Native / Flutter — por definir)

- Login del dueño con email + password
- Solo lectura: reportes de ventas, stock, estado de terminales
- Sin capacidad de crear usuarios ni modificar precios
- Escope limitado por JWT (read-only + config)

---

## 10. COMPONENTES A DESARROLLAR

| Archivo | Descripción |
|---------|-------------|
| `src/main/network/syncClient.js` | **Nuevo**. Cliente HTTP con cola persistente, retry 30s, FIFO. Target configurable (admin hoy / cloud mañana). |
| `src/main/network/syncServer.js` | **Expandir**. Express server del admin. Endpoints: pairing, catálogo, ventas, earmark, terminales. |
| `src/main/network/discoveryService.js` | **Eliminar**. Reemplazado por pairing manual + IP fija. |
| `src/main/network/syncWorker.js` | **Eliminar**. Reemplazado por syncClient.js. |
| `src/main/network/syncLogic.js` | **Simplificar**. Mantener `getRecordsSince()`. Eliminar `applyLWW()`. |
| `src/main/ipc/networkHandlers.js` | **Reescribir**. Roles server/client. Ya no main/node. |
| `src/main/ipc/serverHandlers.js` | **Nuevo**. IPC para UI de configuración de red. |
| `src/renderer/src/components/admin/ServerConfig.jsx` | **Nuevo**. UI: rol, IP, código pairing, terminales conectadas, cola sync. |
| `src/renderer/src/components/admin/ServerTerminalMonitor.jsx` | **Nuevo**. Dashboard de terminales conectadas (admin). |
| `src/renderer/src/components/auth/SetupWizard.jsx` | **Modificar**. Paso de selección Admin/Cajero + pairing de 6 dígitos. |
| `docs/CLOUD_CONTRACT.md` | **Nuevo**. Contrato completo de API cloud (endpoints, payloads, auth, multi-tenant). |

---

## 11. ORDEN DE IMPLEMENTACIÓN

| # | Fase | Depende de |
|---|------|------------|
| 1 | Refactor red: eliminar P2P, reescribir networkHandlers | Nada |
| 2 | syncServer.js: endpoints de pairing, catálogo, ventas, terminales | 1 |
| 3 | syncClient.js: cola persistente, envío HTTP, retry 30s | 2 |
| 4 | ServerConfig UI: pestaña Red en Settings | 3 |
| 5 | SetupWizard: paso Admin/Cajero + pairing | 4 |
| 6 | Stock earmark: endpoints + lógica | 3 |
| 7 | ServerTerminalMonitor: dashboard de terminales | 4 |
| 8 | `docs/CLOUD_CONTRACT.md` | Puede empezar en paralelo |
