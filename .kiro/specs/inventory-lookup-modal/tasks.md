# Implementation Plan: Inventory Lookup Modal (F9)

## Overview

This implementation plan covers the Inventory Lookup Modal feature (F9) for ReinaPOS. The modal allows sales terminal users to search products, view stock, locations, and use cases without disrupting the current sale.

## Tasks

### Phase 1: Component Setup and Core Infrastructure

- [x] 1.1 Set up InventoryLookupModal component structure
  - Create `src/renderer/src/components/pos/InventoryLookupModal.jsx`
  - Define props interface: `{ onClose: () => void, searchRef: React.RefObject }`
  - Set up state: `query`, `results`, `selectedIndex`, `isSearching`, `searchError`
  - Add basic modal structure with dark overlay (`bg-slate-900/90`)
  - _Requirements: 2.1, 2.3_

- [x] 1.2 Create ProductCard subcomponent
  - Implement inside InventoryLookupModal.jsx or as separate file
  - Display: image, name, price (USD/VES), stock, location, use case
  - Style with `bg-slate-800` background, `border-slate-700` border
  - Handle selected state with `bg-slate-700` highlight
  - _Requirements: 3.1_

- [x] 1.3 Verify StockBadge component availability
  - Check if StockBadge exists in inventory components
  - If not found, create inline helper for color-coded stock display:
    - Red "Agotado" for stock = 0
    - Number for stock > 0
    - "DinÃ¡mico" for combo products
  - _Requirements: 3.3_

### Phase 2: Search Functionality

- [ ] 2.1 Implement search input with auto-focus
  - Add search input field with placeholder "Buscar producto..."
  - Use `useEffect` with `autofocus` to focus on modal open
  - Style input with `bg-slate-800 border-slate-600 focus:ring-indigo-500`
  - _Requirements: 2.2_

- [ ] 2.2 Integrate with sales:search-products IPC handler
  - Import and call `window.api.searchProducts(query)`
  - Reuse existing fuzzy search implementation
  - Ensure search covers fields: name, barcode, use_case, warehouse_location, search_tags
  - _Requirements: 2.4, 2.5, TEST-29-002_

- [ ] 2.3 Implement debounced search
  - Add 200ms debounce to prevent IPC flooding
  - Clear pending search on modal close
  - Show loading state during search
  - Handle empty query and "no results" states
  - _Requirements: 2.4_

### Phase 3: Results Display

- [ ] 3.1 Render search results with ProductCard
  - Map results to ProductCard components
  - Show "Sin resultados" when no matches
  - Handle IPC errors gracefully
  - _Requirements: 3.1_

- [ ] 3.2 Implement ProductImage with fallback
  - Use existing ProductImage component pattern
  - Show ðŸ“¦ fallback when image_path is null/invalid
  - Handle hover state for product details
  - _Requirements: 3.2_

- [ ] 3.3 Display pricing with offer integration
  - Show `original_price` with strikethrough when offer active
  - Display `final_price` highlighted in emerald-400
  - Calculate and show both USD and VES prices
  - Read exchange rate from `useAppStore`
  - _Requirements: 6.1, 6.2, 6.3_

- [ ] 3.4 Display warehouse location and use case
  - Show warehouse_location (e.g., "Pasillo 3, Estante A")
  - Show use_case (e.g., "Sirve para conectar discos duros")
  - Hide fields when null, don't show "null" text
  - _Requirements: 3.1_

### Phase 4: Keyboard Navigation

- [ ] 4.1 Implement ArrowUp/ArrowDown navigation
  - Add keydown event handler for navigation
  - Update `selectedIndex` on arrow key press
  - Prevent default browser scroll behavior
  - _Requirements: 4.1_

- [ ] 4.2 Implement selection visual indicator
  - Apply `bg-slate-700` to currently selected ProductCard
  - Ensure clear visual distinction
  - Scroll selected item into view if needed
  - _Requirements: 4.2_

- [ ] 4.3 Implement wrapping behavior
  - Wrap from last to first on ArrowDown
  - Wrap from first to last on ArrowUp
  - Use modulo: `(prev + 1) % length` and `(prev - 1 + length) % length`
  - _Requirements: 4.3, TEST-29-005_

### Phase 5: Close and Selection Behavior

- [ ] 5.1 Implement ESC key to close modal
  - Add Escape key handler
  - Call `onClose()` callback on ESC press
  - Ensure focus is restored to `searchRef` in SalesTerminal
  - _Requirements: 5.1, TEST-29-003_

- [ ] 5.2 Implement Enter key to add product to cart
  - Add Enter key handler
  - Call `addToCart` from `useCartStore` with selected product
  - Close modal after adding (call `onClose()`)
  - Handle case when no product is selected (no-op)
  - _Requirements: 5.2, TEST-29-004_

- [ ] 5.3 Handle weighable products
  - Check if selected product `is_weighable` is true
  - If true, open WeightModal instead of adding directly
  - Pass weighing product to parent for WeightModal handling
  - _Requirements: 5.3_

- [ ] 5.4 Ensure cart is not affected by modal
  - Verify modal operations don't modify cart state
  - Modal should only read cart, not modify it
  - Verify existing cart items persist after modal operations
  - _Requirements: 5.4, TEST-29-009_

### Phase 6: Integration with SalesTerminal

- [x] 6.1 Add F9 keyboard listener to SalesTerminal
  - Import InventoryLookupModal in SalesTerminal.jsx
  - Add state: `isInventoryLookupOpen` (initially false)
  - Add useHotkeys for 'f9' to toggle modal visibility
  - Ensure F9 handler doesn't interfere with Task 27 scanning logic
  - _Requirements: 1.1, 1.2, 1.3, TEST-29-001, TEST-29-010_

- [x] 6.2 Add InventoryLookupModal to SalesTerminal JSX
  - Conditionally render modal: `{isInventoryLookupOpen && ...}`
  - Pass `onClose` handler that sets `isInventoryLookupOpen(false)` and restores focus
  - Pass `searchRef` for focus restoration
  - Position modal with proper z-index above other modals
  - _Requirements: 2.1, 2.3_

- [x] 6.3 Implement focus restoration
  - In onClose handler: call `searchRef.current?.focus()`
  - Ensure scanning capability is restored after modal closes
  - Test that other keyboard shortcuts (F1, F7, F10) still work
  - _Requirements: 8.1, 8.2, 8.3_

### Phase 7: Testing

- [ ] 7.1 Write unit tests for keyboard navigation
  - Test ArrowUp/ArrowDown moves selection correctly
  - Test wrapping behavior (first to last, last to first)
  - Test Enter adds product and closes modal
  - Test ESC closes modal
  - _Requirements: 7.1, TEST-29-005_

- [ ] 7.2 Write component tests for ProductCard
  - Test rendering with complete product data
  - Test image fallback when image_path is null
  - Test offer price display with strikethrough
  - Test StockBadge colors (red for 0, number for >0, "DinÃ¡mico" for combo)
  - _Requirements: 7.2, TEST-29-006, TEST-29-007, TEST-29-008_

- [ ] 7.3 Write integration tests for modal behavior
  - TEST-29-001: F9 opens modal, search input has focus
  - TEST-29-002: Search by use_case or warehouse_location returns products
  - TEST-29-003: ESC closes modal, focus returns to searchRef
  - TEST-29-004: Enter adds product to cart, closes modal
  - _Requirements: 7.3, TEST-29-001, TEST-29-002, TEST-29-003, TEST-29-004_

- [ ]* 7.4 Write integration tests for Task 27 compatibility
  - Verify F9 doesn't interfere with barcode scanning
  - Verify searchRef focus is properly restored
  - Verify other keyboard shortcuts work when modal is closed
  - _Requirements: 8.1, 8.2, 8.3_

- [ ] 7.5 Run full test suite
  - Ensure all tests pass
  - Run existing tests to verify no regressions
  - Verify integration with existing features (Task 23 offers, etc.)
  - _Requirements: 7.4_

### Phase 8: Checkpoint and Polish

- [ ] 8.1 Final checkpoint - Ensure all tests pass
  - Run full test suite: `npm run test` or `vitest --run`
  - Verify no regressions in existing functionality
  - Ask user if questions arise

- [ ] 8.2 Visual verification
  - Verify modal styling matches design (slate colors, emerald for prices)
  - Verify responsive behavior on different screen sizes
  - Verify keyboard navigation visual feedback is clear

- [ ] 8.3 Edge case handling
  - Long product names truncate with ellipsis, show full on hover
  - Products with null use_case/warehouse_location - fields hidden
  - Rapid keyboard navigation - verify no visual lag
  - Error states - display "Sin resultados" or error message

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- Each task references specific requirements for traceability
- The design uses JavaScript/React (based on SalesTerminal and PriceCheckModal patterns)
- Testing uses Vitest + React Testing Library (same as PriceCheck.test.jsx)
- Component follows the same pattern as PriceCheckModal for consistency

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2", "1.3"] },
    { "id": 1, "tasks": ["2.1", "2.2", "2.3"] },
    { "id": 2, "tasks": ["3.1", "3.2", "3.3", "3.4"] },
    { "id": 3, "tasks": ["4.1", "4.2", "4.3"] },
    { "id": 4, "tasks": ["5.1", "5.2", "5.3", "5.4"] },
    { "id": 5, "tasks": ["6.1", "6.2", "6.3"] },
    { "id": 6, "tasks": ["7.1", "7.2", "7.3", "7.4"] },
    { "id": 7, "tasks": ["7.5", "8.1", "8.2", "8.3"] }
  ]
}
```