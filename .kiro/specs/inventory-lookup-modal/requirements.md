# Requirements Document

## Introduction

Modal de Consulta de Inventario (F9) para ReinaPOS. Herramienta de consulta rÃ¡pida que permite a los vendedores buscar stock, ubicaciones y usos de productos sin afectar la venta actual en la terminal de ventas (SalesTerminal).

## Glossary

- **SalesTerminal**: Componente principal de la terminal de ventas que maneja el flujo de compra.
- **InventoryLookupModal**: Modal de consulta de inventario que se abre con F9.
- **ProductImage**: Componente para mostrar imÃ¡genes de productos con fallback.
- **StockBadge**: Componente que muestra el stock con cÃ³digo de colores (rojo=agotado, dinÃ¡mico=combo, nÃºmero para productos regulares).
- **searchRef**: Referencia al input principal de bÃºsqueda en SalesTerminal.
- **useHotkeys**: Hook de biblioteca react-hotkeys-hook para manejo de atajos de teclado.
- **sales:search-products**: IPC handler que realiza bÃºsqueda fuzzy en mÃºltiples campos.

## Requirements

### Requirement 1: Listener de Teclado F9

**User Story:** Como vendedor, quiero abrir una herramienta de consulta de inventario con la tecla F9, para buscar productos sin perder el foco de la venta actual.

#### Acceptance Criteria

1. WHEN F9 is pressed in SalesTerminal, THE System SHALL toggle the InventoryLookupModal visibility between open and closed.
2. THE InventoryLookupModal SHALL be initially hidden when SalesTerminal mounts.
3. THE F9 handler SHALL NOT interfere with the automatic scanning logic from Task 27.

---

### Requirement 2: Componente InventoryLookupModal

**User Story:** Como vendedor, quiero un modal de bÃºsqueda que cubra gran parte de la pantalla para consultar inventario de productos.

#### Acceptance Criteria

1. THE InventoryLookupModal SHALL render with a dark background overlay (bg-slate-900/90).
2. WHEN the modal opens, THE System SHALL automatically focus the search input.
3. THE InventoryLookupModal SHALL use Tailwind CSS with Slate-800 for cards and Slate-700 for borders.
4. THE InventoryLookupModal SHALL reuse the 'sales:search-products' handler for fuzzy search queries.
5. THE search query SHALL include fuzzy matching in fields: name, barcode, use_case, warehouse_location, and search_tags.

---

### Requirement 3: VisualizaciÃ³n de Resultados

**User Story:** Como vendedor, quiero ver informaciÃ³n detallada del producto incluyendo imagen, precio, stock, ubicaciÃ³n y caso de uso para tomar decisiones de venta.

#### Acceptance Criteria

1. FOR EACH product found, THE InventoryLookupModal SHALL display:
   - Image using ProductImage component with fallback
   - Name and Price (USD/VES using current exchange rate)
   - Current Stock using StockBadge with color coding
   - Physical Location (e.g., "Pasillo 3, Estante A")
   - Use Case (e.g., "Sirve para conectar discos duros")
2. THE ProductImage component SHALL show a fallback when image_path is null or invalid.
3. THE StockBadge SHALL display:
   - Red badge with "Agotado" text when stock is 0
   - Number display for products with stock > 0
   - "DinÃ¡mico" text for combo products

---

### Requirement 4: NavegaciÃ³n con Teclado

**User Story:** Como vendedor, quiero navegar entre los resultados de bÃºsqueda usando las flechas del teclado para seleccionar productos rÃ¡pidamente.

#### Acceptance Criteria

1. WHEN results are displayed, THE System SHALL allow navigation between items using ArrowUp and ArrowDown keys.
2. THE System SHALL highlight the currently selected result with a visual indicator (bg-slate-700).
3. THE selection SHALL wrap from first to last and vice versa when navigating beyond boundaries.

---

### Requirement 5: Comportamiento de Cierre y SelecciÃ³n

**User Story:** Como vendedor, quiero cerrar el modal con ESC y agregar productos al carrito con Enter para mantener flujo de trabajo eficiente.

#### Acceptance Criteria

1. WHEN ESC is pressed, THE InventoryLookupModal SHALL close and return focus to the main scan input (searchRef) in SalesTerminal.
2. WHEN a product is selected and Enter is pressed, THE System SHALL add the product to the current cart and close the modal.
3. WHEN adding a weighable product to cart, THE WeightModal SHALL open (existing Task 14 behavior).
4. THE InventoryLookupModal closure SHALL NOT clear the current cart or affect the active sale.

---

### Requirement 6: IntegraciÃ³n con Sistema de Precios y Ofertas

**User Story:** Como vendedor, quiero ver precios actualizados con ofertas y conversiÃ³n de moneda en los resultados de bÃºsqueda.

#### Acceptance Criteria

1. THE InventoryLookupModal SHALL display original_price with strikethrough and final_price highlighted when a product has an active offer (Task 23).
2. THE prices SHALL be displayed in both USD and VES using the current exchange rate from appStore.
3. THE system SHALL maintain compatibility with the offer calculation and tax calculation (IVA/IGTF) from existing tasks.

---

### Requirement 7: Suite de Pruebas

**User Story:** Como desarrollador, quiero un conjunto de pruebas automatizadas para validar el comportamiento del InventoryLookupModal.

#### Acceptance Criteria

1. TEST-29-001: WHEN F9 is pressed, THE modal SHALL appear AND the search input SHALL have focus.
2. TEST-29-002: WHEN a search term that exists ONLY in 'use_case' or 'warehouse_location' is entered, THE product SHALL appear in the results list.
3. TEST-29-003: WHEN ESC is pressed, THE modal SHALL close AND focus SHALL return to the main scan input.
4. TEST-29-004: WHEN a product is selected with arrow keys AND Enter is pressed, THE product SHALL be added to the cart AND the modal SHALL close.

---

### Requirement 8: No Interferencia con Task 27

**User Story:** Como vendedor, quiero que la consulta de inventario no afecte el escaneo automÃ¡tico de productos.

#### Acceptance Criteria

1. THE InventoryLookupModal SHALL NOT interfere with the automatic barcode scanning from Task 27.
2. THE searchRef focus SHALL be properly restored to SalesTerminal when the modal closes.
3. THE modal SHALL NOT block other keyboard shortcuts (F1, F7, F10) when closed.