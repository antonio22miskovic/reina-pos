# NEXA POS - SYSTEM ARCHITECTURE & MASTER SPEC

## 1. TECH STACK & CORE RULES
- **Environment:** Electron.js (Desktop).
- **Frontend Framework:** React 18 + Vite.
- **Styling:** Tailwind CSS.
- **State Management:** Zustand (DO NOT use Redux).
- **Database:** SQLite running in the Main Process (Node.js). Must use WAL (Write-Ahead Logging) mode for concurrency.
- **Communication Bridge:** Strict IPC (Inter-Process Communication). The React frontend CANNOT access SQLite directly. All queries must go through `ipcRenderer.invoke`.
- **Offline-First:** The system must function 100% without internet.
- **Sync:** P2P Local Mesh (UDP Broadcast discovery) + future Cloud Worker.
- **Localization:** Venezuela (Requires dual currency USD/VES calculation based on BCV exchange rate).

## 2. DATABASE SCHEMA (SQLite)
Use `UUIDv4` for all IDs, except for `customers` which MUST use `UUIDv5` (based on their identification number) to prevent split-brain duplicates offline.

### Business & Settings
* `business_settings`: id (PK), business_name, rif, tenant_id, license_key, license_mode ('FLAT' | 'PER_NODE'), max_nodes, enable_credit_system (Boolean), enable_cloud_sync (Boolean).

### Users & Shifts
* `users`: id (PK), username, password_hash, role ('admin' | 'cashier'), p2p_token.
* `cash_shifts`: id (PK), user_id (FK), opening_time, closing_time, opening_balance, expected_balance, actual_balance, status ('open' | 'closed').

### Inventory
* `categories`: id (PK), name, description, parent_id (FK to categories.id for hierarchy), updated_at.
* `products`: id (PK), category_id (FK to specific subcategory), barcode, name, unit_type ('unit' | 'kg'), price_usd, stock.

### Sales & Payments
* `sales`: id (PK), user_id (FK), shift_id (FK), customer_id (FK), total_usd, exchange_rate, total_bs, created_at.
* `sale_items`: id (PK), sale_id (FK), product_id (FK), quantity, price_usd, total_usd.
* `sale_payments`: id (PK), sale_id (FK), method ('CASH_USD' | 'CASH_BS' | 'PAGO_MOVIL' | 'ZELLE' | 'CARD' | 'CASHEA'), amount_usd, amount_bs, exchange_rate, reference_code, created_at.

### Credit System (Fiados)
* `customers`: id (PK, UUIDv5), identification_number, full_name.
* `customer_ledger`: id (PK), customer_id (FK), sale_id (FK, nullable), user_id (FK), type ('CHARGE' | 'PAYMENT'), amount_usd, exchange_rate.

## 3. FEATURE FLAGS
- If `enable_credit_system` is FALSE, hide all UI related to "Fiados", "Deudores", and the "Customer Ledger".
- "Cashea" is treated purely as a payment method in `sale_payments` requiring a `reference_code`, NOT as an internal credit.

## 4. CODING STANDARDS & RULES (STRICT)
- **Language Policy:** All code (variables, functions, files) MUST be written in English. All comments, docstrings, and explanations MUST be written in Spanish.
- **Validation-First:** Never trust inputs. All function parameters, IPC payloads, and database inputs MUST be strictly validated before processing. Return clear error messages on failure.
- **Test-Driven:** Every new utility, module, or core function must be accompanied by its respective unit test file (using Vitest).
- **Error Handling:** Use `try/catch` blocks for all async operations. The Main process must never crash silently; errors must be logged and sent back to the Renderer via IPC gracefully.