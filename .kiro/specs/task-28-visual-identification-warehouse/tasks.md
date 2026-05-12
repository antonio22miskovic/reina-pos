# Implementation Plan: Task 28 - Módulo de Identificación Visual y Ubicación de Depósito

## Overview

Implementar un módulo que permite asociar imágenes, casos de uso, ubicaciones físicas y etiquetas de búsqueda con productos del inventario para facilitar su localización en el depósito y mejorar la experiencia en el punto de venta.

## Tasks

- [x] 1. Instalar dependencia sharp para procesamiento de imágenes
  - Ejecutar `npm install sharp` para agregar la librería de procesamiento de imágenes
  - Verificar que se agregue correctamente en package.json
  - _Requirements: 2.2, 2.3_

- [x] 2. Actualizar schema.js para incluir nuevas columnas
  - Modificar CREATE TABLE products en src/main/db/schema.js
  - Agregar columnas: image_path TEXT, use_case TEXT, warehouse_location TEXT, search_tags TEXT
  - _Requirements: 1.2_

- [x] 3. Actualizar databaseManager.js para migración
  - Agregar función hasVisualWarehouseColumns() para verificar columnas existentes
  - Agregar script de migración MIGRATION_28_VISUAL_WAREHOUSE con ALTER TABLE
  - Integrar migración en el método migrate() existente
  - _Requirements: 1.3, 1.4_

- [x] 4. Crear handler IPC para upload de imagen
  - Crear handler 'inventory:upload-image' en src/main/ipc/productHandlers.js
  - Implementar función processImage() con resize 1200px y compresión 80%
  - Guardar en appData/product-images/ con nombre [productId].webp
  - Retornar ruta relativa para almacenar en DB
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7_

- [x] 5. Actualizar handler save-product para nuevos campos
  - Modificar INSERT en 'inventory:save-product' para incluir image_path, use_case, warehouse_location, search_tags
  - Modificar UPDATE para incluir los mismos campos
  - _Requirements: 3.6_

- [x] 6. Actualizar queries de productos para incluir nuevos campos
  - Modificar PRODUCT_FIELDS en productHandlers.js para incluir nuevos campos
  - Asegurar que todas las queries SELECT incluyan los nuevos campos
  - _Requirements: 4.7_

- [x] 7. Actualizar saleHandlers.js para búsqueda fuzzy
  - Modificar 'sales:search-products' para buscar en use_case, warehouse_location, search_tags
  - Agregar búsqueda con OR en los nuevos campos
  - _Requirements: 4.3, 4.4, 4.5_

- [x] 8. Modificar ProductManager.jsx para incluir nuevos campos
  - Agregar image_path, use_case, warehouse_location, search_tags al estado EMPTY_FORM
  - Crear campo de upload de imagen con preview
  - Crear campo warehouse_location con placeholder "Pasillo 4, Estante A-2"
  - Crear campo use_case con placeholder "para repostería, uso doméstico"
  - Crear campo search_tags con placeholder "chocolate, cobertura, hornear"
  - Implementar handleImageSelect() con conversión a base64
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5_

- [x] 9. Crear componente ProductHelperCard.jsx
  - Crear archivo en src/renderer/src/components/pos/ProductHelperCard.jsx
  - Implementar display de imagen o fallback 📦
  - Mostrar warehouse_location con ícono 📍
  - Mostrar use_case con ícono 💡
  - Mostrar precio
  - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5_

- [x] 10. Integrar ProductHelperCard en SalesTerminal.jsx
  - Importar ProductHelperCard
  - Agregar estados hoveredProduct y helperPosition
  - Configurar onMouseEnter/onMouseLeave en resultados de búsqueda
  - Renderizar ProductHelperCard en posición correcta
  - _Requirements: 5.5_

- [x] 11. Verificar integración con ProductService y otros handlers
  - Asegurar que ProductService maneje null en nuevos campos
  - Verificar que ofertas y fiscal no se vean afectados
  - _Requirements: 8.1, 8.2, 8.3, 8.4_

- [x] 12. Crear suite de pruebas
  - Crear archivo tests/main/ipc/inventoryTask28.test.js
  - Implementar TEST-28-001: Verificar schema con nuevas columnas
  - Implementar TEST-28-002: Verificar upload y procesamiento de imagen
  - Implementar TEST-28-003: Verificar búsqueda por warehouse_location
  - Implementar TEST-28-004: Verificar búsqueda por use_case
  - Implementar TEST-28-005: Verificar fallback de imagen
  - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5_

- [x] 13. Checkpoint - Ejecutar pruebas y verificar
  - Ejecutar los tests de Task 28
  - Verificar que todas las pruebas pasen
  - Verificar que no se rompan tests existentes

## Notes

- Las tareas siguen un orden lógico de dependencias
- Primero se implementa el backend (schema, migración, handlers)
- Luego el frontend (formulario, componentes)
- Finalmente integración y pruebas
- Los nuevos campos son nullable para mantener compatibilidad con datos existentes