import { useState, useEffect, useRef } from 'react'
import { useHotkeys } from 'react-hotkeys-hook'
import { formatUSD, formatVES } from '../../utils/currency'
import {
  calculatePaymentSummary,
  buildPaymentsArray,
  usdToVes,
  parseVES,
  formatVESInput,
  floatToVESString
} from '../../utils/paymentCalculator'
import ReceiptTemplate from './ReceiptTemplate'
import ZelleIcon from '../ui/ZelleIcon'
import CasheaIcon from '../ui/CasheaIcon'
import UsdtIcon from '../ui/UsdtIcon'

// ─── Componente principal ─────────────────────────────────────────────────────

/**
 * Modal de pago multimoneda del POS.
 * Flujo: inputs de pago → confirmar venta → mostrar ticket → imprimir/cerrar.
 *
 * Mejoras UX (Task 6B.1):
 *   - Mascara de moneda venezolana en inputs VES (formato 1.234,56)
 *   - Boton de auto-fill por metodo: asigna exactamente lo que falta
 *   - onFocus en Punto de Venta: auto-llena si el campo esta vacio
 */
export default function PaymentModal({
  subtotalUsd,
  subtotalVes,
  exchangeRate,
  shiftId,
  userId,
  customerId,
  cart,
  onSuccess,
  onClose
}) {
  // Estado de cada metodo de pago (VES se guarda como string formateado)
  const [inputs, setInputs] = useState({
    cashUsd: '',
    cashVes: '',
    pagoMovilVes: '',
    posVes: '',
    casheaVes: '',
    zelleUsd: '',
    cryptoUsd: '',
    pagoMovilRef: '',
    posRef: '',
    casheaRef: '',
    cryptoRef: ''
  })

  // Monto que el cliente pagará a crédito (solo si hay customerId)
  const [creditUsd, setCreditUsd] = useState(0)
  // APARTADO PRESERVADO - NO TOCAR: Toggle de crédito en métodos de pago
  const [isCreditEnabled, setIsCreditEnabled] = useState(false)

  const [isProcessing, setIsProcessing] = useState(false)
  const [saleError, setSaleError] = useState(null)
  const [receiptData, setReceiptData] = useState(null)

  const firstInputRef = useRef(null)

  const [businessInfo, setBusinessInfo] = useState(null)

  useEffect(() => {
    firstInputRef.current?.focus()
    window.api.getBusinessInfo().then((res) => {
      if (res.success) setBusinessInfo(res.data)
    })
  }, [])

  // Convierte los inputs a numeros para el calculo matematico
  // Los campos VES usan parseVES para manejar el formato venezolano
  const numericInputs = {
    cashUsd: parseFloat(inputs.cashUsd) || 0,
    cashVes: parseVES(inputs.cashVes),
    pagoMovilVes: parseVES(inputs.pagoMovilVes),
    posVes: parseVES(inputs.posVes),
    casheaVes: parseVES(inputs.casheaVes),
    zelleUsd: parseFloat(inputs.zelleUsd) || 0,
    cryptoUsd: parseFloat(inputs.cryptoUsd) || 0,
    pagoMovilRef: inputs.pagoMovilRef,
    posRef: inputs.posRef,
    casheaRef: inputs.casheaRef,
    cryptoRef: inputs.cryptoRef
  }

  // Resumen de pago calculado en tiempo real
  const summary = calculatePaymentSummary(numericInputs, subtotalUsd, exchangeRate)

  // Monto que falta por pagar (para los botones de auto-fill)
  const faltaUsd = summary.differenceUsd < 0 ? Math.round(Math.abs(summary.differenceUsd) * 100) / 100 : 0
  const faltaVes = faltaUsd > 0 ? Math.round(usdToVes(faltaUsd, exchangeRate) * 100) / 100 : 0

  // La venta está pagada si el summary lo dice O si el crédito cubre exactamente lo que falta
  const creditCoversRest = customerId && creditUsd > 0 && Math.round(creditUsd * 100) / 100 >= faltaUsd && faltaUsd > 0
  const isPaidWithCredit = summary.isPaid || creditCoversRest

  // Actualiza un campo de texto plano (USD, refs)
  function handleChange(field, value) {
    setSaleError(null)
    setInputs((prev) => ({ ...prev, [field]: value }))
  }

  // Actualiza un campo VES aplicando la mascara de formato venezolano
  function handleVESChange(field, raw) {
    setSaleError(null)
    setInputs((prev) => ({ ...prev, [field]: formatVESInput(raw) }))
  }

  // Auto-llena un campo con el monto exacto que falta
  function handleAutoFill(field, isVES) {
    if (faltaUsd <= 0) return
    setSaleError(null)
    if (isVES) {
      setInputs((prev) => ({ ...prev, [field]: floatToVESString(faltaVes) }))
    } else {
      setInputs((prev) => ({ ...prev, [field]: faltaUsd.toFixed(2) }))
    }
  }

  // onFocus en Punto de Venta: auto-llena si el campo esta vacio y hay saldo pendiente
  function handlePosFocus() {
    if (parseVES(inputs.posVes) === 0 && faltaVes > 0) {
      setInputs((prev) => ({ ...prev, posVes: floatToVESString(faltaVes) }))
    }
  }

  // Confirma la venta llamando al IPC
  async function handleConfirm() {
    if (!isPaidWithCredit || isProcessing) return
    setIsProcessing(true)
    setSaleError(null)

    try {
      const payments = buildPaymentsArray(numericInputs, exchangeRate)
      const items = cart.map((item) => ({
        productId: item.id,
        quantity: item.quantity,
        priceUsd: item.has_active_offer && item.final_price ? item.final_price : item.price_usd,
        unitType: item.unit_type || 'unit' // Task 30: Incluir unit_type para el ticket
      }))

      // Determina si hay monto a crédito (diferencia negativa cubierta por crédito)
      const effectiveCreditUsd = creditUsd > 0 ? Math.round(creditUsd * 100) / 100 : 0

      // Si toda la venta es a crédito (payments vacío), agrega un pago ficticio
      // de tipo CREDIT para que el backend no rechace el array vacío.
      // El backend lo filtra y solo registra el cargo al balance del cliente.
      const finalPayments = payments.length > 0
        ? payments
        : [{ method: 'CASH_USD', amountUsd: 0, amountVes: 0 }]

      const res = await window.api.processSale({
        items,
        payments: finalPayments,
        totalUsd: subtotalUsd,
        totalVes: subtotalVes,
        exchangeRate,
        userId,
        shiftId,
        customerId: customerId ?? null,
        isCredit: effectiveCreditUsd > 0,
        creditAmountUsd: effectiveCreditUsd
      })

      if (!res.success) {
        setSaleError(res.error || 'Error al procesar la venta.')
        setIsProcessing(false)
        return
      }

      // Carga los detalles para el ticket
      const detailsRes = await window.api.getSaleDetails({ saleId: res.data.saleId })
      if (detailsRes.success) {
        setReceiptData(detailsRes.data)
        // Intenta impresión térmica automática (fire-and-forget)
        window.api.printReceipt({ saleId: res.data.saleId }).catch(() => {})
      } else {
        onSuccess(res.data)
      }
      setIsProcessing(false)
    } catch {
      setSaleError('Error inesperado al procesar la venta.')
      setIsProcessing(false)
    }
  }

  function handleCloseReceipt() {
    onSuccess(receiptData?.sale ?? {})
  }

  useHotkeys('enter', (e) => { e.preventDefault(); if (!receiptData) handleConfirm() }, { enableOnFormTags: false })
  useHotkeys('escape', (e) => {
    e.preventDefault()
    if (receiptData) handleCloseReceipt()
    else if (!isProcessing) onClose()
  }, { enableOnFormTags: true })

  const amountDue = summary.differenceUsd < 0 ? Math.abs(summary.differenceUsd) : 0
  const amountDueVes = amountDue > 0 ? usdToVes(amountDue, exchangeRate) : 0

  // ── Vista del recibo (post-venta) ─────────────────────────────────────────
  if (receiptData) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
        <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-sm flex flex-col shadow-2xl">
          <div className="px-5 py-4 border-b border-slate-700 flex items-center justify-between">
            <div>
              <p className="text-emerald-400 font-semibold text-sm">✓ Venta Procesada</p>
              <p className="text-slate-500 text-xs mt-0.5">#{receiptData.sale.id?.slice(0, 8).toUpperCase()}</p>
            </div>
            <span className="text-2xl">🧾</span>
          </div>
          <div className="overflow-y-auto max-h-[60vh] bg-white rounded-lg mx-4 my-4 shadow-inner">
            <ReceiptTemplate
              sale={receiptData.sale}
              items={receiptData.items}
              payments={receiptData.payments}
              businessName={businessInfo?.business_name}
              rif={businessInfo?.rif}
              address={businessInfo?.business_address}
              phone={businessInfo?.business_phone}
            />
          </div>
          <div className="px-5 pb-5 flex gap-3">
            <button onClick={handleCloseReceipt} className="flex-1 py-3 rounded-xl border border-slate-600 text-slate-300 hover:bg-slate-700 transition-colors text-sm">
              Cerrar (ESC)
            </button>
            <button onClick={() => window.print()} className="flex-[2] py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-sm transition-colors flex items-center justify-center gap-2">
              <span>🖨️</span><span>Imprimir Ticket</span>
            </button>
          </div>
        </div>
      </div>
    )
  }

  // ── Vista de pago (pre-venta) ─────────────────────────────────────────────
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-lg flex flex-col shadow-2xl max-h-[90vh]">

        {/* Header: totales a cobrar */}
        <div className="bg-slate-800/80 rounded-t-2xl px-6 py-5 border-b border-slate-700">
          <div className="flex items-start justify-between mb-1">
            <span className="text-slate-400 text-sm">Total a Cobrar</span>
            <span className="text-slate-500 text-xs">Tasa: {formatVES(exchangeRate)} / $1</span>
          </div>
          <div className="flex items-end justify-between">
            <span className="text-white font-mono font-bold text-4xl">{formatUSD(subtotalUsd)}</span>
            <span className="text-slate-300 font-mono font-semibold text-xl">{formatVES(subtotalVes)}</span>
          </div>
        </div>

        {/* Cuerpo: inputs de pago */}
        <div className="px-6 py-5 flex flex-col gap-4 overflow-y-auto">
          <p className="text-slate-400 text-xs uppercase tracking-wider font-semibold">Metodos de Pago</p>

          {/* Efectivo USD */}
          <PaymentRow
            label="Efectivo USD" icon="💵" currency="USD"
            inputRef={firstInputRef}
            value={inputs.cashUsd}
            onChange={(v) => handleChange('cashUsd', v)}
            faltaUsd={faltaUsd} faltaVes={faltaVes}
            onAutoFill={() => handleAutoFill('cashUsd', false)}
          />

          {/* Zelle USD */}
          <PaymentRow
            label="Zelle" icon={<ZelleIcon className="w-5 h-5" />} currency="USD"
            value={inputs.zelleUsd}
            onChange={(v) => handleChange('zelleUsd', v)}
            faltaUsd={faltaUsd} faltaVes={faltaVes}
            onAutoFill={() => handleAutoFill('zelleUsd', false)}
          />

          {/* USDT / Crypto */}
          <PaymentRow
            label="USDT / Crypto" icon={<UsdtIcon className="w-5 h-5" />} currency="USD"
            value={inputs.cryptoUsd}
            onChange={(v) => handleChange('cryptoUsd', v)}
            refValue={inputs.cryptoRef}
            onRefChange={(v) => handleChange('cryptoRef', v)}
            faltaUsd={faltaUsd} faltaVes={faltaVes}
            onAutoFill={() => handleAutoFill('cryptoUsd', false)}
          />

          {/* Efectivo Bs */}
          <PaymentRow
            label="Efectivo Bs" icon="💴" currency="VES"
            value={inputs.cashVes}
            onChange={(v) => handleVESChange('cashVes', v)}
            rate={exchangeRate}
            faltaUsd={faltaUsd} faltaVes={faltaVes}
            onAutoFill={() => handleAutoFill('cashVes', true)}
          />

          {/* Pago Movil */}
          <PaymentRow
            label="Pago Movil" icon="📱" currency="VES"
            value={inputs.pagoMovilVes}
            onChange={(v) => handleVESChange('pagoMovilVes', v)}
            rate={exchangeRate}
            refValue={inputs.pagoMovilRef}
            onRefChange={(v) => handleChange('pagoMovilRef', v)}
            faltaUsd={faltaUsd} faltaVes={faltaVes}
            onAutoFill={() => handleAutoFill('pagoMovilVes', true)}
          />

          {/* Punto de Venta — auto-fill en onFocus */}
          <PaymentRow
            label="Punto de Venta" icon="💳" currency="VES"
            value={inputs.posVes}
            onChange={(v) => handleVESChange('posVes', v)}
            onFocusAutoFill={handlePosFocus}
            rate={exchangeRate}
            refValue={inputs.posRef}
            onRefChange={(v) => handleChange('posRef', v)}
            faltaUsd={faltaUsd} faltaVes={faltaVes}
            onAutoFill={() => handleAutoFill('posVes', true)}
          />

          {/* Cashea */}
          <PaymentRow
            label="Cashea" icon={<CasheaIcon className="w-5 h-5" />} currency="VES"
            value={inputs.casheaVes}
            onChange={(v) => handleVESChange('casheaVes', v)}
            rate={exchangeRate}
            refValue={inputs.casheaRef}
            onRefChange={(v) => handleChange('casheaRef', v)}
            faltaUsd={faltaUsd} faltaVes={faltaVes}
            onAutoFill={() => handleAutoFill('casheaVes', true)}
          />

          {/* Crédito / Fiado — toggle switch con card consistente */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-2 w-32 flex-shrink-0">
                <span className="text-base">📋</span>
                <span className="text-slate-300 text-sm">Crédito / Fiado</span>
              </div>
              <div className="flex-1">
                {customerId ? (
                  <div className={`flex items-center justify-between rounded-lg px-3 py-2 border transition-colors ${
                    isCreditEnabled
                      ? 'bg-indigo-950/40 border-indigo-700/50'
                      : 'bg-slate-800/60 border-slate-700 hover:border-slate-600'
                  }`}>
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          const next = !isCreditEnabled
                          setIsCreditEnabled(next)
                          setCreditUsd(next ? faltaUsd : 0)
                        }}
                        className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-1 focus:ring-offset-slate-900 ${
                          isCreditEnabled ? 'bg-indigo-600' : 'bg-slate-600'
                        }`}
                        role="switch"
                        aria-checked={isCreditEnabled}
                      >
                        <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                          isCreditEnabled ? 'translate-x-[18px]' : 'translate-x-[3px]'
                        }`} />
                      </button>
                      <span className={`text-xs font-medium ${isCreditEnabled ? 'text-indigo-300' : 'text-slate-500'}`}>
                        {isCreditEnabled ? 'Crédito activo' : 'Activar crédito'}
                      </span>
                    </div>
                    {isCreditEnabled && (
                      <div className="flex items-center gap-2">
                        <span className="text-slate-400 text-xs font-mono">$</span>
                        <input
                          type="number"
                          min="0"
                          max={faltaUsd}
                          step="0.01"
                          value={creditUsd || ''}
                          onChange={(e) => {
                            const v = Math.min(parseFloat(e.target.value) || 0, faltaUsd)
                            setCreditUsd(Math.round(v * 100) / 100)
                          }}
                          placeholder={faltaUsd.toFixed(2)}
                          className="w-20 bg-slate-800 border border-indigo-700/50 rounded-lg px-2 py-1
                            text-white text-xs font-mono text-right focus:outline-none focus:ring-1
                            focus:ring-indigo-500"
                        />
                        <button
                          type="button"
                          onClick={() => setCreditUsd(faltaUsd)}
                          className="px-2 py-1 rounded bg-indigo-700/40 hover:bg-indigo-600/50
                            text-indigo-300 text-xs transition-colors font-medium"
                        >
                          Todo
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="rounded-lg px-3 py-2 bg-slate-800/30 border border-slate-700/50">
                    <p className="text-slate-500 text-xs">Identifique al cliente para activar crédito</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Footer: resumen y boton */}
        <div className="px-6 pb-6 flex flex-col gap-3 border-t border-slate-700 pt-4">
          <div className="flex items-center justify-between text-sm">
            <span className="text-slate-400">Total Pagado</span>
            <span className="text-white font-mono font-semibold">{formatUSD(summary.totalPaidUsd)}</span>
          </div>

          {!summary.isPaid ? (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between bg-red-950/50 border border-red-800/50 rounded-xl px-4 py-3">
                <span className="text-red-400 font-semibold text-sm">Falta por Pagar</span>
                <div className="text-right">
                  <p className="text-red-300 font-mono font-bold text-lg">{formatUSD(amountDue)}</p>
                  <p className="text-red-400/70 font-mono text-xs">{formatVES(amountDueVes)}</p>
                </div>
              </div>

              {/* APARTADO PRESERVADO - NO TOCAR: Resumen de crédito cuando está activo */}
              {isCreditEnabled && creditUsd > 0 && (
                <div className="flex items-center justify-between rounded-xl px-4 py-3 border bg-indigo-950/40 border-indigo-800/50">
                  <div>
                    <p className="text-indigo-300 text-sm font-semibold">Cargado a Crédito</p>
                    <p className="text-indigo-400/70 text-xs">Se sumará al saldo del cliente</p>
                  </div>
                  <p className="text-indigo-200 font-mono font-bold">{formatUSD(creditUsd)}</p>
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-center justify-between bg-emerald-950/50 border border-emerald-800/50 rounded-xl px-4 py-3">
              <span className="text-emerald-400 font-semibold text-sm">
                {summary.changeUsd > 0 ? 'Vuelto' : 'Pago Exacto ✓'}
              </span>
              {summary.changeUsd > 0 && (
                <div className="text-right">
                  <p className="text-emerald-300 font-mono font-bold text-lg">{formatUSD(summary.changeUsd)}</p>
                  <p className="text-emerald-400/70 font-mono text-xs">{formatVES(summary.changeVes)}</p>
                </div>
              )}
            </div>
          )}

          {saleError && (
            <p className="text-red-400 text-sm bg-red-950/40 border border-red-800/40 rounded-lg px-3 py-2">{saleError}</p>
          )}

          <div className="flex gap-3 mt-1">
            <button onClick={onClose} disabled={isProcessing}
              className="flex-1 py-3 rounded-xl border border-slate-600 text-slate-300 hover:bg-slate-700 transition-colors text-sm disabled:opacity-40">
              Cancelar (ESC)
            </button>
            <button onClick={handleConfirm} disabled={!isPaidWithCredit || isProcessing}
              className="flex-[2] py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2">
              {isProcessing ? (
                <><span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /><span>Procesando...</span></>
              ) : (
                <span>Confirmar Venta (Enter)</span>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

// ─── PaymentRow ───────────────────────────────────────────────────────────────

/**
 * Fila de input para un metodo de pago.
 *
 * Props nuevas (Task 6B.1):
 *   faltaUsd       - Monto que falta en USD (para mostrar/ocultar boton auto-fill)
 *   faltaVes       - Monto que falta en Bs
 *   onAutoFill     - Callback al presionar el boton de auto-fill
 *   onFocusAutoFill - Callback onFocus para auto-fill automatico (Punto de Venta)
 */
function PaymentRow({
  label, icon, currency, value, onChange, rate,
  refValue, onRefChange, inputRef,
  faltaUsd, faltaVes, onAutoFill, onFocusAutoFill
}) {
  // Equivalente en USD para inputs VES (hint visual)
  const numVal = currency === 'VES' ? parseVES(value) : (parseFloat(value) || 0)
  const equivalent = rate && numVal > 0 && currency === 'VES'
    ? formatUSD(Math.round((numVal / rate) * 100) / 100)
    : null

  // El boton de auto-fill solo aparece si hay saldo pendiente
  const showAutoFill = faltaUsd > 0

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2">
        {/* Label e icono */}
        <div className="flex items-center gap-2 w-32 flex-shrink-0">
          <span className="text-base">{icon}</span>
          <span className="text-slate-300 text-sm">{label}</span>
        </div>

        {/* Input de monto */}
        <div className="flex-1 relative">
          <input
            ref={inputRef}
            type="text"
            inputMode="decimal"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onFocus={onFocusAutoFill}
            placeholder={currency === 'VES' ? '0,00' : '0.00'}
            className="w-full bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 pl-8 pr-8
              text-white text-sm font-mono text-right focus:outline-none focus:ring-2
              focus:ring-indigo-500 transition-colors placeholder-slate-600"
          />
          {/* Badge de moneda */}
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 text-xs font-mono">
            {currency === 'VES' ? 'Bs' : '$'}
          </span>
          {/* Auto-fill incrustado dentro del input: llena el monto faltante */}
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

        {/* Equivalente en USD (hint) */}
        <div className="w-16 text-right flex-shrink-0">
          {equivalent
            ? <span className="text-slate-500 text-xs font-mono">{equivalent}</span>
            : <span />
          }
        </div>
      </div>

      {/* Input de referencia (Pago Movil / POS) */}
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