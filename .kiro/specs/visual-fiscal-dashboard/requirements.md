# Visual Fiscal Dashboard - Requirements

## 1. Overview

**Feature Name:** Visual Fiscal Dashboard  
**Type:** Frontend React Component Module  
**Core Functionality:** Interfaz de auditoría fiscal que consume datos de impuestos y cierres de caja, mostrando totales de IVA/IGTF, historial de turnos fiscales, y exportación de libros de ventas.  
**Target Users:** Administradores y cajeros del sistema POS

---

## 2. Functional Requirements

### 2.1 Componente TaxSummaryCards.jsx

**FR-001:** Mostrar tarjetas visuales con los siguientes totales fiscales:
- IVA General (G) - Tasa 16%
- IVA Reducida (R) - Tasa 12%
- IVA Adicional (A) - Tasa 8%
- Total Exento (E) - 0%
- Total IGTF (3%) recaudado

**FR-002:** Los datos deben obtenerse filtrando las tablas `sale_payments` y `sales` por rango de fecha seleccionado.

**FR-003:** Cada tarjeta debe mostrar:
- Etiqueta descriptiva del impuesto
- Valor monetario en formato USD/Bs
- Color de fondo diferenciador por tipo

### 2.2 Componente FiscalHistoryTable.jsx

**FR-004:** Listar registros de la tabla `cash_shifts` en formato tabular.

**FR-005:** Columnas requeridas:
- ID Turno
- Cajero (nombre de usuario)
- Fecha de Cierre
- # Reporte Z
- Total Ventas (mostrar ambos: USD y Bs)
- Estado Fiscal

**FR-006:** El campo "Estado Fiscal" debe usar un Badge visual:
- Verde (bg-green-500) si el estado es 'completed'
- Rojo (bg-red-500) si el estado es 'failed'

### 2.3 Módulo de Reportes (ExportPanel.jsx)

**FR-007:** Selector de rango de fechas con:
- Campo de fecha inicio
- Campo de fecha fin
- Validación de rango válido (inicio <= fin)

**FR-008:** Botón "Generar Libro de Ventas (CSV)" que:
- Llame al IPC `reports:generate-sales-book` con el rango seleccionado
- Utilice el `ReportsService.generateSalesBook` del main process
- Descargue el archivo CSV generado

**FR-009:** El CSV debe contener los encabezados:
- RIF, Factura, Base, IVA, IGTF

### 2.4 Integración de Gráficos

**FR-010:** Mostrar gráfica de tendencia de recaudación de IVA e IGTF de los últimos 7 días.

**FR-011:** Usar librería Recharts o Chart.js para el rendering.

**FR-012:** La gráfica debe actualizar automáticamente cuando cambie el rango de fechas.

### 2.5 Estados de Interfaz

**FR-013:** Implementar estado de "Loading" mientras se consultan datos del Main Process.

**FR-014:** Mostrar "Empty State" cuando no hay datos en el período seleccionado:
- Mensaje: "No hay datos para este período"
- No debe romperse ni quedar en blanco la interfaz

---

## 3. Technical Requirements

### 3.1 Estilos y Diseño

**TR-001:** Usar Tailwind CSS para todos los estilos.

**TR-002:** Los componentes deben ser responsivos (móvil y desktop).

**TR-003:** Usar la paleta de colores existente del proyecto.

### 3.2 Integración con IPC

**TR-004:** Consumir los siguientes IPC handlers existentes:
- `shifts:get-history` - Obtener historial de turnos
- `sales:get-by-date-range` - Obtener ventas por fecha
- `reports:generate-sales-book` - Generar libro de ventas

**TR-005:** Usar el sistema de preload exposed API del proyecto.

### 3.3 Dependencias

**TR-006:** Instalar y usar Recharts para gráficos.

---

## 4. Validation Requirements (Critical Tests)

### 4.1 Test de Renderizado de Badges (VRT-001)

Mockear la respuesta de IPC `shifts:get-history` con:
- 5 turnos: 3 completados, 2 fallidos
- Verificar que el componente renderice correctamente los colores de los Badges

### 4.2 Test de Cálculo de Totales (VRT-002)

Crear dataset de prueba:
- 1 venta con Tasa G (16%) de $100
- 1 venta con Tasa E (Exento) de $50

Asserts esperados:
- Mostrar exactamente $16 en IVA
- Mostrar $150 en Base Imponible

### 4.3 Test de Validación de Exportación (VRT-003)

Mockear función `saveFile` y verificar que al hacer clic en "Exportar":
- El string generado contenga los encabezados: RIF, Factura, Base, IVA, IGTF

### 4.4 Test de Empty States (VRT-004)

Verificar que cuando el rango de fechas no tiene ventas:
- Los gráficos muestren "No hay datos para este período"
- La tabla muestre mensaje de empty state
- No haya errores en consola

---

## 5. Acceptance Criteria

- [ ] Las tarjetas de resumen fiscal muestran correctamente los totales de IVA e IGTF
- [ ] La tabla de historial muestra los turnos con badges de color correctos
- [ ] El selector de fechas permite elegir rango válido
- [ ] El botón de exportación genera CSV con encabezados correctos
- [ ] La gráfica muestra tendencia de últimos 7 días
- [ ] El estado de loading aparece mientras cargan datos
- [ ] El empty state se muestra cuando no hay datos
- [ ] Todos los tests de validación pasan
- [ ] El diseño es responsivo