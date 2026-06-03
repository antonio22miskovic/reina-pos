# Design Document: Inventory Lookup Modal (F9)

## Overview

The Inventory Lookup Modal is a quick inventory query tool that allows sales terminal users to search for products, view stock, locations, and use cases without disrupting the current sale. It is triggered via the F9 keyboard shortcut and provides a comprehensive view of product information including prices with offers and multi-currency display.

### Key Design Decisions

1. **Modal-based interaction**: Opens as a centered modal overlay, preserving context of the current sale
2. **Keyboard-first design**: Full keyboard navigation support (F9, ESC, Arrow keys, Enter)
3. **Reuse existing infrastructure**: Leverages `sales:search-products` IPC handler with fuzzy search across multiple fields
4. **Non-destructive**: Does not modify cart or interrupt the active sale flow
5. **Integration with Task 27**: Must not interfere with automatic barcode scanning logic

---

## Architecture

### Component Hierarchy

```mermaid
graph TD
    A[SalesTerminal] -->|F9 key| B[InventoryLookupModal]
    B --> C[Search Input]
    B --> D[Results List]
    D --> E[ProductCard]
    E --> F[ProductImage]
    E --> G[StockBadge]
    B -->|Enter| H[addToCart]
    B -->|ESC| I[searchRef restore]
```

### Data Flow

```mermaid
sequenceDiagram
    participant U as User
    participant S as SalesTerminal
    participant M as InventoryLookupModal
    participant API as window.api.searchProducts
    participant C as Cart Store
    
    U->>S: Press F9
    S->>M: Toggle modal visibility
    M->>API: searchProducts(query)
    API-->>M: Product[]
    M-->>U: Display results
    U->>M: Navigate with Arrow keys
    U->>M: Press Enter on selected product
    M->>C: addToCart(product)
    M->>S: Close modal, restore focus
```

---

## Components and Interfaces

### 1. InventoryLookupModal

**Location**: `src/renderer/src/components/pos/InventoryLookupModal.jsx`

**Props Interface**:
```typescript
interface InventoryLookupModalProps {
  onClose: () => void;           // Callback to close modal and restore focus
  searchRef: React.RefObject;    // Reference to main scan input for focus restoration
}
```

**State Management**:
```typescript
const [isOpen, setIsOpen] = useState(false);           // Modal visibility
const [query, setQuery] = useState('');                // Search query
const [results, setResults] = useState([]);            // Search results
const [selectedIndex, setSelectedIndex] = useState(0); // Arrow key selection
const [isSearching, setIsSearching] = useState(false); // Loading state
const [searchError, setSearchError] = useState(null);  // Error state
```

**Key Behaviors**:
- **F9 Handler**: Toggles modal visibility within SalesTerminal (not inside component)
- **Auto-focus**: When modal opens, focus is automatically set to search input
- **Debounced search**: 200ms debounce on search input to avoid IPC flooding
- **Selection navigation**: ArrowUp/ArrowDown navigate results with wrapping
- **ESC**: Closes modal and restores focus to `searchRef`
- **Enter**: Adds selected product to cart, closes modal

### 2. ProductCard

**Purpose**: Renders individual product result with full details

**Display Requirements**:
- Product image (or 📦 fallback)
- Product name
- Price in USD (with offer strikethrough if applicable)
- Price in VES using current exchange rate
- Stock badge (StockBadge component)
- Warehouse location (e.g., "Pasillo 3, Estante A")
- Use case (e.g., "Sirve para conectar discos duros")

**Styling**:
- Background: `bg-slate-800`
- Border: `border-slate-700`
- Selected state: `bg-slate-700` with visual indicator

### 3. StockBadge

**Reused from**: `src/renderer/src/components/inventory/ProductManager.jsx`

**Logic**:
```javascript
function StockBadge({ stock, isCombo }) {
  if (isCombo) return <span className="text-indigo-400 text-xs">Dinámico</span>;
  if (stock === 0) return <span className="text-red-400">Agotado</span>;
  return <span className="text-white">{stock}</span>;
}
```

### 4. Keyboard Navigation Hook

**Implementation Pattern** (similar to PriceCheckModal):
```javascript
function handleKeyDown(e) {
  switch (e.key) {
    case 'ArrowDown':
      e.preventDefault();
      setSelectedIndex(prev => (prev + 1) % results.length);
      break;
    case 'ArrowUp':
      e.preventDefault();
      setSelectedIndex(prev => (prev - 1 + results.length) % results.length);
      break;
    case 'Enter':
      e.preventDefault();
      if (results[selectedIndex]) handleAddProduct(results[selectedIndex]);
      break;
    case 'Escape':
      e.preventDefault();
      onClose();
      break;
  }
}
```

---

## Data Models

### Product Result Structure

The modal receives product data from `sales:search-products` IPC handler, which returns enriched products:

```typescript
interface ProductResult {
  id: number;
  name: string;
  barcode: string | null;
  price_usd: number;
  stock: number;
  unit_type: string;
  is_combo: boolean;
  is_weighable: boolean;
  image_path: string | null;
  use_case: string | null;
  warehouse_location: string | null;
  search_tags: string | null;
  category_name: string | null;
  
  // Task 23: Offer fields
  has_active_offer: boolean;
  offer_label: string | null;
  original_price: number | null;
  final_price: number | null;
}
```

### Search Query Structure

```typescript
interface SearchPayload {
  query: string;  // Search term (fuzzy match)
}
```

### Price Display Model

```typescript
interface PriceDisplay {
  usd: {
    original: number | null;  // strikethrough if offer
    final: number | null;     // highlighted if offer
  };
  ves: {
    original: number;         // calculated from USD
    final: number;            // calculated from USD if offer
  };
}
```

---

## Correctness Properties

This feature involves UI rendering, keyboard interactions, and integration with existing systems. Property-based testing is NOT appropriate for this component because:

1. **UI Rendering**: The visual output depends on React rendering, which is better tested with snapshot tests
2. **Keyboard Interactions**: These are event-based interactions better tested with example-based tests
3. **External Dependencies**: The feature depends on IPC handlers and Zustand stores that should be mocked or tested through integration tests

Instead, the test strategy focuses on:
- Example-based unit tests for keyboard navigation logic
- Integration tests for modal open/close behavior
- Component tests for product card rendering

---

## Error Handling

### Error States

| Scenario | Handling |
|----------|----------|
| Empty search query | Clear results, show placeholder |
| No results found | Display "Sin resultados" message |
| IPC search error | Display error message, allow retry |
| Invalid product data | Skip malformed entries, log warning |
| Focus restore fails | Graceful degradation, no error thrown |

### Edge Cases

1. **No products match search**: Display empty state with suggestion to try different terms
2. **Product with null image_path**: Show 📦 fallback icon
3. **Product with null use_case/warehouse_location**: Hide those fields, not show "null"
4. **Very long product names**: Truncate with ellipsis, show full name on hover
5. **Rapid keyboard navigation**: Debounce selection updates to prevent visual lag
6. **Modal opened during ongoing search**: Cancel pending debounced search on close

---

## Testing Strategy

### Test Approach

Given that PBT is not appropriate for this UI component, the testing strategy uses:

1. **Example-based Unit Tests**: Test specific keyboard interaction scenarios
2. **Component Tests**: Test rendering with various product data states
3. **Integration Tests**: Test modal behavior within SalesTerminal context

### Test Cases (from Requirements)

| Test ID | Requirement | Test Type | Description |
|---------|-------------|-----------|-------------|
| TEST-29-001 | Req 1 | Integration | F9 opens modal, search input has focus |
| TEST-29-002 | Req 2 | Integration | Search by use_case or warehouse_location returns products |
| TEST-29-003 | Req 5 | Integration | ESC closes modal, focus returns to searchRef |
| TEST-29-004 | Req 5 | Integration | Enter adds product to cart, closes modal |

### Additional Test Cases

| Test ID | Scenario | Test Type |
|---------|----------|-----------|
| TEST-29-005 | Arrow key navigation wraps | Unit |
| TEST-29-006 | Product with no image shows fallback | Component |
| TEST-29-007 | Product with offer shows strikethrough | Component |
| TEST-29-008 | StockBadge shows correct colors | Component |
| TEST-29-009 | Modal closed does not affect cart | Integration |
| TEST-29-010 | F9 toggle works correctly | Integration |

### Test Implementation Pattern

```javascript
// Example test structure using Vitest + React Testing Library
describe('InventoryLookupModal', () => {
  it('TEST-29-001: opens on F9 and focuses search input', async () => {
    // Setup: render SalesTerminal with InventoryLookupModal
    // Action: press F9
    // Assert: modal visible, input focused
  });
  
  it('TEST-29-002: searches by use_case field', async () => {
    // Setup: mock IPC to return product with use_case match
    // Action: type search term matching use_case
    // Assert: product appears in results
  });
});
```

---

## Implementation Notes

### Key Integration Points

1. **IPC Handler**: Reuses `sales:search-products` from `src/main/ipc/saleHandlers.js`
2. **Preload API**: Uses `window.api.searchProducts()` already exposed
3. **App Store**: Reads `currentRate` from `useAppStore` for VES conversion
4. **Cart Store**: Uses `addToCart` from `useCartStore`
5. **Focus Management**: Restores focus to `searchRef` from SalesTerminal

### Styling Constants

```javascript
const STYLES = {
  overlay: 'bg-slate-900/90',
  modal: 'bg-slate-900 border-slate-700 rounded-2xl',
  card: 'bg-slate-800 border-slate-700 rounded-xl',
  selected: 'bg-slate-700',
  input: 'bg-slate-800 border-slate-600 focus:ring-indigo-500',
  text: {
    primary: 'text-white',
    secondary: 'text-slate-400',
    muted: 'text-slate-500',
    price: 'text-emerald-400',
    error: 'text-red-400',
    strikethrough: 'line-through text-slate-500',
  }
};
```

### Task 27 Compatibility (No Interference)

1. **Separate keyboard scope**: InventoryLookupModal F9 handler registered only within SalesTerminal, not global
2. **Focus restoration**: On close, explicitly restores focus to `searchRef` to maintain scanning capability
3. **Non-blocking**: Modal does not prevent other keyboard shortcuts (F1, F7, F10)
4. **Independent state**: Modal does not modify cart or query state of SalesTerminal

---

## Acceptance Criteria Summary

| ID | Criteria | Verification |
|----|----------|--------------|
| 1.1 | F9 toggles modal visibility | Manual/Integration test |
| 1.2 | Modal initially hidden | Unit test |
| 1.3 | No interference with Task 27 | Integration test |
| 2.1 | Dark overlay background | Visual inspection |
| 2.2 | Auto-focus on open | Integration test |
| 2.3 | Tailwind styling as specified | Visual inspection |
| 2.4 | Reuses sales:search-products | Integration test |
| 2.5 | Fuzzy search on multiple fields | Integration test |
| 3.1 | Product details display | Component test |
| 3.2 | Image fallback | Component test |
| 3.3 | StockBadge color coding | Component test |
| 4.1 | Arrow key navigation | Unit test |
| 4.2 | Visual selection indicator | Visual inspection |
| 4.3 | Wrapping navigation | Unit test |
| 5.1 | ESC closes, restores focus | Integration test |
| 5.2 | Enter adds to cart, closes | Integration test |
| 5.3 | Weighable opens WeightModal | Integration test |
| 5.4 | Cart not affected | Integration test |
| 6.1 | Offer price display | Component test |
| 6.2 | Dual currency display | Component test |
| 6.3 | Offer/tax compatibility | Integration test |
| 7.1-4 | All test cases pass | Test suite |
| 8.1-3 | No Task 27 interference | Integration test |