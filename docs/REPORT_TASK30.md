# Task 30: Soporte para Inventario y Ventas Fraccionadas (Kg/Lt)

## Ã°Å¸â€œâ€¹ Resumen Ejecutivo

Este documento detalla la implementaciÃƒÂ³n completa del soporte para inventario y ventas fraccionadas en el sistema Reina POS, permitiendo manejar productos vendidos por kilogramo (kg) con hasta 3 decimales de precisiÃƒÂ³n.

**Fecha de implementaciÃƒÂ³n:** Mayo 2026  
**Estado:** Ã¢Å“â€¦ Completado  
**Tests:** 13/13 pasan

---

## Ã°Å¸Å½Â¯ Objetivos Alcanzados

1. **Control de entrada en inventario** con soporte para decimales
2. **Terminal de ventas** con cantidades fraccionadas
3. **CÃƒÂ¡lculos exactos** sin errores de punto flotante
4. **Formato de ticket** con sufijos correctos (kg/lt/unit)
5. **Suite de tests** de integraciÃƒÂ³n

---

## Ã°Å¸â€œÂ Archivos Modificados

### 1. `src/renderer/src/store/cartStore.js`
**PropÃƒÂ³sito:** CorrecciÃƒÂ³n de errores de punto flotante en cÃƒÂ¡lculos monetarios

**Cambios realizados:**
- Agregada funciÃƒÂ³n helper `roundMoney()`:
```javascript
function roundMoney(value) {
  return Math.round(value * 100) / 100
}
```

- Aplicada en todos los cÃƒÂ¡lculos:
  - `subtotalUsd` - cada multiplicaciÃƒÂ³n y suma
  - `totalTaxUsd` - cÃƒÂ¡lculo de IVA por item
  - `totalWithTaxUsd` - total general
  - `subtotalVes` - conversiÃƒÂ³n a bolÃƒÂ­vares

**Impacto:** Evita errores como `0.1 + 0.2 = 0.30000000000000004`

---

### 2. `src/renderer/src/components/inventory/ProductManager.jsx`
**PropÃƒÂ³sito:** Control de entrada de inventario con step dinÃƒÂ¡mico

**Cambios realizados:**
- Modificados inputs de `stock` y `min_stock` con step dinÃƒÂ¡mico:
```jsx
<input 
  type="number" 
  step={form.unit_type === 'unit' ? '1' : '0.001'} 
  min="0"
  value={form.stock}
  onChange={e => handleChange("stock", e.target.value)}
/>
```

- Si `unit_type === 'unit'`: step = "1" (solo enteros)
- Si `unit_type === 'kg'`: step = "0.001" (3 decimales)

---

### 3. `src/renderer/src/components/pos/ReceiptTemplate.jsx`
**PropÃƒÂ³sito:** Formato de cantidad en ticket de impresiÃƒÂ³n

**Cambios realizados:**
- Agregada funciÃƒÂ³n `formatQuantity()`:
```javascript
function formatQuantity(quantity, unitType) {
  if (!unitType || unitType === 'unit') {
    return `${Math.round(quantity)} un`
  }
  return `${quantity.toFixed(3)} ${unitType}`
}
```

- Aplicada en la lÃƒÂ­nea de detalle del item:
```jsx
<span>{formatQuantity(item.quantity, item.unit_type)} x {fmtUsd(item.price_usd)}</span>
```

**Ejemplos de salida:**
- `2 un x $3.00`
- `0.650 kg x $10.00`
- `1.500 kg x $5.00`

---

### 4. `src/renderer/src/components/pos/PaymentModal.jsx`
**PropÃƒÂ³sito:** Incluir unit_type en los items de la venta

**Cambios realizados:**
- Modificado el mapeo de items para incluir `unitType`:
```javascript
const items = cart.map((item) => ({
  productId: item.id,
  quantity: item.quantity,
  priceUsd: item.has_active_offer && item.final_price ? item.final_price : item.price_usd,
  unitType: item.unit_type || 'unit' // Task 30
}))
```

---

### 5. `src/main/ipc/saleHandlers.js`
**PropÃƒÂ³sito:** Incluir unit_type en los detalles de venta para el ticket

**Cambios realizados:**
- Modificada consulta SQL en `sales:get-sale-details`:
```javascript
const items = db.prepare(
  `SELECT si.quantity, si.price_usd, si.total_usd,
          p.name AS product_name, p.unit_type
   FROM sale_items si
   JOIN products p ON p.id = si.product_id
   WHERE si.sale_id = ?
   ORDER BY p.name ASC`
).all(payload.saleId)
```

---

## Ã°Å¸â€œÂ Archivos Creados

### 1. `tests/main/ipc/inventoryTask30.test.js`
**PropÃƒÂ³sito:** Suite de tests de integraciÃƒÂ³n

**Tests incluidos (13 total):**

#### TEST-30-001: Descontar stock fraccionario
- Ã¢Å“â€¦ Debe descontar 0.350 kg de un producto con 1.000 kg dejando exactamente 0.650 kg
- Ã¢Å“â€¦ Debe manejar ventas con mÃƒÂºltiples productos fraccionarios

#### TEST-30-002: CÃƒÂ¡lculo de subtotal con cantidad decimal
- Ã¢Å“â€¦ Debe calcular 1.450 kg x $4.00 = $5.80 exactamente
- Ã¢Å“â€¦ Debe calcular mÃƒÂºltiples items sin errores de precisiÃƒÂ³n
- Ã¢Å“â€¦ Debe evitar errores comunes de punto flotante (0.1 + 0.2)
- Ã¢Å“â€¦ Debe calcular IVA correctamente con cantidades decimales

#### TEST-30-003: Formateador de ticket con sufijos
- Ã¢Å“â€¦ Debe formatear cantidad kg correctamente
- Ã¢Å“â€¦ Debe formatear cantidad lt correctamente
- Ã¢Å“â€¦ Debe formatear cantidad unit sin decimales
- Ã¢Å“â€¦ Debe truncar decimales en unit pero mantener precisiÃƒÂ³n en kg/lt
- Ã¢Å“â€¦ Debe manejar valores por defecto cuando unitType es undefined

#### Casos Edge
- Ã¢Å“â€¦ Debe manejar cantidad cero o negativa en formateo
- Ã¢Å“â€¦ Debe validar stock insuficiente

---

## Ã°Å¸â€Â§ EspecificaciÃƒÂ³n TÃƒÂ©cnica

### Schema de Base de Datos (products)

```sql
CREATE TABLE IF NOT EXISTS products (
  id          TEXT PRIMARY KEY,
  category_id TEXT NOT NULL REFERENCES categories(id),
  barcode     TEXT UNIQUE,
  name        TEXT NOT NULL,
  unit_type   TEXT NOT NULL CHECK(unit_type IN ('unit', 'kg')),
  price_usd   REAL NOT NULL DEFAULT 0,
  stock       REAL NOT NULL DEFAULT 0,  -- Soporta decimales
  tax_type    TEXT NOT NULL DEFAULT 'G',
  image_path  TEXT,
  use_case    TEXT,
  warehouse_location TEXT,
  search_tags TEXT
);
```

**Nota:** El schema actual solo soporta `unit_type = 'unit' | 'kg'`. Para agregar soporte para `lt` (litros), se requiere modificar el CHECK constraint.

---

## Ã°Å¸â€â€ž IntegraciÃƒÂ³n con Tasks Anteriores

### Task 24 (IVA/IGTF)
- Ã¢Å“â€¦ Los cÃƒÂ¡lculos de IVA funcionan correctamente con cantidades decimales gracias a `roundMoney()`
- Ã¢Å“â€¦ El sistema de impuestos no se ve afectado

### Task 29 (BÃƒÂºsqueda Fuzzy)
- Ã¢Å“â€¦ La bÃƒÂºsqueda funciona igual para productos unit y kg
- Ã¢Å“â€¦ No se requieren cambios en el motor de bÃƒÂºsqueda

---

## Ã°Å¸â€œÅ  Ejemplo de Flujo

### Venta Fraccionada

```
1. Cajero busca "Carne Molida" en SalesTerminal
2. Sistema detecta is_weighable = true
3. Se abre WeightModal para capturar peso
4. Cajero ingresa: 0.350 kg
5. addToCart({ ..., quantity: 0.350, unit_type: 'kg' })
6. cartStore.subtotalUsd = roundMoney(4.00 * 0.350) = 1.40
7. Al confirmar pago:
   - Se descuenta stock: 1.000 - 0.350 = 0.650 kg
   - Se genera ticket con formato: "0.350 kg x $4.00"
```

---

## Ã¢Å¡Â Ã¯Â¸Â Limitaciones y Recomendaciones

### Limitaciones Actuales
1. **unit_type 'lt' no estÃƒÂ¡ en el schema**: El CHECK constraint solo permite 'unit' y 'kg'
2. **ValidaciÃƒÂ³n de stock insuficiente**: El sistema permite stock negativo (deberÃƒÂ­a validarse en UI)

### Recomendaciones Futuras
1. Actualizar el schema para incluir 'lt' en el CHECK constraint
2. Agregar validaciÃƒÂ³n de stock antes de confirmar venta
3. Implementar alerta cuando el stock queda bajo despuÃƒÂ©s de una venta

---

## Ã¢Å“â€¦ VerificaciÃƒÂ³n

```bash
npm test -- tests/main/ipc/inventoryTask30.test.js
```

**Resultado:**
```
Test Files  1 passed (1)
Tests       13 passed (13)
```

---

## Ã°Å¸â€œÂ Historial de Cambios

| Fecha | DescripciÃƒÂ³n |
|-------|-------------|
| 2026-05-18 | ImplementaciÃƒÂ³n inicial de cartStore.js con roundMoney() |
| 2026-05-18 | ModificaciÃƒÂ³n de ProductManager.jsx para step dinÃƒÂ¡mico |
| 2026-05-18 | AdiciÃƒÂ³n de formatQuantity() en ReceiptTemplate.jsx |
| 2026-05-18 | ActualizaciÃƒÂ³n de PaymentModal.jsx y saleHandlers.js |
| 2026-05-18 | CreaciÃƒÂ³n de suite de tests inventoryTask30.test.js |
| 2026-05-18 | EjecuciÃƒÂ³n exitosa de todos los tests (13/13) |

---

*Documento generado automÃƒÂ¡ticamente para Task 30 - Reina POS*