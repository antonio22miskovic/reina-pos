/**
 * syncLogic.js
 * Lógica de resolución de conflictos Last-Write-Wins (LWW) para la sincronización P2P.
 *
 * Estrategia:
 *   - Cada registro tiene un campo updated_at (ISO timestamp en ms)
 *   - Al recibir un push del nodo, se compara updated_at del payload vs la DB local
 *   - Si payload.updated_at > local.updated_at → GANA EL NODO (UPDATE)
 *   - Si payload.updated_at <= local.updated_at → GANA EL MAIN (ignora el cambio)
 *   - Si el UUID no existe → INSERT directo
 *
 * Tablas sincronizables: products, customers, sales, categories
 */

/**
 * Tablas que participan en la sincronización y sus columnas permitidas.
 * Solo se sincronizan las columnas definidas aquí para evitar inyección de campos.
 */
const SYNC_TABLES = {
  products: [
    'id', 'category_id', 'barcode', 'name', 'description', 'unit_type',
    'price_usd', 'stock', 'min_stock', 'status', 'is_combo', 'is_weighable', 'updated_at'
  ],
  customers: [
    'id', 'identification_number', 'tax_id', 'full_name', 'phone', 'email',
    'balance', 'created_at', 'updated_at'
  ],
  sales: [
    'id', 'user_id', 'shift_id', 'customer_id', 'total_usd', 'exchange_rate',
    'total_bs', 'status', 'is_credit', 'credit_amount_usd', 'created_at', 'updated_at'
  ],
  categories: [
    'id', 'name', 'description', 'parent_id', 'color', 'icon', 'updated_at'
  ]
}

/**
 * Aplica la lógica LWW para un conjunto de registros de una tabla.
 * Ejecuta dentro de una transacción atómica para garantizar consistencia.
 *
 * @param {import('better-sqlite3').Database} db - Instancia de la DB
 * @param {string} tableName - Nombre de la tabla a sincronizar
 * @param {Array<object>} records - Registros recibidos del nodo
 * @returns {{ inserted: number, updated: number, skipped: number, errors: string[] }}
 */
export function applyLWW(db, tableName, records) {
  // Valida que la tabla esté en la lista de tablas sincronizables
  if (!SYNC_TABLES[tableName]) {
    throw new Error(`Tabla no sincronizable: ${tableName}`)
  }

  if (!Array.isArray(records) || records.length === 0) {
    return { inserted: 0, updated: 0, skipped: 0, errors: [] }
  }

  const allowedCols = SYNC_TABLES[tableName]
  const stats = { inserted: 0, updated: 0, skipped: 0, errors: [] }

  const applyAll = db.transaction(() => {
    for (const record of records) {
      try {
        if (!record.id || typeof record.id !== 'string') {
          stats.errors.push(`Registro sin id válido en ${tableName}`)
          continue
        }

        // Filtra solo las columnas permitidas para evitar inyección de campos
        const filteredRecord = {}
        for (const col of allowedCols) {
          if (record[col] !== undefined) {
            filteredRecord[col] = record[col]
          }
        }

        // Busca si el registro ya existe en la DB local
        const existing = db
          .prepare(`SELECT id, updated_at FROM ${tableName} WHERE id = ?`)
          .get(record.id)

        if (!existing) {
          // El UUID no existe → INSERT directo
          const cols = Object.keys(filteredRecord)
          const placeholders = cols.map(() => '?').join(', ')
          db.prepare(
            `INSERT OR IGNORE INTO ${tableName} (${cols.join(', ')}) VALUES (${placeholders})`
          ).run(...Object.values(filteredRecord))
          stats.inserted++
        } else {
          // El UUID existe → compara updated_at para decidir quién gana
          const payloadTs = record.updated_at ? new Date(record.updated_at).getTime() : 0
          const localTs   = existing.updated_at ? new Date(existing.updated_at).getTime() : 0

          if (payloadTs > localTs) {
            // GANA EL NODO: el registro del nodo es más reciente → UPDATE
            const setCols = Object.keys(filteredRecord)
              .filter((c) => c !== 'id')
              .map((c) => `${c} = ?`)
              .join(', ')
            const setVals = Object.entries(filteredRecord)
              .filter(([c]) => c !== 'id')
              .map(([, v]) => v)

            db.prepare(`UPDATE ${tableName} SET ${setCols} WHERE id = ?`).run(
              ...setVals,
              record.id
            )
            stats.updated++
          } else {
            // GANA EL MAIN: el registro local es igual o más reciente → ignora
            stats.skipped++
          }
        }
      } catch (err) {
        stats.errors.push(`Error en ${tableName}[${record.id}]: ${err.message}`)
      }
    }
  })

  applyAll()
  return stats
}

/**
 * Retorna todos los registros de una tabla modificados después de un timestamp.
 * Usado por el endpoint GET /api/sync/pull para enviar cambios al nodo.
 *
 * @param {import('better-sqlite3').Database} db
 * @param {string} tableName
 * @param {string|null} since - ISO timestamp. Si es null retorna todos los registros.
 * @returns {Array<object>}
 */
export function getRecordsSince(db, tableName, since) {
  if (!SYNC_TABLES[tableName]) {
    throw new Error(`Tabla no sincronizable: ${tableName}`)
  }

  const cols = SYNC_TABLES[tableName]

  if (!since) {
    // Sin timestamp → retorna todos los registros
    return db.prepare(`SELECT ${cols.join(', ')} FROM ${tableName}`).all()
  }

  // Con timestamp → solo los modificados después de 'since'
  return db
    .prepare(`SELECT ${cols.join(', ')} FROM ${tableName} WHERE updated_at > ?`)
    .all(since)
}

/**
 * Retorna la lista de tablas sincronizables.
 * @returns {string[]}
 */
export function getSyncTableNames() {
  return Object.keys(SYNC_TABLES)
}
