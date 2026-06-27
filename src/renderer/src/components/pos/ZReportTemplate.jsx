/**
 * ZReportTemplate.jsx
 * Componente de Reporte Z (cierre de turno) para impresoras térmicas 80mm.
 * Reutiliza los mismos estilos inline que ReceiptTemplate.jsx.
 * Se renderiza en id="receipt-print-area" para que el @media print lo capture.
 */

// Etiquetas legibles para cada método de pago
const PAYMENT_LABELS = {
  CASH_USD:   'Efectivo USD',
  CASH_BS:    'Efectivo Bs',
  PAGO_MOVIL: 'Pago Movil',
  ZELLE:      'Zelle',
  CARD:       'Punto de Venta',
  CASHEA:     'Cashea',
  CRYPTO:     'USDT / Crypto'
}

/**
 * Formatea un número como moneda USD.
 */
function fmtUsd(amount) {
  return `$${(Math.round((amount ?? 0) * 100) / 100).toFixed(2)}`
}

/**
 * Formatea un número como moneda VES.
 */
function fmtVes(amount) {
  return `Bs ${(Math.round((amount ?? 0) * 100) / 100).toFixed(2)}`
}

/**
 * Formatea una fecha ISO a formato venezolano legible.
 */
function fmtDate(isoDate) {
  if (!isoDate) return ''
  const d = new Date(isoDate)
  const pad = (n) => String(n).padStart(2, '0')
  return (
    `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ` +
    `${pad(d.getHours())}:${pad(d.getMinutes())}`
  )
}

// ─── Estilos inline para impresión térmica 80mm ───────────────────────────────

const styles = {
  wrapper: {
    width: '300px',
    maxWidth: '300px',
    margin: '0 auto',
    padding: '8px 4px',
    fontFamily: 'monospace',
    fontSize: '12px',
    color: '#000',
    backgroundColor: '#fff',
    lineHeight: '1.4'
  },
  center: { textAlign: 'center', marginBottom: '4px' },
  divider: { borderTop: '1px dashed #000', margin: '6px 0' },
  row: { display: 'flex', justifyContent: 'space-between', marginBottom: '2px' },
  bold: { fontWeight: 'bold' },
  totalBig: { fontWeight: 'bold', fontSize: '15px' },
  sectionTitle: { fontWeight: 'bold', marginBottom: '3px', textTransform: 'uppercase', fontSize: '11px' }
}

/**
 * Componente del Reporte Z de cierre de turno.
 *
 * Props:
 *   summary - Objeto retornado por shifts:get-summary:
 *     { shift: { cashier_name, opening_time }, totalSalesUsd, totalSalesVes,
 *       totalTransactions, paymentsByMethod: [{ method, total_usd, total_ves }] }
 *   closingTime - ISO string del momento de cierre
 *   businessName - Nombre del negocio
 */
export default function ZReportTemplate({
  summary,
  closingTime,
  businessName = 'Reina POS'
}) {
  if (!summary) return null

  const { shift, totalSalesUsd, totalSalesVes, totalTransactions, paymentsByMethod } = summary

  return (
    // Mismo id que ReceiptTemplate para que el @media print lo capture
    <div id="receipt-print-area" style={styles.wrapper}>

      {/* ── Header ── */}
      <div style={styles.center}>
        <div style={{ ...styles.bold, fontSize: '13px' }}>{businessName}</div>
        <div style={{ ...styles.bold, fontSize: '11px', marginTop: '2px' }}>
          REPORTE DE CIERRE DE CAJA (Z)
        </div>
        <div style={{ marginTop: '4px' }}>Cajero: {shift?.cashier_name || '---'}</div>
        <div>Apertura: {fmtDate(shift?.opening_time)}</div>
        <div>Cierre: {fmtDate(closingTime || new Date().toISOString())}</div>
      </div>

      <div style={styles.divider} />

      {/* ── Resumen de ventas ── */}
      <div style={styles.sectionTitle}>Resumen de Ventas</div>
      <div style={styles.row}>
        <span>Transacciones</span>
        <span style={styles.bold}>{totalTransactions ?? 0}</span>
      </div>
      <div style={styles.row}>
        <span>Total USD</span>
        <span style={styles.totalBig}>{fmtUsd(totalSalesUsd)}</span>
      </div>
      <div style={styles.row}>
        <span>Total Bs</span>
        <span style={styles.bold}>{fmtVes(totalSalesVes)}</span>
      </div>

      <div style={styles.divider} />

      {/* ── Desglose por método de pago ── */}
      <div style={styles.sectionTitle}>Desglose por Metodo</div>
      {paymentsByMethod && paymentsByMethod.length > 0 ? (
        paymentsByMethod.map((p, i) => (
          <div key={i} style={{ marginBottom: '4px' }}>
            <div style={styles.row}>
              <span>{PAYMENT_LABELS[p.method] || p.method}</span>
              {/* Muestra USD si el método es en dólares, Bs si es en bolívares */}
              <span style={styles.bold}>
                {p.total_usd > 0 ? fmtUsd(p.total_usd) : fmtVes(p.total_ves)}
              </span>
            </div>
            {/* Si el método tiene ambos montos (ej. PAGO_MOVIL tiene amount_usd calculado), muestra el equivalente */}
            {p.total_usd > 0 && p.total_ves > 0 && (
              <div style={{ fontSize: '11px', color: '#555', textAlign: 'right' }}>
                = {fmtVes(p.total_ves)}
              </div>
            )}
          </div>
        ))
      ) : (
        <div style={{ color: '#555', fontSize: '11px' }}>Sin ventas en este turno</div>
      )}

      <div style={styles.divider} />

      {/* ── Footer ── */}
      <div style={{ ...styles.center, marginTop: '4px' }}>
        <div style={styles.bold}>Fin de Turno</div>
        <div style={{ fontSize: '11px', color: '#555', marginTop: '2px' }}>
          {businessName} — Sistema POS
        </div>
      </div>

    </div>
  )
}