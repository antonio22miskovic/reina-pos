import { useState, useEffect } from 'react'
import { formatUSD, formatVES } from '../../utils/currency'
import {
  calculatePaymentSummary,
  buildPaymentsArray,
  usdToVes,
  vesToUsd,
  parseVES,
  formatVESInput,
  floatToVESString
} from '../../utils/paymentCalculator'
import ZelleIcon from '../ui/ZelleIcon'
import UsdtIcon from '../ui/UsdtIcon'

const PAYMENT_METHOD_LABELS = {
  CASH_USD: 'Efectivo USD',
  CASH_BS: 'Efectivo Bs',
  PAGO_MOVIL: 'Pago Móvil',
  ZELLE: 'Zelle',
  CARD: 'Punto de Venta',
  CASHEA: 'Cashea',
  CRYPTO: 'USDT / Crypto'
}

export default function CreditPaymentModal({ customer, userId, onClose, onSuccess }) {
  const [creditData, setCreditData] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [expandedSale, setExpandedSale] = useState(null)

  const [inputs, setInputs] = useState({
    cashUsd: '',
    cashVes: '',
    pagoMovilVes: '',
    posVes: '',
    zelleUsd: '',
    cryptoUsd: '',
    pagoMovilRef: '',
    posRef: '',
    cryptoRef: ''
  })
  const [isProcessing, setIsProcessing] = useState(false)
  const [payError, setPayError] = useState(null)

  // Obtiene la tasa de cambio del store o la usa desde el exchangeRate en inputs
  const [exchangeRate, setExchangeRate] = useState(0)

  useEffect(() => {
    async function load() {
      setIsLoading(true)
      setLoadError(null)
      try {
        const [detailRes, rateRes] = await Promise.all([
          window.api.getCreditDetail({ customerId: customer.id }),
          window.api.getCurrentRate()
        ])
        if (!detailRes.success) {
          setLoadError(detailRes.error || 'Error al cargar datos de crédito.')
          return
        }
        setCreditData(detailRes.data)
        if (rateRes.success && rateRes.data.rate > 0) {
          setExchangeRate(rateRes.data.rate)
        }
      } catch (e) {
        setLoadError(e.message)
      } finally {
        setIsLoading(false)
      }
    }
    load()
  }, [customer.id])

  const balance = creditData?.customer?.balance ?? 0

  const numericInputs = {
    cashUsd: parseFloat(inputs.cashUsd) || 0,
    cashVes: parseVES(inputs.cashVes),
    pagoMovilVes: parseVES(inputs.pagoMovilVes),
    posVes: parseVES(inputs.posVes),
    zelleUsd: parseFloat(inputs.zelleUsd) || 0,
    cryptoUsd: parseFloat(inputs.cryptoUsd) || 0,
    pagoMovilRef: inputs.pagoMovilRef,
    posRef: inputs.posRef,
    cryptoRef: inputs.cryptoRef
  }

  const summary = calculatePaymentSummary(numericInputs, balance, exchangeRate)
  const faltaUsd = summary.differenceUsd < 0 ? Math.round(Math.abs(summary.differenceUsd) * 100) / 100 : 0
  const faltaVes = faltaUsd > 0 ? Math.round(usdToVes(faltaUsd, exchangeRate) * 100) / 100 : 0

  function handleChange(field, value) {
    setPayError(null)
    setInputs((prev) => ({ ...prev, [field]: value }))
  }

  function handleVESChange(field, raw) {
    setPayError(null)
    setInputs((prev) => ({ ...prev, [field]: formatVESInput(raw) }))
  }

  function handleAutoFill(field, isVES) {
    if (faltaUsd <= 0) return
    setPayError(null)
    if (isVES) {
      setInputs((prev) => ({ ...prev, [field]: floatToVESString(faltaVes) }))
    } else {
      setInputs((prev) => ({ ...prev, [field]: faltaUsd.toFixed(2) }))
    }
  }

  const canPay = summary.totalPaidUsd > 0 && summary.totalPaidUsd <= balance

  async function handleConfirm() {
    if (!canPay || isProcessing) return
    setIsProcessing(true)
    setPayError(null)

    try {
      const payments = buildPaymentsArray(numericInputs, exchangeRate)
      const res = await window.api.payCredit({
        customerId: customer.id,
        userId,
        exchangeRate,
        payments
      })
      if (!res.success) {
        setPayError(res.error || 'Error al registrar el abono.')
        setIsProcessing(false)
        return
      }
      onSuccess(res.data)
    } catch (e) {
      setPayError(e.message)
      setIsProcessing(false)
    }
  }

  const amountDue = summary.differenceUsd < 0 ? Math.abs(summary.differenceUsd) : 0
  const amountDueVes = amountDue > 0 ? usdToVes(amountDue, exchangeRate) : 0

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-2xl flex flex-col shadow-2xl max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-5 border-b border-slate-700 flex items-center justify-between">
          <div>
            <p className="text-white font-bold text-lg">Gestión de Crédito</p>
            <p className="text-slate-400 text-sm mt-0.5">
              {customer.name} — {customer.tax_id || customer.identification_number}
            </p>
          </div>
          <button onClick={onClose} className="text-slate-500 hover:text-white text-lg leading-none">✕</button>
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center py-20">
            <span className="w-7 h-7 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : loadError ? (
          <div className="p-6 text-red-400 text-sm">{loadError}</div>
        ) : (
          <div className="overflow-y-auto flex-1 p-6 flex flex-col gap-6">
            {/* Saldo pendiente */}
            <div className={`rounded-xl px-5 py-4 border ${
              balance > 0
                ? 'bg-red-950/40 border-red-800/50'
                : 'bg-emerald-950/40 border-emerald-800/50'
            }`}>
              <div className="flex items-center justify-between">
                <span className="text-slate-400 text-sm font-medium">
                  {balance > 0 ? 'Saldo Pendiente' : 'Sin Deuda'}
                </span>
                <span className={`font-mono font-bold text-2xl ${
                  balance > 0 ? 'text-red-300' : 'text-emerald-300'
                }`}>
                  {balance > 0 ? formatUSD(balance) : '✓ Al día'}
                </span>
              </div>
            </div>

            {/* Sección 1: Compras a Crédito */}
            <div>
              <p className="text-slate-400 text-xs uppercase tracking-wider font-semibold mb-3">
                Compras a Crédito
              </p>
              {creditData?.creditSales?.length === 0 ? (
                <p className="text-slate-600 text-sm text-center py-4">Sin compras a crédito registradas.</p>
              ) : (
                <div className="flex flex-col gap-2">
                  {creditData?.creditSales?.map((sale) => (
                    <div key={sale.sale_id} className="bg-slate-800/40 border border-slate-700/60 rounded-xl overflow-hidden">
                      <button
                        onClick={() => setExpandedSale(expandedSale === sale.sale_id ? null : sale.sale_id)}
                        className="w-full flex items-center justify-between px-4 py-3 hover:bg-slate-700/30 transition-colors text-left"
                      >
                        <div className="flex items-center gap-3">
                          <span className="text-slate-500 text-xs">{expandedSale === sale.sale_id ? '▼' : '▶'}</span>
                          <span className="text-slate-400 text-xs font-mono">
                            {new Date(sale.created_at).toLocaleDateString('es-VE')}
                          </span>
                          <span className="text-slate-500 text-xs font-mono">
                            #{sale.sale_id.slice(0, 8).toUpperCase()}
                          </span>
                        </div>
                        <div className="flex items-center gap-4">
                          <span className="text-slate-400 text-xs">Total: {formatUSD(sale.total_usd)}</span>
                          <span className="text-red-400 font-mono text-sm font-semibold">
                            {formatUSD(sale.credit_amount_usd)}
                          </span>
                        </div>
                      </button>
                      {expandedSale === sale.sale_id && (
                        <div className="px-4 pb-3 pt-1 border-t border-slate-700/40">
                          <table className="w-full text-xs">
                            <thead>
                              <tr className="text-slate-500 uppercase tracking-wider">
                                <th className="text-left py-1.5 pr-3">Producto</th>
                                <th className="text-right py-1.5 px-3">Cant.</th>
                                <th className="text-right py-1.5 px-3">Precio</th>
                                <th className="text-right py-1.5 pl-3">Total</th>
                              </tr>
                            </thead>
                            <tbody>
                              {sale.items?.map((item, i) => (
                                <tr key={i} className="border-t border-slate-700/20">
                                  <td className="py-1.5 pr-3 text-slate-300">{item.product_name}</td>
                                  <td className="py-1.5 px-3 text-right text-slate-400 font-mono">{item.quantity}</td>
                                  <td className="py-1.5 px-3 text-right text-slate-400 font-mono">{formatUSD(item.price_usd)}</td>
                                  <td className="py-1.5 pl-3 text-right text-white font-mono font-semibold">{formatUSD(item.total_usd)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Sección 2: Historial de Abonos */}
            <div>
              <p className="text-slate-400 text-xs uppercase tracking-wider font-semibold mb-3">
                Historial de Abonos
              </p>
              {creditData?.payments?.length === 0 ? (
                <p className="text-slate-600 text-sm text-center py-4">Sin abonos registrados.</p>
              ) : (
                <div className="bg-slate-800/40 border border-slate-700/60 rounded-xl overflow-hidden">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-slate-500 uppercase tracking-wider border-b border-slate-700/60">
                        <th className="text-left px-4 py-2.5">Fecha</th>
                        <th className="text-left px-4 py-2.5">Método</th>
                        <th className="text-right px-4 py-2.5">USD</th>
                        <th className="text-right px-4 py-2.5">Bs</th>
                        <th className="text-left px-4 py-2.5">Ref.</th>
                        <th className="text-left px-4 py-2.5">Cajero</th>
                      </tr>
                    </thead>
                    <tbody>
                      {creditData?.payments?.map((p) => (
                        <tr key={p.id} className="border-b border-slate-700/30 hover:bg-slate-700/20">
                          <td className="px-4 py-2.5 text-slate-400 font-mono whitespace-nowrap">
                            {new Date(p.created_at).toLocaleDateString('es-VE')}
                          </td>
                          <td className="px-4 py-2.5 text-slate-300">
                            {PAYMENT_METHOD_LABELS[p.payment_method] || p.payment_method}
                          </td>
                          <td className="px-4 py-2.5 text-right text-white font-mono">{formatUSD(p.amount_usd)}</td>
                          <td className="px-4 py-2.5 text-right text-slate-400 font-mono">
                            {p.amount_bs > 0 ? formatVES(p.amount_bs) : '—'}
                          </td>
                          <td className="px-4 py-2.5 text-slate-500 font-mono">{p.reference_code || '—'}</td>
                          <td className="px-4 py-2.5 text-slate-500">{p.cashier_name || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Sección 3: Nuevo Abono */}
            {balance > 0 && (
              <div>
                <p className="text-slate-400 text-xs uppercase tracking-wider font-semibold mb-3">
                  Nuevo Abono
                </p>
                <div className="bg-slate-800/40 border border-slate-700/60 rounded-xl p-4 flex flex-col gap-4">
                  {exchangeRate > 0 && (
                    <p className="text-slate-500 text-xs font-mono">
                      Tasa: {formatVES(exchangeRate)} / $1
                    </p>
                  )}

                  <PaymentRow
                    label="Efectivo USD" icon="💵" currency="USD"
                    value={inputs.cashUsd}
                    onChange={(v) => handleChange('cashUsd', v)}
                    faltaUsd={faltaUsd} faltaVes={faltaVes}
                    onAutoFill={() => handleAutoFill('cashUsd', false)}
                    exchangeRate={exchangeRate}
                  />

                  <PaymentRow
                    label="Zelle" icon={<ZelleIcon className="w-5 h-5" />} currency="USD"
                    value={inputs.zelleUsd}
                    onChange={(v) => handleChange('zelleUsd', v)}
                    faltaUsd={faltaUsd} faltaVes={faltaVes}
                    onAutoFill={() => handleAutoFill('zelleUsd', false)}
                    exchangeRate={exchangeRate}
                  />

                  <PaymentRow
                    label="USDT / Crypto" icon={<UsdtIcon className="w-5 h-5" />} currency="USD"
                    value={inputs.cryptoUsd}
                    onChange={(v) => handleChange('cryptoUsd', v)}
                    faltaUsd={faltaUsd} faltaVes={faltaVes}
                    onAutoFill={() => handleAutoFill('cryptoUsd', false)}
                    exchangeRate={exchangeRate}
                  />

                  <PaymentRow
                    label="Efectivo Bs" icon="💴" currency="VES"
                    value={inputs.cashVes}
                    onChange={(v) => handleVESChange('cashVes', v)}
                    faltaUsd={faltaUsd} faltaVes={faltaVes}
                    onAutoFill={() => handleAutoFill('cashVes', true)}
                    exchangeRate={exchangeRate}
                  />

                  <PaymentRow
                    label="Pago Móvil" icon="📱" currency="VES"
                    value={inputs.pagoMovilVes}
                    onChange={(v) => handleVESChange('pagoMovilVes', v)}
                    faltaUsd={faltaUsd} faltaVes={faltaVes}
                    onAutoFill={() => handleAutoFill('pagoMovilVes', true)}
                    exchangeRate={exchangeRate}
                    refValue={inputs.pagoMovilRef}
                    onRefChange={(v) => handleChange('pagoMovilRef', v)}
                  />

                  <PaymentRow
                    label="Punto de Venta" icon="💳" currency="VES"
                    value={inputs.posVes}
                    onChange={(v) => handleVESChange('posVes', v)}
                    faltaUsd={faltaUsd} faltaVes={faltaVes}
                    onAutoFill={() => handleAutoFill('posVes', true)}
                    exchangeRate={exchangeRate}
                    refValue={inputs.posRef}
                    onRefChange={(v) => handleChange('posRef', v)}
                  />

                  {/* Resumen de pago */}
                  {summary.totalPaidUsd > 0 && (
                    <div className="border-t border-slate-700/60 pt-3 mt-2">
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-slate-400">Total Abonado</span>
                        <span className="text-white font-mono font-semibold">{formatUSD(summary.totalPaidUsd)}</span>
                      </div>
                    </div>
                  )}

                  {summary.differenceUsd < 0 && (
                    <div className="bg-red-950/40 border border-red-800/40 rounded-lg px-4 py-3 flex items-center justify-between">
                      <span className="text-red-400 text-sm font-medium">Falta por Pagar</span>
                      <div className="text-right">
                        <p className="text-red-300 font-mono font-bold">{formatUSD(amountDue)}</p>
                        <p className="text-red-400/70 font-mono text-xs">{formatVES(amountDueVes)}</p>
                      </div>
                    </div>
                  )}

                  {summary.isPaid && summary.totalPaidUsd > 0 && (
                    <div className="bg-emerald-950/40 border border-emerald-800/40 rounded-lg px-4 py-3 flex items-center justify-between">
                      <span className="text-emerald-400 text-sm font-medium">
                        {summary.changeUsd > 0 ? 'Pago Completo' : 'Pago Exacto ✓'}
                      </span>
                      {summary.changeUsd > 0 && (
                        <span className="text-amber-400 text-xs font-mono">Sobrante: {formatUSD(summary.changeUsd)}</span>
                      )}
                    </div>
                  )}

                  {payError && (
                    <p className="text-red-400 text-xs bg-red-950/40 border border-red-800/40 rounded-lg px-3 py-2">{payError}</p>
                  )}

                  {summary.totalPaidUsd > balance && (
                    <p className="text-amber-400 text-xs bg-amber-950/40 border border-amber-800/40 rounded-lg px-3 py-2">
                      El abono no puede exceder el saldo pendiente de {formatUSD(balance)}.
                    </p>
                  )}

                  <div className="flex gap-3 mt-1">
                    <button onClick={onClose} disabled={isProcessing}
                      className="flex-1 py-2.5 rounded-xl border border-slate-600 text-slate-300 hover:bg-slate-700 transition-colors text-sm disabled:opacity-40">
                      Cancelar
                    </button>
                    <button onClick={handleConfirm}
                      disabled={!canPay || isProcessing}
                      className="flex-[2] py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2">
                      {isProcessing ? (
                        <><span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /><span>Procesando...</span></>
                      ) : (
                        <span>Abonar {formatUSD(summary.totalPaidUsd)}</span>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function PaymentRow({
  label, icon, currency, value, onChange,
  refValue, onRefChange,
  faltaUsd, faltaVes, onAutoFill, exchangeRate
}) {
  const numVal = currency === 'VES' ? parseVES(value) : (parseFloat(value) || 0)
  const equivalent = currency === 'VES' && exchangeRate > 0 && numVal > 0
    ? formatUSD(vesToUsd(numVal, exchangeRate))
    : null

  const showAutoFill = faltaUsd > 0

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2">
        <div className="flex items-center gap-2 w-32 flex-shrink-0">
          <span className="text-base">{icon}</span>
          <span className="text-slate-300 text-sm">{label}</span>
        </div>

        <div className="flex-1 relative">
          <input
            type="text"
            inputMode="decimal"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={currency === 'VES' ? '0,00' : '0.00'}
            className="w-full bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 pl-8 pr-8
              text-white text-sm font-mono text-right focus:outline-none focus:ring-2
              focus:ring-emerald-500 transition-colors placeholder-slate-600"
          />
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 text-xs font-mono">
            {currency === 'VES' ? 'Bs' : '$'}
          </span>
          {showAutoFill && (
            <button
              type="button"
              onClick={onAutoFill}
              title={currency === 'VES' ? `Llenar ${formatVES(faltaVes)}` : `Llenar ${formatUSD(faltaUsd)}`}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded
                bg-amber-500/20 hover:bg-amber-500/40 text-amber-400
                text-xs flex items-center justify-center transition-colors"
            >
              ⚡
            </button>
          )}
        </div>

        <div className="w-16 text-right flex-shrink-0">
          {equivalent
            ? <span className="text-slate-500 text-xs font-mono">{equivalent}</span>
            : <span />
          }
        </div>
      </div>

      {onRefChange !== undefined && (
        <div className="ml-[8.5rem] flex-1">
          <input
            type="text"
            value={refValue}
            onChange={(e) => onRefChange(e.target.value)}
            placeholder="Ref. (opcional)"
            className="w-full bg-slate-800/60 border border-slate-700 rounded-lg px-3 py-1.5
              text-slate-300 text-xs focus:outline-none focus:ring-1 focus:ring-slate-500
              transition-colors placeholder-slate-600"
          />
        </div>
      )}
    </div>
  )
}
