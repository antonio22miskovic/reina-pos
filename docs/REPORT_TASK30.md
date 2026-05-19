# Task 30: Soporte para Inventario y Ventas Fraccionadas (Kg/Lt)

## 📋 Resumen Ejecutivo

Este documento detalla la implementación completa del soporte para inventario y ventas fraccionadas en el sistema POS Nexa, permitiendo manejar productos vendidos por kilogramo (kg) con hasta 3 decimales de precisión.

**Fecha de implementación:** Mayo 2026  
**Estado:** ✅ Completado  
**Tests:** 13/13 pasan

---

## 🎯 Objetivos Alcanzados

1. **Control de entrada en inventario** con soporte para decimales
2. **Terminal de ventas** con cantidades fraccionadas
3. **Cálculos exactos** sin errores de punto flotante
4. **Formato de ticket** con sufijos correctos (kg/lt/unit)
5. **Suite de tests** de integración

---

## 📁 Archivos Modificados

### 1. `src/renderer/src/store/cartStore.js`
**Propósito:** Corrección de errores de punto flotante en cálculos monetarios

**Cambios realizados:**
- Agregada función helper `roundMoney()`:
```javascript
function roundMoney(value) {
  return Math.round(value * 100) / 100
}
```

- Aplicada en todos los cálculos:
  - `subtotalUsd` - cada multiplicación y suma
  - `totalTaxUsd` - cálculo de IVA por item
  - `totalWithTaxUsd` - total general
  - `subtotalVes` - conversión a bolívares

**Impacto:** Evita errores como `0.1 + 0.2 = 0.30000000000000004`

---

### 2. `src/renderer/src/components/inventory/ProductManager.jsx`
**Propósito:** Control de entrada de inventario con step dinámico

**Cambios realizados:**
- Modificados inputs de `stock` y `min_stock` con step dinámico:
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
**Propósito:** Formato de cantidad en ticket de impresión

**Cambios realizados:**
- Agregada función `formatQuantity()`:
```javascript
function formatQuantity(quantity, unitType) {
  if (!unitType || unitType === 'unit') {
    return `${Math.round(quantity)} un`
  }
  return `${quantity.toFixed(3)} ${unitType}`
}
```

- Aplicada en la línea de detalle del item:
```jsx
<span>{formatQuantity(item.quantity, item.unit_type)} x {fmtUsd(item.price_usd)}</span>
```

**Ejemplos de salida:**
- `2 un x $3.00`
- `0.650 kg x $10.00`
- `1.500 kg x $5.00`

---

### 4. `src/renderer/src/components/pos/PaymentModal.jsx`
**Propósito:** Incluir unit_type en los items de la venta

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
**Propósito:** Incluir unit_type en los detalles de venta para el ticket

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

## 📁 Archivos Creados

### 1. `tests/main/ipc/inventoryTask30.test.js`
**Propósito:** Suite de tests de integración

**Tests incluidos (13 total):**

#### TEST-30-001: Descontar stock fraccionario
- ✅ Debe descontar 0.350 kg de un producto con 1.000 kg dejando exactamente 0.650 kg
- ✅ Debe manejar ventas con múltiples productos fraccionarios

#### TEST-30-002: Cálculo de subtotal con cantidad decimal
- ✅ Debe calcular 1.450 kg x $4.00 = $5.80 exactamente
- ✅ Debe calcular múltiples items sin errores de precisión
- ✅ Debe evitar errores comunes de punto flotante (0.1 + 0.2)
- ✅ Debe calcular IVA correctamente con cantidades decimales

#### TEST-30-003: Formateador de ticket con sufijos
- ✅ Debe formatear cantidad kg correctamente
- ✅ Debe formatear cantidad lt correctamente
- ✅ Debe formatear cantidad unit sin decimales
- ✅ Debe truncar decimales en unit pero mantener precisión en kg/lt
- ✅ Debe manejar valores por defecto cuando unitType es undefined

#### Casos Edge
- ✅ Debe manejar cantidad cero o negativa en formateo
- ✅ Debe validar stock insuficiente

---

## 🔧 Especificación Técnica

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

## 🔄 Integración con Tasks Anteriores

### Task 24 (IVA/IGTF)
- ✅ Los cálculos de IVA funcionan correctamente con cantidades decimales gracias a `roundMoney()`
- ✅ El sistema de impuestos no se ve afectado

### Task 29 (Búsqueda Fuzzy)
- ✅ La búsqueda funciona igual para productos unit y kg
- ✅ No se requieren cambios en el motor de búsqueda

---

## 📊 Ejemplo de Flujo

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

## ⚠️ Limitaciones y Recomendaciones

### Limitaciones Actuales
1. **unit_type 'lt' no está en el schema**: El CHECK constraint solo permite 'unit' y 'kg'
2. **Validación de stock insuficiente**: El sistema permite stock negativo (debería validarse en UI)

### Recomendaciones Futuras
1. Actualizar el schema para incluir 'lt' en el CHECK constraint
2. Agregar validación de stock antes de confirmar venta
3. Implementar alerta cuando el stock queda bajo después de una venta

---

## ✅ Verificación

```bash
npm test -- tests/main/ipc/inventoryTask30.test.js
```

**Resultado:**
```
Test Files  1 passed (1)
Tests       13 passed (13)
```

---

## 📝 Historial de Cambios

| Fecha | Descripción |
|-------|-------------|
| 2026-05-18 | Implementación inicial de cartStore.js con roundMoney() |
| 2026-05-18 | Modificación de ProductManager.jsx para step dinámico |
| 2026-05-18 | Adición de formatQuantity() en ReceiptTemplate.jsx |
| 2026-05-18 | Actualización de PaymentModal.jsx y saleHandlers.js |
| 2026-05-18 | Creación de suite de tests inventoryTask30.test.js |
| 2026-05-18 | Ejecución exitosa de todos los tests (13/13) |

---

*Documento generado automáticamente para Task 30 - Nexa POS*