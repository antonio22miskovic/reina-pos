# Task 30: Soporte para Inventario y Ventas Fraccionadas - Tareas

## Dependencias
- Ninguna dependencia externa requerida
- Requiere: Task 24 (IVA/IGTF), Task 29 (Búsqueda fuzzy) ya implementadas

## Lista de Tareas

### TASK-30.1: Modificar ProductManager para step dinámico en inputs de stock
**Archivos a modificar**: `src/renderer/src/components/inventory/ProductManager.jsx`

**Pasos**:
1. Crear función helper `getStockStep(unitType)` que retorne "1" para 'unit' y "0.001" para 'kg'/'lt'
2. Aplicar step dinámico a los inputs de `stock` y `min_stock` en el formulario de producto
3. Agregar atributo `min="0"` a ambos inputs
4. Verificar que el cambio de `unit_type` actualice el step en tiempo real

**Criterio de aceptación**: Al seleccionar unit_type 'kg', el input de stock muestra 3 decimales al hacer scroll

---

### TASK-30.2: Verificar parseFloat en handleSubmit de ProductManager
**Archivos a modificar**: `src/renderer/src/components/inventory/ProductManager.jsx`

**Pasos**:
1. Revisar la función `handleSubmit` 
2. Confirmar que `parseFloat()` se aplica a `stock` y `min_stock` antes de enviar
3. El código existente ya usa `parseFloat(form.stock)` - verificar que funciona correctamente

**Criterio de aceptación**: Los valores con decimales se guardan correctamente en la base de datos

---

### TASK-30.3: Crear función roundMoney en cartStore
**Archivos a modificar**: `src/renderer/src/store/cartStore.js`

**Pasos**:
1. Agregar función helper al inicio del archivo:
   ```javascript
   function roundMoney(value) {
     return Math.round(value * 100) / 100;
   }
   ```

**Criterio de aceptación**: La función existe y retorna valores correctamente redondeados

---

### TASK-30.4: Aplicar roundMoney en cálculos monetarios de cartStore
**Archivos a modificar**: `src/renderer/src/store/cartStore.js`

**Pasos**:
1. Modificar `subtotalUsd` para usar roundMoney en cada multiplicación
2. Modificar `totalTaxUsd` para usar roundMoney
3. Modificar `totalWithTaxUsd` para usar roundMoney
4. Modificar `subtotalVes` para usar roundMoney

**Criterio de aceptación**: 
- 1.450 * 4.00 = 5.80 (exactamente)
- No hay errores como 0.30000000000000004

---

### TASK-30.5: Modificar SalesTerminal para mostrar cantidad según unit_type
**Archivos a modificar**: `src/renderer/src/components/pos/SalesTerminal.jsx`

**Pasos**:
1. En la sección de controls de cantidad del carrito:
   - Para productos `unit_type === 'unit'`: mantener botones +/- y mostrar cantidad como entero
   - Para productos `unit_type === 'kg' || 'lt'`: mostrar cantidad con 3 decimales y el sufijo correspondiente
2. El código existente ya maneja productos weighable de forma diferente - verificar compatibilidad

**Criterio de aceptación**:
- Producto 'unit' muestra: "2" (sin decimales)
- Producto 'kg' muestra: "0.350 kg"
- Producto 'lt' muestra: "0.750 lt"

---

### TASK-30.6: Crear función formatQuantity en ReceiptTemplate
**Archivos a modificar**: `src/renderer/src/components/pos/ReceiptTemplate.jsx`

**Pasos**:
1. Agregar función helper:
   ```javascript
   function formatQuantity(quantity, unitType) {
     if (unitType === 'unit') {
       return `${Math.round(quantity)} un`;
     }
     return `${quantity.toFixed(3)} ${unitType}`;
   }
   ```
2. Verificar que los items del ticket incluyan `unit_type` (puede requerirse en SaleDetails)

**Criterio de aceptación**: 
- 'unit' → "2 un x $3.00"
- 'kg' → "0.650 kg x $10.00"
- 'lt' → "0.750 lt x $10.00"

---

### TASK-30.7: Asegurar que unit_type esté disponible en ReceiptTemplate
**Archivos a modificar**: 
- `src/main/ipc/saleHandlers.js` (para incluir unit_type en los detalles)
- `src/renderer/src/components/pos/PaymentModal.jsx` (verificar paso de datos)

**Pasos**:
1. En saleHandlers.js, modificar el query de detalles de venta para incluir `unit_type` del producto
2. Verificar que PaymentModal pasa correctamente los items con unit_type a ReceiptTemplate

**Criterio de aceptación**: ReceiptTemplate recibe unit_type en cada item del ticket

---

### TASK-30.8: Crear suite de tests de integración
**Archivos a crear**: `tests/inventory/inventoryTask30.test.js`

**Tests requeridos**:
- TEST-30-001: Descontar 0.350 kg de un producto con 1.000 kg de stock
- TEST-30-002: Verificar subtotal con cantidad decimal (1.450 kg * $4.00 = $5.80)
- TEST-30-003: Validar formateador de ticket con sufijos kg/lt

**Criterio de aceptación**: Todos los tests pasan

---

## Orden de Ejecución Sugerido

1. TASK-30.3 + TASK-30.4 (cartStore) - Cambios internos, bajo riesgo
2. TASK-30.1 + TASK-30.2 (ProductManager) - UI, bajo riesgo
3. TASK-30.5 (SalesTerminal) - UI de carrito, bajo riesgo
4. TASK-30.7 (saleHandlers) - Backend, requiere verificar estructura de datos
5. TASK-30.6 (ReceiptTemplate) - UI de impresión, requiere datos de TASK-30.7
6. TASK-30.8 (Tests) - Validación final

## Notas de Riesgo

- **TASK-30.7**: Puede requerir cambios en la consulta SQL de saleHandlers
- **TASK-30.6**: Depende de que unit_type esté disponible en los items de la venta
- **TASK-30.5 y TASK-30.6**: Deben mantener compatibilidad con productos 'unit' existentes