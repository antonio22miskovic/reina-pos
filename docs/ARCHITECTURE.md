# Reina POS â€” SYSTEM ARCHITECTURE

## 1. TECH STACK & CORE RULES

- **Runtime:** Electron.js (Desktop)
- **Frontend:** React 19 + Vite + Tailwind CSS v4
- **State:** Zustand
- **Database:** SQLite (better-sqlite3, WAL mode) en cada mÃ¡quina
- **Bridge:** IPC (`ipcRenderer.invoke`). React NO accede a SQLite directamente.
- **Offline-First:** 100% funcional sin internet
- **Sync:** Cliente-Servidor LAN (sin P2P). Cloud es destino futuro.
- **Localization:** Venezuela (doble moneda USD/VES, tasa BCV)

---

## 2. ARQUITECTURA DE RED

### FilosofÃ­a

- **Cero punto Ãºnico de fallo**: cada mÃ¡quina es autÃ³noma, vende aunque el servidor o internet estÃ©n caÃ­dos
- **Offline-first**: SQLite local + cola persistente con retry
- **Cloud como source of truth (futuro)**: stock, catÃ¡logo y ventas consolidadas vivirÃ¡n en la nube
- **Admin es un cliente mÃ¡s**: no es intermediario, lee del cloud cuando exista

### TopologÃ­a

```
HOY (sin cloud):
â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”       LAN HTTP       â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
â”‚  Caja Cajero     â”‚ â”€â”€â”€POST /api/saleâ”€â”€â–¶ â”‚  Admin PC         â”‚
â”‚  (SQLite local)  â”‚ â—€â”€â”€â”€ resp OK â”€â”€â”€â”€â”€â”€  â”‚  (Express + SQL)  â”‚
â”‚  syncClient.js   â”‚                      â”‚  syncServer.js    â”‚
â”‚  Cola persistenteâ”‚                      â”‚  Stock authority   â”‚
â”‚  si admin caÃ­do  â”‚                      â”‚  temporal          â”‚
â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜                      â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
â”‚  Caja Cajero 2   â”‚ â”€â”€â”€ (mismo flujo)
â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜

FUTURO (con cloud):
â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”  HTTPS /w JWT   â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
â”‚  Caja Cajero     â”‚ â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â–¶ â”‚  CLOUD (Laravel/VPS) â”‚
â”‚  syncClient.js   â”‚                 â”‚  PostgreSQL           â”‚
â”‚  Cola persistenteâ”‚                 â”‚  Stock = verdad       â”‚
â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜                 â”‚  CatÃ¡logo central     â”‚
                                     â”‚  Reportes             â”‚
â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”                 â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”¬â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
â”‚  Admin PC        â”‚  HTTPS /w JWT               â”‚
â”‚  (consulta stock,â”‚ â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
â”‚   reportes)      â”‚  (ya NO tiene Express ni SQL central)
â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
```

### Roles de instalaciÃ³n (2 Ãºnicos)

| Rol | QuÃ© ve | QuÃ© hace |
|-----|--------|----------|
| **Admin** | Dashboard completo | Productos, usuarios, reportes. Corre Express server local (solo HOY, transiciÃ³n). TambiÃ©n puede cobrar en la misma mÃ¡quina (login como cajero). |
| **Cajero** | Solo POS | Vender y cobrar. Sin acceso a admin. Login con usuario cajero sync desde admin o cloud. |

### Setup (primera instalaciÃ³n)

```
1. Admin:
   - SetupWizard: selecciona "Admin"
   - Crea usuario admin + contraseÃ±a
   - Genera cÃ³digo de pairing (6 dÃ­gitos, expira 5 min)
   - Muestra su IP local
   - Abre Dashboard completo

2. Cajero:
   - SetupWizard: selecciona "Cajero"
   - Ingresa IP del admin + cÃ³digo pairing
   - Descarga catÃ¡logo + usuarios cajero (solo rol cashier)
   - Redirige a login POS
```

---

## 3. FLUJO DE VENTAS

### HOY (sin cloud)

```
Caja vende â†’ SQLite local (siempre, garantizado)
          â†’ syncClient.pushSale()
          â†’ si admin responde OK: sale marcada synced
          â†’ si admin caÃ­do: queda en cola (retry cada 30s)
          â†’ cuando admin vuelve: FIFO automÃ¡tico

Admin recibe POST /api/sale:
  â†’ guarda en BD local (volcado temporal)
  â†’ actualiza stock en pantalla
  â†’ encola en cloud_sync_queue (para futuro cloud)

Stock: vive en admin local â€” authority temporal hasta que exista cloud
```

### FUTURO (con cloud)

```
Caja vende â†’ SQLite local (siempre)
          â†’ syncClient.pushSale() vÃ­a HTTPS
          â†’ si internet: cloud responde OK, sale synced
          â†’ si no hay internet: cola local (retry 30s)
          â†’ cuando internet vuelve: FIFO automÃ¡tico

Admin lee stock y reportes del cloud vÃ­a API REST.
Admin ya NO tiene Express ni SQLite central (opcional como cache).
```

---

## 4. STOCK CON EARMARK (OpciÃ³n B)

El servidor admin mantiene:

```
products.stock              â†’ stock fÃ­sico REAL
terminal_earmarks           â†’ { terminal_id, product_id, qty_earmarked }
```

Flujo:

1. Caja solicita earmark: `POST /api/stock/earmark { items: [{product_id, qty}] }`
2. Admin verifica: `stock_disponible - SUM(earmarks_activos) >= qty`
3. Si hay suficiente: registra earmark, responde `{ success: true, qty_approved }`
4. Si no: responde `{ success: true, qty_approved: max_disponible }`
5. Caja vende â†’ `POST /api/sale` â†’ admin descuenta stock real + libera earmark
6. Caja cierra turno â†’ `POST /api/stock/release` â†’ libera earmarks no vendidos

---

## 5. COLA PERSISTENTE (sync_queue)

Cada mÃ¡quina (incluyendo admin) tiene una tabla SQLite local:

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

- MÃ¡ximo **5 intentos**, despuÃ©s marca `failed`
- Retry cada **30 segundos**
- FIFO estricto
- Las ventas se guardan en SQLite local ANTES de intentar envÃ­o (garantÃ­a de persistencia)

---

## 6. SEGURIDAD

| Capa | MÃ©todo | Llave |
|------|--------|-------|
| **POSâ†”Admin (LAN)** | HMAC-SHA256 | Clave compartida generada durante pairing |
| **POSâ†”Cloud (internet)** | JWT RS256 + API Key | `public.key` para registro inicial, luego API Key de sesiÃ³n |
| **Adminâ†”Cloud** | JWT RS256 | Mismo mecanismo |
| **App MÃ³vilâ†’Cloud** | JWT (email+password) | bcrypt + refresh tokens |

### Flujo de auth cloud (futuro)

```
1. POS enciende por primera vez â†’ envÃ­a license JWT al cloud
2. Cloud verifica firma RSA con public.key â†’ reconoce negocio legÃ­timo
3. Cloud emite API Key de sesiÃ³n (revocable)
4. Todas las peticiones posteriores usan HMAC con esa API Key
   Header: Authorization: Bearer <api_key>
   Header: X-Business-ID: J-12345678-0
5. Solo 1 operaciÃ³n RSA por sesiÃ³n. El resto HMAC.
```

---

## 7. MULTI-TENANCY (formato cloud listo desde hoy)

Cada registro que se envÃ­a al destino (admin hoy, cloud maÃ±ana) incluye:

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

El `business_id` es el RIF del negocio (provisto por la licencia JWT). Ya existe en el sistema y es Ãºnico por ley.

---

## 8. QUÃ‰ SE SINCRONIZA vs QUÃ‰ NO

| âœ… Subir al destino | âŒ Solo local |
|---------------------|---------------|
| `products` | `users` (empleados + passwords) |
| `sales` + `sale_items` + `sale_payments` | `business_settings` (impresora, red) |
| `customers` | `held_sales` (carritos pausados) |
| `cash_shifts` | `exchange_rates_history` |
| `inventory_movements` | `sync_queue` |
| `product_offers` | `customer_ledger` (abonos â€” local por privacidad) |
| `categories` | |

---

## 9. EVOLUCIÃ“N FUTURA (CLOUD)

### Repositorio separado: `reina-cloud-api` (Laravel / Node.js â€” por definir)

### Endpoints cloud (contrato futuro)

```
POST /api/v1/auth/register     â† POS se registra con license JWT
POST /api/v1/auth/refresh      â† renueva API Key
POST /api/v1/sync/push         â† POS envÃ­a ventas/batch
GET  /api/v1/sync/pull         â† POS recibe catÃ¡logo actualizado
GET  /api/v1/reports/sales     â† Admin/app mÃ³vil consultan reportes
GET  /api/v1/reports/inventory â† Admin/app mÃ³vil consultan stock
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

### App mÃ³vil (React Native / Flutter â€” por definir)

- Login del dueÃ±o con email + password
- Solo lectura: reportes de ventas, stock, estado de terminales
- Sin capacidad de crear usuarios ni modificar precios
- Escope limitado por JWT (read-only + config)

---

## 10. COMPONENTES A DESARROLLAR

| Archivo | DescripciÃ³n |
|---------|-------------|
| `src/main/network/syncClient.js` | **Nuevo**. Cliente HTTP con cola persistente, retry 30s, FIFO. Target configurable (admin hoy / cloud maÃ±ana). |
| `src/main/network/syncServer.js` | **Expandir**. Express server del admin. Endpoints: pairing, catÃ¡logo, ventas, earmark, terminales. |
| `src/main/network/discoveryService.js` | **Eliminar**. Reemplazado por pairing manual + IP fija. |
| `src/main/network/syncWorker.js` | **Eliminar**. Reemplazado por syncClient.js. |
| `src/main/network/syncLogic.js` | **Simplificar**. Mantener `getRecordsSince()`. Eliminar `applyLWW()`. |
| `src/main/ipc/networkHandlers.js` | **Reescribir**. Roles server/client. Ya no main/node. |
| `src/main/ipc/serverHandlers.js` | **Nuevo**. IPC para UI de configuraciÃ³n de red. |
| `src/renderer/src/components/admin/ServerConfig.jsx` | **Nuevo**. UI: rol, IP, cÃ³digo pairing, terminales conectadas, cola sync. |
| `src/renderer/src/components/admin/ServerTerminalMonitor.jsx` | **Nuevo**. Dashboard de terminales conectadas (admin). |
| `src/renderer/src/components/auth/SetupWizard.jsx` | **Modificar**. Paso de selecciÃ³n Admin/Cajero + pairing de 6 dÃ­gitos. |
| `docs/CLOUD_CONTRACT.md` | **Nuevo**. Contrato completo de API cloud (endpoints, payloads, auth, multi-tenant). |

---

## 11. ORDEN DE IMPLEMENTACIÃ“N

| # | Fase | Depende de |
|---|------|------------|
| 1 | Refactor red: eliminar P2P, reescribir networkHandlers | Nada |
| 2 | syncServer.js: endpoints de pairing, catÃ¡logo, ventas, terminales | 1 |
| 3 | syncClient.js: cola persistente, envÃ­o HTTP, retry 30s | 2 |
| 4 | ServerConfig UI: pestaÃ±a Red en Settings | 3 |
| 5 | SetupWizard: paso Admin/Cajero + pairing | 4 |
| 6 | Stock earmark: endpoints + lÃ³gica | 3 |
| 7 | ServerTerminalMonitor: dashboard de terminales | 4 |
| 8 | `docs/CLOUD_CONTRACT.md` | Puede empezar en paralelo |
