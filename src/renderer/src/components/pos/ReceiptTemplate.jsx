/**
 * ReceiptTemplate.jsx
 * Componente de ticket térmico diseñado para impresoras de 80mm.
 * Usa estilos inline para garantizar fidelidad al imprimir con window.print().
 * NO usa Tailwind: las clases de utilidad no se incluyen en el CSS de impresión.
 */

// Etiquetas legibles para cada método de pago
const PAYMENT_LABELS = {
  CASH_USD: 'Efectivo USD',
  CASH_BS: 'Efectivo Bs',
  PAGO_MOVIL: 'Pago Movil',
  ZELLE: 'Zelle',
  CARD: 'Punto de Venta',
  CASHEA: 'Cashea',
  CRYPTO: 'USDT / Crypto'
}

function fmtUsd(amount) {
  return `$${(Math.round(amount * 100) / 100).toFixed(2)}`
}

function fmtVes(amount) {
  return `Bs ${(Math.round(amount * 100) / 100).toFixed(2)}`
}

function fmtDate(isoDate) {
  if (!isoDate) return ''
  const d = new Date(isoDate)
  const pad = (n) => String(n).padStart(2, '0')
  return (
    `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ` +
    `${pad(d.getHours())}:${pad(d.getMinutes())}`
  )
}

function truncate(str, maxLen) {
  if (!str) return ''
  return str.length > maxLen ? str.slice(0, maxLen - 3) + '...' : str
}

function formatQuantity(quantity, unitType) {
  if (unitType === 'unit') {
    return `${Math.round(quantity)} un`
  }
  return `${quantity.toFixed(3)} ${unitType}`
}

function formatRif(raw) {
  if (!raw || raw.length < 10) return raw || ''
  const letter = raw.slice(0, 1)
  const digits = raw.slice(1, 9)
  const check = raw.slice(9)
  return `${letter}-${digits}-${check}`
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
  center: {
    textAlign: 'center',
    marginBottom: '4px'
  },
  divider: {
    borderTop: '1px dashed #000',
    margin: '6px 0'
  },
  itemRow: {
    display: 'flex',
    justifyContent: 'space-between',
    marginBottom: '2px'
  },
  itemLeft: {
    flex: 1,
    paddingRight: '4px',
    wordBreak: 'break-word'
  },
  itemRight: {
    flexShrink: 0,
    textAlign: 'right',
    minWidth: '60px'
  },
  summaryRow: {
    display: 'flex',
    justifyContent: 'space-between',
    marginBottom: '2px'
  },
  bold: {
    fontWeight: 'bold'
  },
  totalBig: {
    fontWeight: 'bold',
    fontSize: '15px'
  }
}

/**
 * Componente de ticket térmico.
 *
 * Props:
 *   sale     - { id, invoice_number?, total_usd, total_bs, exchange_rate, created_at,
 *               cashier_name, customer_name?, customer_tax_id?, customer_id_number?,
 *               is_credit?, credit_amount_usd? }
 *   items    - [{ product_name, quantity, price_usd, total_usd }]
 *   payments - [{ method, amount_usd, amount_bs, reference_code }]
 *   businessName - Nombre del negocio
 *   rif          - RIF del negocio (normalizado, sin guión)
 *   address      - Dirección del negocio (opcional)
 *   phone        - Teléfono del negocio (opcional)
 */
export default function ReceiptTemplate({ sale, items = [], payments = [], businessName = 'Reina POS', rif = 'J-000000000', address, phone }) {
  if (!sale) return null

  // Número de factura: secuencial numérico si existe, fallback a UUID truncado
  const invoiceNum = sale.invoice_number
    ? `FACT-${String(sale.invoice_number).padStart(6, '0')}`
    : `#${sale.id ? sale.id.slice(0, 8).toUpperCase() : '--------'}`

  const customerName = sale.customer_name || null
  const customerTaxId = sale.customer_tax_id || sale.customer_id_number || null

  return (
    <div id="receipt-print-area" style={styles.wrapper}>

      {/* ── Header ── */}
      <div style={styles.center}>
        <div style={{ ...styles.bold, fontSize: '14px' }}>{businessName}</div>
        <div>RIF: {formatRif(rif)}</div>
        {address && <div style={{ fontSize: '11px' }}>{address}</div>}
        {phone && <div style={{ fontSize: '11px' }}>Telf: {phone}</div>}
      </div>

      <div style={styles.divider} />

      <div style={styles.center}>
        <div>Factura: {invoiceNum}</div>
        <div>{fmtDate(sale.created_at)}</div>
        <div>Cajero: {sale.cashier_name || '---'}</div>
      </div>

      {/* ── Datos del cliente (si existe) ── */}
      {customerName && (
        <>
          <div style={styles.divider} />
          <div>
            <div style={{ ...styles.bold, marginBottom: '2px' }}>Cliente:</div>
            <div>{customerName}</div>
            {customerTaxId && <div style={{ color: '#555', fontSize: '11px' }}>{customerTaxId}</div>}
          </div>
        </>
      )}

      <div style={styles.divider} />

      {/* ── Ítems ── */}
      {items.map((item, i) => (
        <div key={i}>
          <div style={styles.itemRow}>
            <span style={styles.itemLeft}>{truncate(item.product_name, 22)}</span>
            <span style={styles.itemRight}>{fmtUsd(item.total_usd)}</span>
          </div>
          <div style={{ ...styles.itemRow, color: '#555', fontSize: '11px', marginBottom: '4px' }}>
            <span>{formatQuantity(item.quantity, item.unit_type)} x {fmtUsd(item.price_usd)}</span>
          </div>
        </div>
      ))}

      <div style={styles.divider} />

      {/* ── Totales ── */}
      <div style={{ ...styles.summaryRow, ...styles.bold }}>
        <span>TOTAL USD</span>
        <span style={styles.totalBig}>{fmtUsd(sale.total_usd)}</span>
      </div>
      <div style={styles.summaryRow}>
        <span>TOTAL Bs</span>
        <span style={styles.bold}>{fmtVes(sale.total_bs)}</span>
      </div>
      <div style={{ ...styles.summaryRow, color: '#555', fontSize: '11px' }}>
        <span>Tasa BCV</span>
        <span>{fmtVes(sale.exchange_rate)} / $1</span>
      </div>

      <div style={styles.divider} />

      {/* ── Pagos ── */}
      <div style={{ ...styles.bold, marginBottom: '3px' }}>Forma de Pago:</div>
      {payments.map((p, i) => (
        <div key={i}>
          <div style={styles.summaryRow}>
            <span>{PAYMENT_LABELS[p.method] || p.method}</span>
            <span>
              {p.amount_usd > 0 ? fmtUsd(p.amount_usd) : fmtVes(p.amount_bs)}
            </span>
          </div>
          {p.reference_code && (
            <div style={{ fontSize: '11px', color: '#555', marginBottom: '2px' }}>
              Ref: {p.reference_code}
            </div>
          )}
        </div>
      ))}

      {/* ── IGTF (si aplica) ── */}
      {payments.some(p => p.igtf_amount > 0) && (
        <div style={styles.divider} />
      )}
      {payments.filter(p => p.igtf_amount > 0).map((p, i) => (
        <div key={`igtf-${i}`} style={{ ...styles.summaryRow, color: '#c00', fontSize: '11px' }}>
          <span>IGTF (3%) s/{PAYMENT_LABELS[p.method] || p.method}</span>
          <span>{fmtUsd(p.igtf_amount)}</span>
        </div>
      ))}

      {/* ── Crédito (si aplica) ── */}
      {sale.is_credit === 1 && sale.credit_amount_usd > 0 && (
        <>
          <div style={styles.divider} />
          <div style={{ ...styles.summaryRow, color: '#c00' }}>
            <span style={styles.bold}>CRÉDITO PENDIENTE</span>
            <span style={styles.bold}>{fmtUsd(sale.credit_amount_usd)}</span>
          </div>
          <div style={{ fontSize: '11px', color: '#c00', marginBottom: '2px' }}>
            Monto cargado al saldo del cliente
          </div>
        </>
      )}

      <div style={styles.divider} />

      {/* ── Footer ── */}
      <div style={{ ...styles.center, marginTop: '4px' }}>
        <div style={styles.bold}>¡Gracias por su compra!</div>
        <div style={{ fontSize: '10px', color: '#888', marginTop: '4px' }}>
          Factura Simplificada — Contribuyente Formal
        </div>
        <div style={{ fontSize: '10px', color: '#888' }}>
          {businessName} RIF: {formatRif(rif)}
        </div>
        <div style={{ fontSize: '10px', color: '#888', marginTop: '2px' }}>
          Conserve su ticket
        </div>
      </div>

    </div>
  )
}