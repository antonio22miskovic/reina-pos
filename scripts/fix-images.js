// Script para corregir imÃ¡genes de productos - renombra archivos y actualiza la BD

const initSqlJs = require('sql.js');
const { existsSync, rename, readFileSync, writeFileSync } = require('fs');
const { join } = require('path');

async function main() {
  console.log('Iniciando correcciÃ³n de imÃ¡genes...\n');

  const userDataPath = 'C:\\Users\\HP\\AppData\\Roaming\\reina-pos';
  const dbPath = join(userDataPath, 'reina.sqlite');

  const SQL = await initSqlJs();
  const fileBuffer = readFileSync(dbPath);
  const db = new SQL.Database(fileBuffer);

  console.log('=== Buscando productos con image_path temporal ===');
  const stmt = db.prepare("SELECT id, name, image_path FROM products WHERE image_path LIKE 'product-images/temp_%'");
  
  const productosARenombrar = [];
  while (stmt.step()) {
    productosARenombrar.push(stmt.getAsObject());
  }
  stmt.free();

  console.log(`Encontrados ${productosARenombrar.length} productos con image_path temporal.\n`);

  for (const p of productosARenombrar) {
    console.log(`\nProcesando: ${p.name}`);
    console.log(`  ID del producto: ${p.id}`);
    console.log(`  image_path actual: ${p.image_path}`);

    const oldFileName = p.image_path.replace('product-images/', '');
    const extension = oldFileName.split('.').pop();
    const newFileName = `${p.id}.${extension}`;
    const newRelativePath = `product-images/${newFileName}`;
    
    const oldPath = join(userDataPath, p.image_path);
    const newPath = join(userDataPath, newRelativePath);

    console.log(`  Archivo origen: ${oldPath}`);
    console.log(`  Existe archivo origen: ${existsSync(oldPath)}`);
    console.log(`  Nuevo path: ${newPath}`);

    if (existsSync(oldPath)) {
      try {
        // Renombrar archivo
        rename(oldPath, newPath, (err) => {
          if (err) {
            console.error(`  ERROR al renombrar: ${err.message}`);
          } else {
            console.log(`  âœ“ Archivo renombrado correctamente`);
          }
        });
        
        // Actualizar BD
        db.run("UPDATE products SET image_path = ? WHERE id = ?", [newRelativePath, p.id]);
        console.log(`  âœ“ BD actualizada con: ${newRelativePath}`);
      } catch (err) {
        console.error(`  ERROR: ${err.message}`);
      }
    } else {
      console.log(`  âš  El archivo no existe`);
    }
  }

  // Guardar cambios en la BD
  const data = db.export();
  const buffer = Buffer.from(data);
  writeFileSync(dbPath, buffer);

  console.log('\n=== VerificaciÃ³n despuÃ©s de correcciÃ³n ===');
  const stmt2 = db.prepare("SELECT id, name, image_path FROM products WHERE image_path LIKE 'product-images/temp_%'");
  let count = 0;
  while (stmt2.step()) count++;
  stmt2.free();
  
  console.log(`Productos restantes con path temporal: ${count}`);

  db.close();
  console.log('\nCorrecciÃ³n completada.');
  process.exit(0);
}

main().catch(e => { console.error(e); process.exit(1); });