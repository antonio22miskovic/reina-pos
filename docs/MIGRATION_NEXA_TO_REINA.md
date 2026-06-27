# Migración: Nexa POS → Reina POS

Guía para usuarios que actualizan desde una instalación previa de **Nexa POS** a **Reina POS**.

---

## ¿Por qué cambió la ruta de datos?

Reina POS usa el `productName` de `package.json` para construir la ruta de `userData` de Electron. Al renombrar el producto, esa ruta cambió:

| Sistema | Ruta anterior (Nexa) | Ruta nueva (Reina) |
|---------|----------------------|---------------------|
| Windows | `C:\Users\<usuario>\AppData\Roaming\nexa-pos\` | `C:\Users\<usuario>\AppData\Roaming\reina-pos\` |
| macOS | `~/Library/Application Support/nexa-pos/` | `~/Library/Application Support/reina-pos/` |
| Linux | `~/.config/nexa-pos/` | `~/.config/reina-pos/` |

Adicionalmente, el archivo de base de datos cambió de `nexa.sqlite` a `reina.sqlite` (`src/main/db/databaseManager.js:9`).

---

## ⚠️ Importante: la licencia RSA sigue siendo válida

La licencia está atada al **hardware fingerprint** de la máquina, no al nombre del producto. Si ya tienes una licencia activa, **sigue funcionando** sin reactivación.

---

## Procedimiento de migración manual

Si tenías datos en la instalación previa (productos, ventas, clientes, turnos, etc.), sigue estos pasos **una sola vez** antes de abrir Reina POS por primera vez.

### Windows (PowerShell)

```powershell
# 1. Cierra Reina POS si está abierto

# 2. Mueve toda la carpeta de datos a la nueva ruta
Move-Item -LiteralPath "$env:APPDATA\nexa-pos" -Destination "$env:APPDATA\reina-pos"

# 3. Renombra el archivo de base de datos dentro de la nueva carpeta
Rename-Item -LiteralPath "$env:APPDATA\reina-pos\nexa.sqlite" -NewName "reina.sqlite"

# 4. (Opcional) Renombra también los archivos WAL si existen
#    Aparecen cuando la app se cerró con la BD abierta
if (Test-Path -LiteralPath "$env:APPDATA\reina-pos\nexa.sqlite-wal") {
  Rename-Item -LiteralPath "$env:APPDATA\reina-pos\nexa.sqlite-wal" -NewName "reina.sqlite-wal"
}
if (Test-Path -LiteralPath "$env:APPDATA\reina-pos\nexa.sqlite-shm") {
  Rename-Item -LiteralPath "$env:APPDATA\reina-pos\nexa.sqlite-shm" -NewName "reina.sqlite-shm"
}

# 5. Abre Reina POS — debería detectar la licencia y los datos existentes
```

### macOS (Terminal)

```bash
# 1. Cierra Reina POS si está abierto

# 2. Mueve la carpeta de datos
mv "$HOME/Library/Application Support/nexa-pos" "$HOME/Library/Application Support/reina-pos"

# 3. Renombra la base de datos
mv "$HOME/Library/Application Support/reina-pos/nexa.sqlite" \
   "$HOME/Library/Application Support/reina-pos/reina.sqlite"

# 4. (Opcional) Renombra WAL/SHM si existen
[ -f "$HOME/Library/Application Support/reina-pos/nexa.sqlite-wal" ] && \
  mv "$HOME/Library/Application Support/reina-pos/nexa.sqlite-wal" \
     "$HOME/Library/Application Support/reina-pos/reina.sqlite-wal"
[ -f "$HOME/Library/Application Support/reina-pos/nexa.sqlite-shm" ] && \
  mv "$HOME/Library/Application Support/reina-pos/nexa.sqlite-shm" \
     "$HOME/Library/Application Support/reina-pos/reina.sqlite-shm"

# 5. Abre Reina POS
```

### Linux (bash)

```bash
# 1. Cierra Reina POS si está abierto

# 2. Mueve la carpeta
mv "$HOME/.config/nexa-pos" "$HOME/.config/reina-pos"

# 3. Renombra la base de datos
mv "$HOME/.config/reina-pos/nexa.sqlite" "$HOME/.config/reina-pos/reina.sqlite"

# 4. (Opcional) WAL/SHM
[ -f "$HOME/.config/reina-pos/nexa.sqlite-wal" ] && \
  mv "$HOME/.config/reina-pos/nexa.sqlite-wal" "$HOME/.config/reina-pos/reina.sqlite-wal"
[ -f "$HOME/.config/reina-pos/nexa.sqlite-shm" ] && \
  mv "$HOME/.config/reina-pos/nexa.sqlite-shm" "$HOME/.config/reina-pos/reina.sqlite-shm"

# 5. Abre Reina POS
```

---

## ¿Qué datos se conservan?

Todo lo que vive en la base de datos local:

- ✅ Productos, categorías, ofertas, inventario
- ✅ Clientes, crédito, abonos
- ✅ Ventas, items, pagos, turnos
- ✅ Configuración del negocio (RIF, dirección, teléfono, impresora)
- ✅ Usuarios (incluye `void_code` de admin/supervisores)
- ✅ Cola de sincronización pendiente (`sync_queue`)
- ✅ Tasa de cambio BCV e histórico
- ✅ Imágenes de productos en `product-images/`

---

## ¿Qué pasa si NO migro la carpeta?

Reina POS abrirá el **First-Run Wizard** y creará una base de datos vacía en `%APPDATA%/reina-pos/reina.sqlite`. Tu negocio quedará como recién instalado. Los datos originales seguirán intactos en `%APPDATA%/nexa-pos/` por si decides recuperarlos después.

Para empezar de cero desde el wizard, simplemente no migres.

---

## Verificación post-migración

Después de abrir Reina POS y confirmar que ves tus productos y ventas:

```powershell
# Windows — verifica que los archivos están en la nueva ruta
Test-Path -LiteralPath "$env:APPDATA\reina-pos\reina.sqlite"   # debe ser True
Test-Path -LiteralPath "$env:APPDATA\nexa-pos"                  # debe ser False (ya movido)
```

Si la licencia aparece como inválida tras migrar, ejecuta la app con `--reset-license` (feature futura) o contacta al proveedor con tu `Machine ID` desde **Configuración → Licencia**.

---

## Cambios técnicos de esta versión

Para referencia del equipo de desarrollo:

- `appId`: `com.electron.app` → `com.reinapos.app` (`electron-builder.yml:1`)
- `setAppUserModelId`: `com.electron` → `com.reinapos.app` (`src/main/index.js:60`)
- `<title>` HTML: `Electron` → `Reina POS` (`src/renderer/index.html:4`)
- `productName` / `executableName`: `reina-pos` (sin cambios, ya estaba)
- `updaterCacheDirName`: `reina-pos-updater` (sin cambios, ya estaba)
- DB filename: `reina.sqlite` (sin cambios, ya estaba)
- localStorage keys: prefijo `reina_*` (sin cambios, ya estaba)

---

*Documento generado tras el rename `nexa-pos` → `reina-pos` (commit `41848a0`).*
