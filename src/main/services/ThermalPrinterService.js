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
  FEED_3:      Buffer.from([0x1B, 0x64, 0x03]),
  LF:          Buffer.from([0x0A])
}

/** GS H n â€” posiciÃ³n de texto legible en cÃ³digo de barras (0=ninguno, 1=arriba, 2=abajo, 3=ambos) */
function barcodeTextPosition(n) {
  return Buffer.from([0x1D, 0x48, n])
}

/** GS h n â€” altura del cÃ³digo de barras en dots */
function barcodeHeight(n) {
  return Buffer.from([0x1D, 0x68, n])
}

/** GS w n â€” ancho de mÃ³dulo del cÃ³digo de barras (2-6) */
function barcodeWidth(n) {
  return Buffer.from([0x1D, 0x77, n])
}

/**
 * GS k m n d1...dn â€” imprime cÃ³digo de barras.
 * m = 73 para Code 128.
 */
function barcodeCode128(data) {
  const buf = [0x1D, 0x6B, 0x49, data.length]
  for (let i = 0; i < data.length; i++) {
    buf.push(data.charCodeAt(i))
  }
  return Buffer.from(buf)
}

function cutCmd(type) {
  if (type === 'partial') return Buffer.from([0x1D, 0x56, 0x01])
  if (type === 'none') return null
  return Buffer.from([0x1D, 0x56, 0x00])
}

const PAYMENT_LABELS = {
  CASH_USD: 'Efectivo USD',
  CASH_BS: 'Efectivo Bs',
  PAGO_MOVIL: 'Pago Movil',
  ZELLE: 'Zelle',
  CARD: 'Punto de Venta',
  CASHEA: 'Cashea',
  CRYPTO: 'USDT / Crypto'
}

function createHelpers(opts) {
  const lineW = (opts && opts.paperWidth) || 42
  const encoding = (opts && opts.encoding) || 'CP850'

  function enc(text) {
    return iconv.encode(String(text ?? ''), encoding)
  }

  function ln(text) {
    return Buffer.concat([enc(text || ''), CMD.LF])
  }

  function sep(char) {
    return ln((char || '-').repeat(lineW))
  }

  function center(text) {
    const t = String(text ?? '')
    const pad = Math.max(0, Math.floor((lineW - t.length) / 2))
    return ln(' '.repeat(pad) + t)
  }

  function rightVal(label, value) {
    const l = String(label ?? '')
    const v = String(value ?? '')
    const avail = lineW - 1
    if (l.length + v.length >= avail) {
      return ln(`${l} ${v}`)
    }
    const spaces = avail - l.length - v.length
    return ln(l + ' '.repeat(spaces) + v)
  }

  function itemLine(name, price) {
    const maxName = lineW - 14
    const n = name.length > maxName ? name.slice(0, maxName - 3) + '...' : name
    const pad = Math.max(1, lineW - n.length - price.length)
    return ln(n + ' '.repeat(pad) + price)
  }

  return { enc, ln, sep, center, rightVal, itemLine, lineW }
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

function buildReceiptWith(sale, items, payments, business, opts) {
  const H = createHelpers(opts)
  const buf = []
  buf.push(CMD.INIT)
  buf.push(CMD.CENTER)

  const bizName = business?.business_name || 'Reina POS'
  const rifRaw = business?.rif || 'J000000000'
  buf.push(H.ln(bizName))
  buf.push(H.ln(`RIF: ${formatRif(rifRaw)}`))
  if (business?.business_address) buf.push(H.ln(business.business_address))
  if (business?.business_phone) buf.push(H.ln(`Telf: ${business.business_phone}`))
  buf.push(H.sep())

  const invNum = sale.invoice_number
    ? `FACT-${String(sale.invoice_number).padStart(6, '0')}`
    : `#${(sale.id || '').slice(0, 8).toUpperCase()}`
  buf.push(H.ln(`Factura: ${invNum}`))
  buf.push(H.ln(fmtDate(sale.created_at)))
  buf.push(H.ln(`Cajero: ${sale.cashier_name || '---'}`))

  const customerName = sale.customer_name || null
  const customerTax = sale.customer_tax_id || sale.customer_id_number || null
  if (customerName) {
    buf.push(H.sep())
    buf.push(CMD.BOLD_ON)
    buf.push(H.ln('Cliente:'))
    buf.push(CMD.BOLD_OFF)
    buf.push(H.ln(customerName))
    if (customerTax) buf.push(H.ln(customerTax))
  }

  buf.push(H.sep())

  for (const item of items) {
    buf.push(H.itemLine(item.product_name, fmtUsd(item.total_usd)))
    buf.push(H.ln(`  ${fmtQty(item.quantity, item.unit_type)} x ${fmtUsd(item.price_usd)}`))
  }

  buf.push(H.sep())
  buf.push(CMD.DOUBLE_ON)
  buf.push(H.rightVal('TOTAL USD', fmtUsd(sale.total_usd)))
  buf.push(CMD.NORMAL_SIZE)
  buf.push(H.rightVal('TOTAL Bs', fmtVes(sale.total_bs)))
  buf.push(H.rightVal('Tasa BCV', `${fmtVes(sale.exchange_rate)} / $1`))

  buf.push(H.sep())
  buf.push(CMD.BOLD_ON)
  buf.push(H.ln('Forma de Pago:'))
  buf.push(CMD.BOLD_OFF)
  for (const p of payments) {
    const label = PAYMENT_LABELS[p.method] || p.method
    const amount = p.amount_usd > 0 ? fmtUsd(p.amount_usd) : fmtVes(p.amount_bs)
    buf.push(H.rightVal(label, amount))
    if (p.reference_code) buf.push(H.ln(`  Ref: ${p.reference_code}`))
  }

  if (sale.is_credit === 1 && sale.credit_amount_usd > 0) {
    buf.push(H.sep())
    buf.push(CMD.BOLD_ON)
    buf.push(H.rightVal('CREDITO PENDIENTE', fmtUsd(sale.credit_amount_usd)))
    buf.push(CMD.BOLD_OFF)
    buf.push(H.ln('  Monto cargado al saldo del cliente'))
  }

  buf.push(H.sep())
  buf.push(CMD.CENTER)
  buf.push(H.ln('Â¡Gracias por su compra!'))
  buf.push(H.ln('Factura Simplificada'))
  buf.push(H.ln(`${bizName} RIF: ${formatRif(rifRaw)}`))
  buf.push(H.ln('Conserve su ticket'))

  buf.push(CMD.FEED_3)
  const cut = cutCmd((opts && opts.cutType) || 'standard')
  if (cut) buf.push(cut)

  return Buffer.concat(buf)
}

function buildReceipt(sale, items, payments, business) {
  return buildReceiptWith(sale, items, payments, business, {})
}

function buildTestReceiptWith(business, opts) {
  const H = createHelpers(opts)
  const bizName = business?.business_name || 'Reina POS'
  const rifRaw = business?.rif || 'J000000000'
  const buf = []
  buf.push(CMD.INIT)
  buf.push(CMD.CENTER)
  buf.push(CMD.DOUBLE_ON)
  buf.push(H.ln('PRUEBA DE IMPRESION'))
  buf.push(CMD.NORMAL_SIZE)
  buf.push(H.sep())
  buf.push(H.ln(bizName))
  buf.push(H.ln(`RIF: ${formatRif(rifRaw)}`))
  buf.push(H.sep())
  buf.push(H.ln('Si lee este mensaje, la'))
  buf.push(H.ln('impresora funciona'))
  buf.push(H.ln('correctamente con Reina POS.'))
  buf.push(H.sep())
  buf.push(H.ln(fmtDate(new Date().toISOString())))
  buf.push(CMD.FEED_3)
  const cut = cutCmd((opts && opts.cutType) || 'standard')
  if (cut) buf.push(cut)
  return Buffer.concat(buf)
}

class ThermalPrinterService {
  async print(sale, items, payments, business, ip, port, opts) {
    const data = buildReceiptWith(sale, items, payments, business, opts || {})
    await this._send(data, ip, port)
  }

  async printVoidBarcode(voidCode, ip, port, opts) {
    const H = createHelpers(opts)
    const buf = []
    buf.push(CMD.INIT)
    buf.push(CMD.CENTER)
    buf.push(H.ln('CÃ³digo de AutorizaciÃ³n'))
    buf.push(H.sep())
    buf.push(H.ln(`  ${voidCode}  `))
    buf.push(barcodeHeight(60))
    buf.push(barcodeWidth(3))
    buf.push(barcodeTextPosition(2))
    buf.push(barcodeCode128(voidCode))
    buf.push(CMD.FEED_3)
    const cut = cutCmd((opts && opts.cutType) || 'standard')
    if (cut) buf.push(cut)
    await this._send(Buffer.concat(buf), ip, port)
  }

  async test(ip, port, business, opts) {
    const data = buildTestReceiptWith(business, opts || {})
    await this._send(data, ip, port)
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
export { buildReceipt, buildReceiptWith, createHelpers }
