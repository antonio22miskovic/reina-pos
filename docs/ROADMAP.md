# Reina POS - DEVELOPMENT ROADMAP

## PHASE 1: SECURITY & CORE FOUNDATION
- [x] **Task 0:** Hardware Fingerprint Licensing & Anti-Piracy Module. (Generate unique machine ID based on Motherboard/CPU).
- [x] **Task 1:** Project Setup (Electron + Vite + React + Tailwind + Zustand).
- [ ] **Task 2:** SQLite Connection, WAL Config, Schema Migration (Tables creation), and First-Run Wizard.
- [ ] **Task 3:** IPC Bridge Security & Local Authentication (Login screen).

## PHASE 2: DAILY OPERATIONS
- [ ] **Task 4:** BCV Exchange Rate Module (Manual input + auto-scraping fallback).
- [ ] **Task 5:** User Management & Hierarchical Inventory CRUD (Categories with `parent_id` and Products).
- [ ] **Task 6:** POS Terminal UI (Cart logic, scanner support, category breadcrumbs).
- [ ] **Task 7:** Shift Management (Opening/Closing cash registers).

## PHASE 3: ADVANCED MODULES & PAYMENTS
- [ ] **Task 8:** Mixed Payments Logic & Cashea Integration (Handle partial payments in USD/BS and record in `sale_payments`).
- [ ] **Task 9:** Debtors UI & Customer Ledger Integration (Only active if `enable_credit_system` is true).
- [ ] **Task 10:** P2P Discovery (UDP Broadcast) & Data Sync API (Express local server).
- [ ] **Task 11:** Split-Brain Conflict Resolution Logic (Last-Write-Wins and UUIDv5 safety).

## PHASE 4: ANALYTICS & HARDWARE INTEGRATION
- [ ] **Task 12:** Admin Dashboards & Analytics (Sales by cashier, top products).
- [ ] **Task 13:** Printing Abstraction Layer (Thermal printer support via ESC/POS).
- [ ] **Task 14:** Scale & Weight Integration (Reading COM/Serial ports for scales).
- [ ] **Task 15:** Cloud Sync Worker (Background sync for Multi-tenant SaaS dashboard).