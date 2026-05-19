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
  CASHEA: 'Cashea'
}

/**
 * Formatea un número como moneda USD.
 * @param {number} amount
 * @returns {string}
 */
function fmtUsd(amount) {
  return `$${(Math.round(amount * 100) / 100).toFixed(2)}`
}

/**
 * Formatea un número como moneda VES (Bs).
 * @param {number} amount
 * @returns {string}
 */
function fmtVes(amount) {
  return `Bs ${(Math.round(amount * 100) / 100).toFixed(2)}`
}

/**
 * Formatea una fecha ISO a formato legible venezolano.
 * @param {string} isoDate
 * @returns {string}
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

/**
 * Trunca un string a maxLen caracteres añadiendo '...' si es necesario.
 * @param {string} str
 * @param {number} maxLen
 * @returns {string}
 */
function truncate(str, maxLen) {
  if (!str) return ''
  return str.length > maxLen ? str.slice(0, maxLen - 3) + '...' : str
}

/**
 * Task 30: Formatea la cantidad según el unit_type para el ticket
 * @param {number} quantity
 * @param {string} unitType - 'unit', 'kg', o 'lt'
 * @returns {string}
 */
function formatQuantity(quantity, unitType) {
  if (unitType === 'unit') {
    return `${Math.round(quantity)} un`
  }
  // Para kg o lt, mostrar 3 decimales
  return `${quantity.toFixed(3)} ${unitType}`
}

// ─── Estilos inline para impresión térmica 80mm ───────────────────────────────

const styles = {
  // Contenedor principal del ticket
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
  // Sección centrada (header y footer)
  center: {
    textAlign: 'center',
    marginBottom: '4px'
  },
  // Línea divisoria de guiones
  divider: {
    borderTop: '1px dashed #000',
    margin: '6px 0'
  },
  // Fila de ítem: nombre a la izquierda, precio a la derecha
  itemRow: {
    display: 'flex',
    justifyContent: 'space-between',
    marginBottom: '2px'
  },
  // Columna izquierda del ítem (nombre + cantidad)
  itemLeft: {
    flex: 1,
    paddingRight: '4px',
    wordBreak: 'break-word'
  },
  // Columna derecha del ítem (subtotal)
  itemRight: {
    flexShrink: 0,
    textAlign: 'right',
    minWidth: '60px'
  },
  // Fila de total/pago: label izquierda, valor derecha
  summaryRow: {
    display: 'flex',
    justifyContent: 'space-between',
    marginBottom: '2px'
  },
  // Texto en negrita para totales
  bold: {
    fontWeight: 'bold'
  },
  // Texto grande para el total principal
  totalBig: {
    fontWeight: 'bold',
    fontSize: '15px'
  }
}

/**
 * Componente de ticket térmico.
 *
 * Props:
 *   sale     - { id, total_usd, total_bs, exchange_rate, created_at, cashier_name,
 *               customer_name?, customer_tax_id?, is_credit?, credit_amount_usd? }
 *   items    - [{ product_name, quantity, price_usd, total_usd }]
 *   payments - [{ method, amount_usd, amount_bs, reference_code }]
 *   businessName - Nombre del negocio (del store o config)
 *   rif          - RIF del negocio
 */
export default function ReceiptTemplate({ sale, items = [], payments = [], businessName = 'Nexa POS', rif = 'J-000000000' }) {
  if (!sale) return null

  // Número de factura corto: primeros 8 chars del UUID
  const invoiceNum = sale.id ? sale.id.slice(0, 8).toUpperCase() : '--------'

  // Nombre del cliente para mostrar en el ticket
  const customerName = sale.customer_name || null
  const customerTaxId = sale.customer_tax_id || sale.customer_id_number || null

  return (
    // El id "receipt-print-area" es el target del @media print en main.css
    <div id="receipt-print-area" style={styles.wrapper}>

      {/* ── Header ── */}
      <div style={styles.center}>
        <div style={{ ...styles.bold, fontSize: '14px' }}>{businessName}</div>
        <div>RIF: {rif}</div>
        <div>{fmtDate(sale.created_at)}</div>
        <div>Factura: #{invoiceNum}</div>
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
          {/* Línea 1: nombre del producto */}
          <div style={styles.itemRow}>
            <span style={styles.itemLeft}>{truncate(item.product_name, 22)}</span>
            <span style={styles.itemRight}>{fmtUsd(item.total_usd)}</span>
          </div>
          {/* Línea 2: cantidad × precio unitario - Task 30: formatear según unit_type */}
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
          {/* Referencia de pago si existe (Pago Móvil / POS) */}
          {p.reference_code && (
            <div style={{ fontSize: '11px', color: '#555', marginBottom: '2px' }}>
              Ref: {p.reference_code}
            </div>
          )}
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
        <div style={{ fontSize: '11px', color: '#555', marginTop: '2px' }}>
          Conserve su ticket
        </div>
      </div>

    </div>
  )
}