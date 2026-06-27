# Requirements Document

## Task 28: MÃƒÂ³dulo de IdentificaciÃƒÂ³n Visual y UbicaciÃƒÂ³n de DepÃƒÂ³sito

## Introduction

Este documento establece los requisitos para el mÃƒÂ³dulo de identificaciÃƒÂ³n visual y ubicaciÃƒÂ³n de depÃƒÂ³sito del sistema Reina POS. El mÃƒÂ³dulo permite associating imÃƒÂ¡genes, casos de uso, ubicaciones fÃƒÂ­sicas y etiquetas de bÃƒÂºsqueda con productos del inventario para facilitar su localizaciÃƒÂ³n en el depÃƒÂ³sito y mejorar la experiencia en el punto de venta.

## Glossary

- **System**: Reina POS (sistema de punto de venta)
- **Image_Path**: Campo de texto que almacena la ruta relativa o absoluta de la imagen del producto en el sistema de archivos
- **Use_Case**: Campo de texto que describe el caso de uso o propÃƒÂ³sito del producto (ej: "para reposterÃƒÂ­a", "uso domÃƒÂ©stico")
- **Warehouse_Location**: Campo de texto que indica la ubicaciÃƒÂ³n fÃƒÂ­sica del producto en el depÃƒÂ³sito (ej: "Pasillo 4", "Estante A-2")
- **Search_Tags**: Campo de texto que contiene palabras clave separadas por comas para bÃƒÂºsqueda flexible
- **Fuzzy_Search**: BÃƒÂºsqueda que encuentra coincidencias parciales, no solo exacta
- **ProductHelperCard**: Componente visual en el POS que muestra informaciÃƒÂ³n adicional del producto al seleccionarlo o pasar el mouse

## Requirements

### Requirement 1: ExtensiÃƒÂ³n de la Tabla Products

**User Story:** Como administrador del sistema, quiero agregar campos de identificaciÃƒÂ³n visual y ubicaciÃƒÂ³n a los productos, para facilitar su gestiÃƒÂ³n y localizaciÃƒÂ³n en el depÃƒÂ³sito.

#### Acceptance Criteria

1. THE DatabaseManager SHALL add four nullable TEXT columns to the 'products' table: 'image_path', 'use_case', 'warehouse_location', and 'search_tags'
2. THE Schema SHALL include the new columns in the CREATE TABLE statement for future instalaciones
3. THE Migration SHALL use ALTER TABLE ADD COLUMN to add the new columns without losing datos existentes
4. WHERE the columns already exist, THE Migration SHALL skip the addition to avoid errores

### Requirement 2: Handler IPC para Subida de ImÃƒÂ¡genes

**User Story:** Como usuario del sistema, quiero subir una imagen para cada producto, para poder identificarlo visualmente en el POS.

#### Acceptance Criteria

1. WHEN a user uploads an image through the product form, THE System SHALL receive the image file as a buffer or base64 string
2. THE Image_Processor SHALL resize the image to a maximum of 1200 pixels on its longest side while maintaining aspect ratio
3. THE Image_Processor SHALL compress the image to 80% quality to reduce file size
4. THE File_Manager SHALL save the processed image to the 'appData/product-images/' directory
5. THE File_Manager SHALL name the file using the pattern '[product_uuid].webp' (or '.jpg' if webp fails)
6. THE Handler SHALL return the saved file path to store in the database
7. IF the image processing fails, THE System SHALL return a descriptive error message

### Requirement 3: Formulario de Productos - Campos Nuevos

**User Story:** Como administrador, quiero un formulario de productos que incluya campos para imagen, ubicaciÃƒÂ³n y caso de uso, para poder registrar toda la informaciÃƒÂ³n necesaria.

#### Acceptance Criteria

1. THE ProductForm SHALL include an image upload input that displays a preview of the selected image
2. THE ProductForm SHALL display the image preview below the upload button after selection
3. THE ProductForm SHALL include a text field for 'warehouse_location' labeled "UbicaciÃƒÂ³n en DepÃƒÂ³sito"
4. THE ProductForm SHALL include a text field for 'use_case' labeled "Caso de Uso"
5. THE ProductForm SHALL include a text field for 'search_tags' labeled "Etiquetas de BÃƒÂºsqueda" (optional)
6. WHEN saving, THE ProductForm SHALL send all new fields to the backend handler

### Requirement 4: BÃƒÂºsqueda Fuzzy en el POS

**User Story:** Como cajero, quiero poder buscar productos por ubicaciÃƒÂ³n, caso de uso o etiquetas, para encontrar rÃƒÂ¡pidamente productos incluso si no recuerdo el nombre exacto.

#### Acceptance Criteria

1. WHEN the user types a search term in the POS terminal, THE Search SHALL match against the product name ( LIKE %term% )
2. THE Search SHALL also match against the product barcode
3. THE Search SHALL also match against the use_case field
4. THE Search SHALL also match against the warehouse_location field
5. THE Search SHALL also match against the search_tags field
6. THE Search SHALL use OR logic to combine all fields (name OR barcode OR use_case OR warehouse_location OR search_tags)
7. THE Results SHALL be displayed in the same format as the current search results

### Requirement 5: Componente ProductHelperCard

**User Story:** Como cajero, quiero ver la foto del producto y su ubicaciÃƒÂ³n cuando paso el mouse o lo selecciono, para verificar que estoy agregando el producto correcto.

#### Acceptance Criteria

1. THE ProductHelperCard SHALL display the product image if image_path is set and the file exists
2. THE ProductHelperCard SHALL display a fallback box icon (Ã°Å¸â€œÂ¦) when image_path is null or the file does not exist
3. THE ProductHelperCard SHALL display the warehouse_location if set
4. THE ProductHelperCard SHALL display the use_case if set
5. THE ProductHelperCard SHALL appear when hovering over a product in the search results or selected product
6. WHERE image_path points to a non-existent file, THE System SHALL fall back to the box icon without throwing an error

### Requirement 6: Fallback de Imagen

**User Story:** Como sistema, quiero mostrar un icono de respaldo cuando la imagen del producto no estÃƒÂ¡ disponible, para mantener una experiencia de usuario consistente.

#### Acceptance Criteria

1. THE Image_Renderer SHALL check if the file at image_path exists on the filesystem
2. IF the file exists, THE Image_Renderer SHALL display the product image
3. IF the file does not exist, THE Image_Renderer SHALL display a box icon (Ã°Å¸â€œÂ¦) as fallback
4. THE Fallback SHALL work for both the ProductHelperCard and any other component that displays product images
5. IF image_path is null or empty, THE System SHALL display the fallback icon directly

### Requirement 7: Suite de Pruebas - Task 28

**User Story:** Como desarrollador, quiero pruebas automatizadas que validen la implementaciÃƒÂ³n del mÃƒÂ³dulo, para garantizar su correcto funcionamiento.

#### Acceptance Criteria

1. TEST-28-001: WHEN querying the products table schema, THE Test SHALL verify that all four columns (image_path, use_case, warehouse_location, search_tags) exist as TEXT nullable columns
2. TEST-28-002: WHEN simulating an image upload, THE Test SHALL verify that the processed image is physically saved in the correct directory with the correct naming convention
3. TEST-28-003: GIVEN a product with warehouse_location = "Pasillo 4", WHEN searching for "Pasillo", THE System SHALL return that product in the results
4. TEST-28-004: GIVEN a product with use_case = "para reposterÃƒÂ­a", WHEN searching for "reposterÃƒÂ­a", THE System SHALL return that product in the results
5. TEST-28-005: GIVEN a product with an invalid image_path, WHEN rendering the product, THE Test SHALL verify that the fallback box icon is displayed instead of throwing an error

### Requirement 8: Compatibilidad y Resiliencia

**User Story:** Como administrador, quiero que la implementaciÃƒÂ³n no afecte los sistemas existentes de ofertas y fiscal, para mantener la continuidad del negocio.

#### Acceptance Criteria

1. THE System SHALL preserve all existing data in the products table during migration
2. THE New fields SHALL not interfere with existing offers functionality (product_offers table)
3. THE New fields SHALL not interfere with fiscal reporting functionality
4. THE ProductService SHALL handle products with null values in the new fields without errors

## Additional Constraints

- No existing data shall be deleted or modified unnecessarily
- All existing functionality (offers, fiscal, etc.) must continue to work unchanged
- Code comments in tests must be in Spanish as specified
- Image processing must handle common formats (JPEG, PNG, WebP)
- The fallback icon (Ã°Å¸â€œÂ¦) should work in both light and dark themes