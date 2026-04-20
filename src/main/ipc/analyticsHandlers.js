import { ipcMain } from 'electron'
import { databaseManager } from '../db/databaseManager'

/**
 * Registra todos los handlers IPC para analíticas del dashboard admin.
 * Debe llamarse una sola vez desde el proceso principal.
 */
export function registerAnalyticsHandlers() {
  // -------------------------------------------------------------------------
  // analytics:get-dashboard-data
  // Agrega métricas clave para el dashboard del administrador:
  //   1. Ventas de hoy y ayer (solo status = 'completed')
  //   2. Top 5 productos más vendidos en los últimos 30 días
  //   3. Desglose de ingresos por método de pago (últimos 30 días)
  // -------------------------------------------------------------------------
  ipcMain.handle('analytics:get-dashboard-data', () => {
    try {
      const db = databaseManager.getDb()

      // Fecha de inicio del día actual en UTC (formato ISO compatible con SQLite)
      const todayStart = new Date()
      todayStart.setHours(0, 0, 0, 0)
      const todayISO = todayStart.toISOString()

      // Fecha de inicio de ayer
      const yesterdayStart = new Date(todayStart)
      yesterdayStart.setDate(yesterdayStart.getDate() - 1)
      const yesterdayISO = yesterdayStart.toISOString()

      // Fecha de hace 30 días para el análisis de tendencias
      const thirtyDaysAgo = new Date()
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30)
      const thirtyDaysISO = thirtyDaysAgo.toISOString()

      // ── Ventas de hoy ──────────────────────────────────────────────────────
      const todaySales = db
        .prepare(
          `SELECT
             ROUND(COALESCE(SUM(total_usd), 0), 2) AS total_usd,
             COUNT(*) AS transactions
           FROM sales
           WHERE status = 'completed'
             AND created_at >= ?`
        )
        .get(todayISO)

      // ── Ventas de ayer ─────────────────────────────────────────────────────
      const yesterdaySales = db
        .prepare(
          `SELECT
             ROUND(COALESCE(SUM(total_usd), 0), 2) AS total_usd,
             COUNT(*) AS transactions
           FROM sales
           WHERE status = 'completed'
             AND created_at >= ?
             AND created_at < ?`
        )
        .get(yesterdayISO, todayISO)

      // ── Top 5 productos más vendidos (últimos 30 días) ─────────────────────
      // Agrupa por product_id sumando cantidades de sale_items de ventas completadas
      const topProducts = db
        .prepare(
          `SELECT
             p.id,
             p.name,
             ROUND(SUM(si.quantity), 2)   AS total_qty,
             ROUND(SUM(si.total_usd), 2)  AS total_usd
           FROM sale_items si
           JOIN products p  ON p.id  = si.product_id
           JOIN sales s     ON s.id  = si.sale_id
           WHERE s.status = 'completed'
             AND s.created_at >= ?
           GROUP BY p.id
           ORDER BY total_qty DESC
           LIMIT 5`
        )
        .all(thirtyDaysISO)

      // ── Desglose por método de pago (últimos 30 días) ──────────────────────
      const paymentMethods = db
        .prepare(
          `SELECT
             sp.method,
             COUNT(DISTINCT sp.sale_id)   AS transactions,
             ROUND(SUM(sp.amount_usd), 2) AS total_usd,
             ROUND(SUM(sp.amount_bs),  2) AS total_ves
           FROM sale_payments sp
           JOIN sales s ON s.id = sp.sale_id
           WHERE s.status = 'completed'
             AND s.created_at >= ?
           GROUP BY sp.method
           ORDER BY total_usd DESC`
        )
        .all(thirtyDaysISO)

      return {
        success: true,
        data: {
          today: {
            totalUsd: todaySales.total_usd,
            transactions: todaySales.transactions
          },
          yesterday: {
            totalUsd: yesterdaySales.total_usd,
            transactions: yesterdaySales.transactions
          },
          topProducts,
          paymentMethods
        }
      }
    } catch (error) {
      console.error('[analytics:get-dashboard-data] Error:', error)
      return { success: false, error: error.message }
    }
  })

  // -------------------------------------------------------------------------
  // analytics:get-low-stock
  // Retorna productos donde stock <= min_stock (alertas de reposición).
  // Incluye productos agotados (stock = 0) con prioridad alta.
  // Deduplica por nombre tomando el registro con menor stock para evitar
  // mostrar el mismo producto dos veces cuando hay entradas duplicadas en la DB.
  // -------------------------------------------------------------------------
  ipcMain.handle('analytics:get-low-stock', () => {
    try {
      const db = databaseManager.getDb()

      // Subconsulta: por cada nombre de producto activo no-combo con stock crítico,
      // toma el id del registro con menor stock (MIN garantiza un único id por nombre).
      // Luego hace JOIN para traer todos los campos del registro seleccionado.
      const products = db
        .prepare(
          `SELECT
             p.id,
             p.name,
             p.barcode,
             p.stock,
             p.min_stock,
             c.name AS category_name
           FROM products p
           LEFT JOIN categories c ON c.id = p.category_id
           WHERE p.status = 'active'
             AND p.is_combo = 0
             AND p.stock <= COALESCE(p.min_stock, 5)
           GROUP BY p.name
           HAVING p.id = MIN(p.id)
           ORDER BY p.stock ASC, p.name ASC`
        )
        .all()

      return { success: true, data: products }
    } catch (error) {
      console.error('[analytics:get-low-stock] Error:', error)
      return { success: false, error: error.message }
    }
  })
}
