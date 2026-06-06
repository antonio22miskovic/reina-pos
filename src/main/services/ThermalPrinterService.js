import { Socket } from 'net'
import iconv from 'iconv-lite'

const CONNECT_TIMEOUT = 5000

const CMD = {
  INIT:        Buffer.from([0x1B, 0x40]),
  CENTER:      Buffer.from([0x1B, 0x61, 0x01]),
  LEFT:        Buffer.from([0x1B, 0x61, 0x00]),
  BOLD_ON:     Buffer.from([0x1B, 0x45, 0x01]),
  BOLD_OFF:    Buffer.from([0x1B, 0x45, 0x00]),
  DOUBLE_ON:   Buffer.from([0x1D, 0x21, 0x11]),
  NORMAL_SIZE: Buffer.from([0x1D, 0x21, 0x00]),
  CUT:         Buffer.from([0x1D, 0x56, 0x00]),
  FEED_3:      Buffer.from([0x1B, 0x64, 0x03]),
  LF:          Buffer.from([0x0A]),
}

const LINE_W = 42
const PAYMENT_LABELS = {
  CASH_USD: 'Efectivo USD',
  CASH_BS: 'Efectivo Bs',
  PAGO_MOVIL: 'Pago Movil',
  ZELLE: 'Zelle',
  CARD: 'Punto de Venta',
  CASHEA: 'Cashea'
}

function enc(text) {
  return iconv.encode(String(text ?? ''), 'CP850')
}

function ln(text) {
  return Buffer.concat([enc(text || ''), CMD.LF])
}

function sep(char) {
  return ln((char || '-').repeat(LINE_W))
}

function center(text) {
  const t = String(text ?? '')
  const pad = Math.max(0, Math.floor((LINE_W - t.length) / 2))
  return ln(' '.repeat(pad) + t)
}

function fmtUsd(v) {
  return `$${(Math.round(Number(v) * 100) / 100).toFixed(2)}`
}

function fmtVes(v) {
  return `Bs ${(Math.round(Number(v) * 100) / 100).toFixed(2)}`
}

function fmtDate(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  const p = (n) => String(n).padStart(2, '0')
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`
}

function fmtQty(qty, unitType) {
  if (unitType === 'unit') return `${Math.round(qty)} un`
  return `${Number(qty).toFixed(3)} ${unitType}`
}

function formatRif(raw) {
  if (!raw || raw.length < 10) return raw || ''
  return `${raw.slice(0, 1)}-${raw.slice(1, 9)}-${raw.slice(9)}`
}

function rightVal(label, value) {
  const l = String(label ?? '')
  const v = String(value ?? '')
  const avail = LINE_W - 1
  if (l.length + v.length >= avail) {
    return ln(`${l} ${v}`)
  }
  const spaces = avail - l.length - v.length
  return ln(l + ' '.repeat(spaces) + v)
}

function itemLine(name, price) {
  const maxName = LINE_W - 14
  const n = name.length > maxName ? name.slice(0, maxName - 3) + '...' : name
  const pad = Math.max(1, LINE_W - n.length - price.length)
  return ln(n + ' '.repeat(pad) + price)
}

function buildReceipt(sale, items, payments, business) {
  const buf = []
  buf.push(CMD.INIT)
  buf.push(CMD.CENTER)

  const bizName = business?.business_name || 'Nexa POS'
  const rifRaw = business?.rif || 'J000000000'
  buf.push(ln(bizName))
  buf.push(ln(`RIF: ${formatRif(rifRaw)}`))
  if (business?.business_address) buf.push(ln(business.business_address))
  if (business?.business_phone) buf.push(ln(`Telf: ${business.business_phone}`))
  buf.push(sep())

  const invNum = sale.invoice_number
    ? `FACT-${String(sale.invoice_number).padStart(6, '0')}`
    : `#${(sale.id || '').slice(0, 8).toUpperCase()}`
  buf.push(ln(`Factura: ${invNum}`))
  buf.push(ln(fmtDate(sale.created_at)))
  buf.push(ln(`Cajero: ${sale.cashier_name || '---'}`))

  const customerName = sale.customer_name || null
  const customerTax = sale.customer_tax_id || sale.customer_id_number || null
  if (customerName) {
    buf.push(sep())
    buf.push(CMD.BOLD_ON)
    buf.push(ln('Cliente:'))
    buf.push(CMD.BOLD_OFF)
    buf.push(ln(customerName))
    if (customerTax) buf.push(ln(customerTax))
  }

  buf.push(sep())

  for (const item of items) {
    buf.push(itemLine(item.product_name, fmtUsd(item.total_usd)))
    buf.push(ln(`  ${fmtQty(item.quantity, item.unit_type)} x ${fmtUsd(item.price_usd)}`))
  }

  buf.push(sep())
  buf.push(CMD.DOUBLE_ON)
  buf.push(rightVal('TOTAL USD', fmtUsd(sale.total_usd)))
  buf.push(CMD.NORMAL_SIZE)
  buf.push(rightVal('TOTAL Bs', fmtVes(sale.total_bs)))
  buf.push(rightVal('Tasa BCV', `${fmtVes(sale.exchange_rate)} / $1`))

  buf.push(sep())
  buf.push(CMD.BOLD_ON)
  buf.push(ln('Forma de Pago:'))
  buf.push(CMD.BOLD_OFF)
  for (const p of payments) {
    const label = PAYMENT_LABELS[p.method] || p.method
    const amount = p.amount_usd > 0 ? fmtUsd(p.amount_usd) : fmtVes(p.amount_bs)
    buf.push(rightVal(label, amount))
    if (p.reference_code) buf.push(ln(`  Ref: ${p.reference_code}`))
  }

  if (sale.is_credit === 1 && sale.credit_amount_usd > 0) {
    buf.push(sep())
    buf.push(CMD.BOLD_ON)
    buf.push(rightVal('CREDITO PENDIENTE', fmtUsd(sale.credit_amount_usd)))
    buf.push(CMD.BOLD_OFF)
    buf.push(ln('  Monto cargado al saldo del cliente'))
  }

  buf.push(sep())
  buf.push(CMD.CENTER)
  buf.push(ln('¡Gracias por su compra!'))
  buf.push(ln('Factura Simplificada'))
  buf.push(ln(`${bizName} RIF: ${formatRif(rifRaw)}`))
  buf.push(ln('Conserve su ticket'))

  buf.push(CMD.FEED_3)
  buf.push(CMD.CUT)

  return Buffer.concat(buf)
}

class ThermalPrinterService {
  async print(sale, items, payments, business, ip, port) {
    const data = buildReceipt(sale, items, payments, business)
    await this._send(data, ip, port)
  }

  async test(ip, port, business) {
    const bizName = business?.business_name || 'Nexa POS'
  const rifRaw = business?.rif || 'J000000000'
    const buf = []
    buf.push(CMD.INIT)
    buf.push(CMD.CENTER)
    buf.push(CMD.DOUBLE_ON)
    buf.push(ln('PRUEBA DE IMPRESION'))
    buf.push(CMD.NORMAL_SIZE)
    buf.push(sep())
    buf.push(ln(bizName))
    buf.push(ln(`RIF: ${formatRif(rifRaw)}`))
    buf.push(sep())
    buf.push(ln('Si lee este mensaje, la'))
    buf.push(ln('impresora funciona'))
    buf.push(ln('correctamente con Nexa POS.'))
    buf.push(sep())
    buf.push(ln(fmtDate(new Date().toISOString())))
    buf.push(CMD.FEED_3)
    buf.push(CMD.CUT)
    return this._send(Buffer.concat(buf), ip, port)
  }

  _send(data, ip, port) {
    return new Promise((resolve, reject) => {
      const socket = new Socket()
      const timeout = setTimeout(() => {
        socket.destroy()
        reject(new Error(`Timeout: no se pudo conectar a ${ip}:${port} en ${CONNECT_TIMEOUT}ms`))
      }, CONNECT_TIMEOUT)

      socket.connect(port, ip, () => {
        clearTimeout(timeout)
        socket.write(data, (err) => {
          if (err) {
            socket.destroy()
            return reject(new Error(`Error al enviar datos: ${err.message}`))
          }
          socket.destroy()
          resolve()
        })
      })

      socket.on('error', (err) => {
        clearTimeout(timeout)
        reject(new Error(`No se pudo conectar a la impresora (${ip}:${port}): ${err.message}`))
      })
    })
  }
}

export const thermalPrinter = new ThermalPrinterService()
export { buildReceipt }
