# Task 30: Soporte para Inventario y Ventas Fraccionadas - Diseño

## 1. Resumen de la Solución

Esta tarea implementa soporte para inventario y ventas fraccionadas (kg/lt) con hasta 3 decimales de precisión, asegurando cálculos monetarios exactos en el POS y la factura.

## 2. Arquitectura de Componentes

### 2.1 Componentes a Modificar

| Componente | Archivo | Cambio Principal |
|------------|---------|------------------|
| ProductManager | `src/renderer/src/components/inventory/ProductManager.jsx` | Inputs de stock con step dinámico |
| cartStore | `src/renderer/src/store/cartStore.js` | Corrección de punto flotante |
| SalesTerminal | `src/renderer/src/components/pos/SalesTerminal.jsx` | Input de cantidad con step dinámico |
| ReceiptTemplate | `src/renderer/src/components/pos/ReceiptTemplate.jsx` | Formato de cantidad con sufijos |

### 2.2 Datos del Producto

Estructura de producto relevante:
```javascript
{
  id: string,
  name: string,
  unit_type: 'unit' | 'kg' | 'lt',  // Tipo de unidad
  price_usd: number,
  stock: number,
  min_stock: number,
  is_weighable: boolean,
  // ... otros campos
}
```

## 3. Diseño Detallado

### 3.1 ProductManager - Inputs de Stock

**Problema**: Los inputs de stock y min_stock actualmente tienen configuración fija.

**Solución**: Crear una función que determine el step según el unit_type:

```javascript
// Función helper para obtener el step según unit_type
function getStockStep(unitType) {
  if (unitType === 'unit') return '1';
  return '0.001'; // Para 'kg' o 'lt'
}

function getStockMin(unitType) {
  return '0';
}
```

**Modificación en el render del input de stock**:
```jsx
<input
  type="number"
  step={getStockStep(form.unit_type)}
  min={getStockMin(form.unit_type)}
  value={form.stock}
  onChange={(e) => handleChange('stock', e.target.value)}
  // ... otros props
/>
```

**En handleSubmit**: Ya se usa `parseFloat()` pero verificar que se aplica correctamente:
```javascript
stock: form.is_combo ? 0 : parseFloat(form.stock) || 0,
min_stock: parseFloat(form.min_stock) || 5,
```

### 3.2 cartStore - Corrección de Punto Flotante

**Problema**: Las multiplicaciones de dinero pueden generar errores como 0.1 + 0.2 = 0.30000000000000004

**Solución**: Crear función helper de redondeo y aplicarla en todos los cálculos:

```javascript
/**
 * Redondea un valor monetario a 2 decimales para evitar errores de punto flotante
 * @param {number} value
 * @returns {number}
 */
function roundMoney(value) {
  return Math.round(value * 100) / 100;
}

// En los getters existentes:
get subtotalUsd() {
  const cart = get().cart;
  const total = cart.reduce((sum, item) => {
    const price = item.has_active_offer && item.final_price 
      ? item.final_price 
      : item.price_usd;
    return sum + roundMoney(price * item.quantity);
  }, 0);
  return roundMoney(total);
}
```

**Apply same pattern to**:
- `totalTaxUsd`
- `totalWithTaxUsd`
- `subtotalVes`

### 3.3 SalesTerminal - Input de Cantidad Dinámico

**Problema**: Los botones +/- siempre cambian en 1, y el input no permite decimales.

**Solución**: Modificar la sección de controles de cantidad:

```jsx
// Determinar si el producto permite cantidades decimales
const allowDecimals = item.unit_type !== 'unit';

// Para productos unit: mostrar botones +/-
// Para productos kg/lt: mostrar solo el valor con 3 decimales

{item.unit_type === 'unit' ? (
  <>
    <button onClick={() => updateQuantity(item.id, item.quantity - 1)}>−</button>
    <input
      type="number"
      step="1"
      min="1"
      value={item.quantity}
      onChange={(e) => updateQuantity(item.id, parseInt(e.target.value) || 1)}
    />
    <button onClick={() => updateQuantity(item.id, item.quantity + 1)}>+</button>
  </>
) : (
  // Para kg/lt: mostrar peso con 3 decimales
  <span className="font-mono">
    {item.quantity.toFixed(3)} {item.unit_type}
  </span>
)}
```

**Nota**: Los productos kg/lt se agregan desde el WeightModal, por lo que no necesitan input manual en el carrito.

### 3.4 ReceiptTemplate - Formato de Cantidad

**Problema**: Actualmente muestra la cantidad sin formato según el tipo de unidad.

**Solución**: Crear función helper y aplicarla:

```javascript
/**
 * Formatea la cantidad según el unit_type
 * @param {number} quantity 
 * @param {string} unitType - 'unit', 'kg', o 'lt'
 * @returns {string}
 */
function formatQuantity(quantity, unitType) {
  if (unitType === 'unit') {
    return `${Math.round(quantity)} un`;
  }
  // Para kg o lt, mostrar 3 decimales
  return `${quantity.toFixed(3)} ${unitType}`;
}
```

**En el render de items**:
```jsx
<div style={{ ...styles.itemRow, color: '#555', fontSize: '11px', marginBottom: '4px' }}>
  <span>{formatQuantity(item.quantity, item.unit_type)} x {fmtUsd(item.price_usd)}</span>
</div>
```

## 4. Flujo de Datos

### 4.1 Flujo de Venta Fraccionada

```
1. Cajero busca producto (SalesTerminal)
2. Si is_weighable = true:
   - Se abre WeightModal para capturar peso
   - El peso se pasa como quantity (flotante)
3. addToCart() recibe el producto con quantity = peso
4. cartStore calcula subtotal usando roundMoney()
5. Al confirmar pago, se descuenta stock fraccionario en BD
6. ReceiptTemplate muestra cantidad con formato correcto
```

### 4.2 Diagrama de Secuencia (Venta)

```
┌──────────────┐    ┌──────────────┐    ┌──────────────┐    ┌──────────────┐
│ SalesTerminal│    │  cartStore   │    │ PaymentModal │    │ReceiptTemplate│
└──────┬───────┘    └──────┬───────┘    └──────┬───────┘    └──────┬───────┘
       │                   │                   │                   │
       │ addToCart({       │                   │                   │
       │   quantity: 0.350,│                   │                   │
       │   unit_type: 'kg' │                   │                   │
       │ })                │                   │                   │
       │──────────────────>│                   │                   │
       │                   │                   │                   │
       │ subtotalUsd       │                   │                   │
       │ (usa roundMoney)  │                   │                   │
       │<──────────────────│                   │                   │
       │                   │                   │                   │
       │                   │ handlePayment     │                   │
       │───────────────────│──────────────────>│                   │
       │                   │                   │                   │
       │                   │                   │ sale.created      │
       │                   │                   │──────────────────>│
       │                   │                   │                   │
       │                   │                   │ formatQuantity    │
       │                   │                   │ (0.350 kg)        │
       │                   │                   │<────────��─────────│
       │                   │                   │                   │
```

## 5. Consideraciones de Base de Datos

### 5.1 Schema de Productos

El campo `stock` en la tabla de productos ya acepta decimales (DECIMAL o FLOAT en SQLite). Verificar que:

- El tipo de columna soporte hasta 3 decimales
- La migración existente no tenga restricciones de INTEGER

### 5.2 Descuento de Stock

En el handler de venta (`saleHandlers.js`):
```javascript
// Al registrar cada item de la venta
await db.run(
  `UPDATE products SET stock = stock - ? WHERE id = ?`,
  [item.quantity, item.product_id]
);
```

Este cálculo funciona correctamente con valores flotantes.

## 6. Pruebas

### 6.1 Tests Unitarios (cartStore)

```javascript
describe('cartStore - cálculos con decimales', () => {
  it('debe calcular subtotal correctamente con cantidad decimal', () => {
    const store = createCartStore();
    store.addToCart({ 
      id: 'p1', 
      name: 'Carne', 
      price_usd: 4.00, 
      quantity: 1.450,
      unit_type: 'kg'
    });
    expect(store.subtotalUsd).toBe(5.80);
  });
});
```

### 6.2 Tests de Integración

Archivo: `tests/inventory/inventoryTask30.test.js`

## 7. Compatibilidad

- **Task 29 (Búsqueda Fuzzy)**: Sin cambios necesarios, la búsqueda funciona igual
- **Task 24 (IVA/IGTF)**: El cálculo de impuestos funciona con cantidades decimales gracias al redondeo

## 8. Lista de Tareas de Implementación

- [ ] TASK-30.1: Modificar ProductManager para step dinámico en inputs de stock
- [ ] TASK-30.2: Aplicar parseFloat() en handleSubmit de ProductManager
- [ ] TASK-30.3: Crear función roundMoney en cartStore
- [ ] TASK-30.4: Aplicar roundMoney en subtotalUsd, totalTaxUsd, totalWithTaxUsd
- [ ] TASK-30.5: Modificar SalesTerminal para mostrar cantidad según unit_type
- [ ] TASK-30.6: Crear función formatQuantity en ReceiptTemplate
- [ ] TASK-30.7: Aplicar formato de cantidad en ticket
- [ ] TASK-30.8: Crear suite de tests de integración