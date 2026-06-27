# Task 30: Soporte para Inventario y Ventas Fraccionadas (Kg/Lt)

## 1. IntroducciÃ³n

Este documento establece los requisitos para implementar el soporte de inventario y ventas fraccionadas para productos vendidos por peso o volumen (kg/lt) en el sistema Reina POS.

## 2. Glosario

- **unit_type**: Tipo de unidad del producto ('unit', 'kg', 'lt')
- **FracciÃ³n**: Cantidad decimal con hasta 3 decimales (gramos/mililitros)
- **Producto pesable**: Producto con unit_type 'kg' o 'lt' que permite cantidades decimales
- **POS**: Point of Sale - Terminal de ventas

## 3. User Stories

### US 30.1: Control de inventario fraccionario
**Como** administrador de inventario,  
**Quiero** poder registrar productos con stock en kilogramos o litros con hasta 3 decimales,  
**Para** llevar un control preciso del inventario de productos granel.

### US 30.2: Ventas con cantidad decimal
**Como** cajero,  
**Quiero** poder vender productos por peso con cantidades decimales (ej: 0.350 kg),  
**Para** vender la cantidad exacta que el cliente solicita.

### US 30.3: CÃ¡lculos exactos en totales
**Como** sistema,  
**Quiero** calcular los subtotales y taxes sin errores de precisiÃ³n de punto flotante,  
**Para** garantizar que los totales de la factura sean exactos.

### US 30.4: Formato de ticket con unidades
**Como** cajero/cliente,  
**Quiero** ver las cantidades en el ticket con el formato correcto segÃºn el tipo de unidad,  
**Para** comprender exactamente quÃ© se comprÃ³ y en quÃ© cantidad.

## 4. Requisitos Funcionales

### RF 30.1: Entrada de inventario fraccionario

**DescripciÃ³n**: Modificar el formulario de productos en ProductManager para permitir entrada de stock con decimales segÃºn el unit_type.

**Criterios de aceptaciÃ³n**:
- [ ] RF 30.1.1: Si unit_type = 'unit', el input de stock debe tener step="1" y min="0" (solo enteros)
- [ ] RF 30.1.2: Si unit_type = 'kg' o 'lt', el input de stock debe tener step="0.001" y min="0"
- [ ] RF 30.1.3: El campo min_stock debe seguir la misma lÃ³gica de step que stock
- [ ] RF 30.1.4: Aplicar parseFloat() al valor antes de enviar el payload a 'inventory:save-product'
- [ ] RF 30.1.5: La validaciÃ³n debe ser reactiva: cambiar unit_type debe cambiar el step del input dinÃ¡micamente

### RF 30.2: Terminal de ventas con cantidades decimales

**DescripciÃ³n**: Modificar el carrito y la terminal de ventas para manejar cantidades decimales.

**Criterios de aceptaciÃ³n**:
- [ ] RF 30.2.1: La propiedad 'quantity' del item del carrito debe aceptar nÃºmeros flotantes
- [ ] RF 30.2.2: En SalesTerminal.jsx, el input de cantidad debe tener step dinÃ¡mico segÃºn unit_type del producto
- [ ] RF 30.2.3: Si unit_type = 'unit', step = 1; si unit_type = 'kg' o 'lt', step = 0.001
- [ ] RF 30.2.4: Para productos 'unit', los botones +/- deben incrementar/decrementar en 1
- [ ] RF 30.2.5: Para productos 'kg'/'lt', mostrar la cantidad con 3 decimales (ej: 0.350 kg)

### RF 30.3: CorrecciÃ³n de errores de punto flotante

**DescripciÃ³n**: Implementar redondeo adecuado en todos los cÃ¡lculos monetarios.

**Criterios de aceptaciÃ³n**:
- [ ] RF 30.3.1: En cartStore.js, la funciÃ³n subtotalUsd debe usar Math.round(valor * 100) / 100
- [ ] RF 30.3.2: En cartStore.js, la funciÃ³n totalTaxUsd debe usar Math.round(valor * 100) / 100
- [ ] RF 30.3.3: En cartStore.js, la funciÃ³n totalWithTaxUsd debe usar Math.round(valor * 100) / 100
- [ ] RF 30.3.4: En SalesTerminal.jsx, el cÃ¡lculo de subtotalVes debe usar el mismo redondeo
- [ ] RF 30.3.5: El cÃ¡lculo individual de cada Ã­tem (price * quantity) debe estar redondeado

### RF 30.4: Formato de ticket/impresiÃ³n

**DescripciÃ³n**: Modificar ReceiptTemplate para mostrar cantidades con el formato correcto.

**Criterios de aceptaciÃ³n**:
- [ ] RF 30.4.1: Si unit_type = 'unit', mostrar cantidad sin decimales (ej: 2 un)
- [ ] RF 30.4.2: Si unit_type = 'kg', mostrar cantidad con 3 decimales + ' kg' (ej: 0.650 kg)
- [ ] RF 30.4.3: Si unit_type = 'lt', mostrar cantidad con 3 decimales + ' lt' (ej: 0.750 lt)
- [ ] RF 30.4.4: El formato debe ser consistente entre la visualizaciÃ³n en pantalla y la impresiÃ³n

## 5. Requisitos de IntegraciÃ³n

### RI 30.1: Compatibilidad con bÃºsqueda fuzzy (Task 29)
- La funcionalidad de bÃºsqueda fuzzy existente debe seguir funcionando correctamente
- Los productos con unit_type kg/lt deben aparecer en las bÃºsquedas

### RI 30.2: Compatibilidad con sistema fiscal (Task 24)
- El cÃ¡lculo de IVA/IGTF debe funcionar correctamente con cantidades decimales
- El sistema de impuestos existente no debe verse afectado

## 6. Tests de IntegraciÃ³n

### TEST-30-001: Descontar stock fraccionario
**Objetivo**: Validar que descontar 0.350 kg de un producto con 1.000 kg de stock deja exactamente 0.650 kg.

**Pasos**:
1. Crear producto con unit_type = 'kg', stock = 1.000
2. Realizar venta con cantidad = 0.350
3. Consultar stock del producto en BD

**Resultado esperado**: stock = 0.650

### TEST-30-002: CÃ¡lculo de subtotal con cantidad decimal
**Objetivo**: Verificar que el subtotal calcula correctamente con cantidad decimal.

**Pasos**:
1. Agregar producto con precio = $4.00 y quantity = 1.450
2. Calcular subtotal

**Resultado esperado**: subtotal = $5.80 (exactamente, sin errores de punto flotante)

### TEST-30-003: Formateador de ticket con sufijos
**Objetivo**: Validar que el formateador muestra los sufijos kg/lt correctamente.

**Pasos**:
1. Generar ticket para producto con unit_type = 'kg' y quantity = 0.650
2. Generar ticket para producto con unit_type = 'lt' y quantity = 0.750
3. Generar ticket para producto con unit_type = 'unit' y quantity = 2

**Resultados esperados**:
- 'kg': "0.650 kg x $10.00"
- 'lt': "0.750 lt x $10.00"  
- 'unit': "2 un x $3.00"

## 7. Casos Edge

- **Cantidad cero o negativa**: Validar que no se permiten cantidades <= 0
- **Stock insuficiente**: Validar que no se puede vender mÃ¡s de lo disponible
- **Redondeo en lÃ­mites**: Verificar comportamiento cuando el resultado tiene mÃ¡s de 2 decimales
- **Transiciones de tipo**: Cambiar unit_type de 'unit' a 'kg' y viceversa