const initSqlJs = require('sql.js');
const { existsSync } = require('fs');
const { join } = require('path');

async function main() {
  console.log('Iniciando verificaciÃ³n de imÃ¡genes...\n');

  const userDataPath = 'C:\\Users\\HP\\AppData\\Roaming\\reina-pos';
  const dbPath = join(userDataPath, 'reina.sqlite');

  console.log('Ruta de BD:', dbPath);
  console.log('Existe BD:', existsSync(dbPath));
  console.log('Ruta de imÃ¡genes:', join(userDataPath, 'product-images'));
  console.log('Existe directorio de imÃ¡genes:', existsSync(join(userDataPath, 'product-images')));

  const SQL = await initSqlJs();
  const fileBuffer = require('fs').readFileSync(dbPath);
  const db = new SQL.Database(fileBuffer);

  console.log('\n=== Productos con image_path ===');
  const stmt = db.prepare('SELECT id, name, image_path FROM products WHERE image_path IS NOT NULL AND image_path != ""');
  
  const rows = [];
  while (stmt.step()) {
    rows.push(stmt.getAsObject());
  }
  stmt.free();

  if (rows.length === 0) {
    console.log('No hay productos con image_path registrado.');
  } else {
    rows.forEach(r => {
      const fullImagePath = join(userDataPath, r.image_path);
      const fileExists = existsSync(fullImagePath);
      console.log(`\nProducto: ${r.name}`);
      console.log(`  ID: ${r.id}`);
      console.log(`  image_path en BD: ${r.image_path}`);
      console.log(`  Ruta completa: ${fullImagePath}`);
      console.log(`  Â¿Archivo existe?: ${fileExists ? 'SÃ' : 'NO (PROBLEMA!)'}`);
    });
  }

  console.log('\n=== Productos recientes (Ãºltimos 3) ===');
  const recentStmt = db.prepare('SELECT id, name, image_path FROM products ORDER BY rowid DESC LIMIT 3');
  while (recentStmt.step()) {
    console.log(recentStmt.getAsObject());
  }
  recentStmt.free();

  db.close();
  console.log('\nVerificaciÃ³n completada.');
  process.exit(0);
}

main().catch(e => { console.error(e); process.exit(1); });