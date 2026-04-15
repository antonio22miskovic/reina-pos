import { useState, useEffect, useRef } from 'react'
import { useHotkeys } from 'react-hotkeys-hook'
import { formatUSD, formatVES } from '../../utils/currency'
import {
  calculatePaymentSummary,
  buildPaymentsArray,
  usdToVes
} from '../../utils/paymentCalculator'
import ReceiptTemplate from './ReceiptTemplate'

/**
 * Modal de pago multimoneda del POS.
 * Flujo: inputs de pago → confirmar venta → mostrar ticket → imprimir/cerrar.
 *
 * Props:
 *   subtotalUsd   - Total a cobrar en USD
 *   subtotalVes   - Total a cobrar en Bs
 *   exchangeRate  - Tasa BCV activa (snapshot)
 *   shiftId       - ID del turno activo
 *   userId        - ID del cajero
 *   cart          - Items del carrito
 *   onSuccess     - Callback al completar la venta (limpia carrito, devuelve foco)
 *   onClose       - Callback al cancelar el modal
 */
export default function PaymentModal({
  subtotalUsd,
  subtotalVes,
  exchangeRate,
  shiftId,
  userId,
  cart,
  onSuccess,
  onClose
}) {
  // Estado de cada metodo de pago
  const [inputs, setInputs] = useState({
    cashUsd: '',
    cashVes: '',
    pagoMovilVes: '',
    posVes: '',
    zelleUsd: '',
    pagoMovilRef: '',
    posRef: ''
  })

  // Estado de la operacion de cobro
  const [isProcessing, setIsProcessing] = useState(false)
  const [saleError, setSaleError] = useState(null)

  // Datos del recibo tras venta exitosa; null = pantalla de pago activa
  const [receiptData, setReceiptData] = useState(null)

  // Ref al primer input para autoFocus al abrir
  const firstInputRef = useRef(null)

  // Enfoca el primer campo al montar el modal
  useEffect(() => {
    firstInputRef.current?.focus()
  }, [])

  // Convierte los inputs (strings) a numeros para el calculo
  const numericInputs = {
    cashUsd: parseFloat(inputs.cashUsd) || 0,
    cashVes: parseFloat(inputs.cashVes) || 0,
    pagoMovilVes: parseFloat(inputs.pagoMovilVes) || 0,
    posVes: parseFloat(inputs.posVes) || 0,
    zelleUsd: parseFloat(inputs.zelleUsd) || 0,
    pagoMovilRef: inputs.pagoMovilRef,
    posRef: inputs.posRef
  }

  // Calcula el resumen de pago en tiempo real
  const summary = calculatePaymentSummary(numericInputs, subtotalUsd, exchangeRate)

  // Actualiza un campo de pago
  function handleInputChange(field, value) {
    setSaleError(null)
    setInputs((prev) => ({ ...prev, [field]: value }))
  }

  // Confirma la venta llamando al IPC y carga los detalles del recibo
  async function handleConfirm() {
    if (!summary.isPaid || isProcessing) return

    setIsProcessing(true)
    setSaleError(null)

    try {
      // Construye el array de pagos filtrando metodos con monto 0
      const payments = buildPaymentsArray(numericInputs, exchangeRate)

      // Construye los items del carrito para el payload IPC
      const items = cart.map((item) => ({
        productId: item.id,
        quantity: item.quantity,
        priceUsd: item.price_usd
      }))

      const payload = {
        items,
        payments,
        totalUsd: subtotalUsd,
        totalVes: subtotalVes,
        exchangeRate,
        userId,
        shiftId
      }

      const res = await window.api.processSale(payload)

      if (!res.success) {
        setSaleError(res.error || 'Error al procesar la venta.')
        setIsProcessing(false)
        return
      }

      // Venta exitosa: carga los detalles para el ticket
      const detailsRes = await window.api.getSaleDetails({ saleId: res.data.saleId })

      if (detailsRes.success) {
        // Muestra la pantalla del recibo
        setReceiptData(detailsRes.data)
      } else {
        // Si falla la carga del recibo, cierra igual (la venta ya se proceso)
        onSuccess(res.data)
      }

      setIsProcessing(false)
    } catch (err) {
      setSaleError('Error inesperado al procesar la venta.')
      setIsProcessing(false)
    }
  }

  // Imprime el ticket usando window.print() y cierra el modal
  function handlePrint() {
    window.print()
  }

  // Cierra el modal del recibo y notifica al padre para limpiar el carrito
  function handleCloseReceipt() {
    onSuccess(receiptData?.sale ?? {})
  }

  // Enter: confirmar venta si esta en pantalla de pago y esta pagada
  useHotkeys(
    'enter',
    (e) => {
      e.preventDefault()
      if (!receiptData) handleConfirm()
    },
    { enableOnFormTags: false }
  )

  // ESC: cerrar modal (pago) o cerrar recibo
  useHotkeys(
    'escape',
    (e) => {
      e.preventDefault()
      if (receiptData) {
        handleCloseReceipt()
      } else if (!isProcessing) {
        onClose()
      }
    },
    { enableOnFormTags: true }
  )

  // Calcula cuanto falta por pagar (valor absoluto para mostrar)
  const amountDue = summary.differenceUsd < 0 ? Math.abs(summary.differenceUsd) : 0
  const amountDueVes = amountDue > 0 ? usdToVes(amountDue, exchangeRate) : 0

  // ── Vista del recibo (post-venta) ──────────────────────────────────────────
  if (receiptData) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
        <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-sm flex flex-col shadow-2xl">

          {/* Header del modal de recibo */}
          <div className="px-5 py-4 border-b border-slate-700 flex items-center justify-between">
            <div>
              <p className="text-emerald-400 font-semibold text-sm">✓ Venta Procesada</p>
              <p className="text-slate-500 text-xs mt-0.5">
                #{receiptData.sale.id?.slice(0, 8).toUpperCase()}
              </p>
            </div>
            <span className="text-2xl">🧾</span>
          </div>

          {/* Ticket térmico con scroll */}
          <div className="overflow-y-auto max-h-[60vh] bg-white rounded-lg mx-4 my-4 shadow-inner">
            <ReceiptTemplate
              sale={receiptData.sale}
              items={receiptData.items}
              payments={receiptData.payments}
            />
          </div>

          {/* Botones de accion del recibo */}
          <div className="px-5 pb-5 flex gap-3">
            <button
              onClick={handleCloseReceipt}
              className="flex-1 py-3 rounded-xl border border-slate-600 text-slate-300
                hover:bg-slate-700 transition-colors text-sm"
            >
              Cerrar (ESC)
            </button>
            <button
              onClick={handlePrint}
              className="flex-[2] py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white
                font-bold text-sm transition-colors flex items-center justify-center gap-2"
            >
              <span>🖨️</span>
              <span>Imprimir Ticket</span>
            </button>
          </div>
        </div>
      </div>
    )
  }

  // ── Vista de pago (pre-venta) ──────────────────────────────────────────────
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-lg flex flex-col shadow-2xl">

        {/* Header: totales a cobrar */}
        <div className="bg-slate-800/80 rounded-t-2xl px-6 py-5 border-b border-slate-700">
          <div className="flex items-start justify-between mb-1">
            <span className="text-slate-400 text-sm">Total a Cobrar</span>
            <span className="text-slate-500 text-xs">
              Tasa: {formatVES(exchangeRate)} / $1
            </span>
          </div>
          <div className="flex items-end justify-between">
            <span className="text-white font-mono font-bold text-4xl">
              {formatUSD(subtotalUsd)}
            </span>
            <span className="text-slate-300 font-mono font-semibold text-xl">
              {formatVES(subtotalVes)}
            </span>
          </div>
        </div>

        {/* Cuerpo: inputs de pago */}
        <div className="px-6 py-5 flex flex-col gap-4 overflow-y-auto">
          <p className="text-slate-400 text-xs uppercase tracking-wider font-semibold">
            Metodos de Pago
          </p>

          <PaymentRow
            label="Efectivo USD"
            icon="💵"
            currency="USD"
            inputRef={firstInputRef}
            value={inputs.cashUsd}
            onChange={(v) => handleInputChange('cashUsd', v)}
          />
          <PaymentRow
            label="Zelle"
            icon="⚡"
            currency="USD"
            value={inputs.zelleUsd}
            onChange={(v) => handleInputChange('zelleUsd', v)}
          />
          <PaymentRow
            label="Efectivo Bs"
            icon="💴"
            currency="VES"
            value={inputs.cashVes}
            onChange={(v) => handleInputChange('cashVes', v)}
            rate={exchangeRate}
          />
          <PaymentRow
            label="Pago Movil"
            icon="📱"
            currency="VES"
            value={inputs.pagoMovilVes}
            onChange={(v) => handleInputChange('pagoMovilVes', v)}
            rate={exchangeRate}
            refValue={inputs.pagoMovilRef}
            onRefChange={(v) => handleInputChange('pagoMovilRef', v)}
          />
          <PaymentRow
            label="Punto de Venta"
            icon="💳"
            currency="VES"
            value={inputs.posVes}
            onChange={(v) => handleInputChange('posVes', v)}
            rate={exchangeRate}
            refValue={inputs.posRef}
            onRefChange={(v) => handleInputChange('posRef', v)}
          />
        </div>

        {/* Footer: resumen y boton */}
        <div className="px-6 pb-6 flex flex-col gap-3 border-t border-slate-700 pt-4">

          {/* Total pagado */}
          <div className="flex items-center justify-between text-sm">
            <span className="text-slate-400">Total Pagado</span>
            <span className="text-white font-mono font-semibold">
              {formatUSD(summary.totalPaidUsd)}
            </span>
          </div>

          {/* Falta por pagar o vuelto */}
          {!summary.isPaid ? (
            <div className="flex items-center justify-between bg-red-950/50 border border-red-800/50 rounded-xl px-4 py-3">
              <span className="text-red-400 font-semibold text-sm">Falta por Pagar</span>
              <div className="text-right">
                <p className="text-red-300 font-mono font-bold text-lg">{formatUSD(amountDue)}</p>
                <p className="text-red-400/70 font-mono text-xs">{formatVES(amountDueVes)}</p>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between bg-emerald-950/50 border border-emerald-800/50 rounded-xl px-4 py-3">
              <span className="text-emerald-400 font-semibold text-sm">
                {summary.changeUsd > 0 ? 'Vuelto' : 'Pago Exacto ✓'}
              </span>
              {summary.changeUsd > 0 && (
                <div className="text-right">
                  <p className="text-emerald-300 font-mono font-bold text-lg">
                    {formatUSD(summary.changeUsd)}
                  </p>
                  <p className="text-emerald-400/70 font-mono text-xs">
                    {formatVES(summary.changeVes)}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Error de venta */}
          {saleError && (
            <p className="text-red-400 text-sm bg-red-950/40 border border-red-800/40 rounded-lg px-3 py-2">
              {saleError}
            </p>
          )}

          {/* Botones de accion */}
          <div className="flex gap-3 mt-1">
            <button
              onClick={onClose}
              disabled={isProcessing}
              className="flex-1 py-3 rounded-xl border border-slate-600 text-slate-300
                hover:bg-slate-700 transition-colors text-sm disabled:opacity-40"
            >
              Cancelar (ESC)
            </button>
            <button
              onClick={handleConfirm}
              disabled={!summary.isPaid || isProcessing}
              className="flex-[2] py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white
                font-bold text-sm transition-colors disabled:opacity-40 disabled:cursor-not-allowed
                flex items-center justify-center gap-2"
            >
              {isProcessing ? (
                <>
                  <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  <span>Procesando...</span>
                </>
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

/**
 * Fila de input para un metodo de pago.
 * Muestra el equivalente en la otra moneda si se provee la tasa.
 */
function PaymentRow({ label, icon, currency, value, onChange, rate, refValue, onRefChange, inputRef }) {
  // Calcula el equivalente en Bs → USD para mostrar como hint
  const numVal = parseFloat(value) || 0
  const equivalent =
    rate && numVal > 0 && currency === 'VES'
      ? formatUSD(Math.round((numVal / rate) * 100) / 100)
      : null

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-3">
        {/* Label e icono */}
        <div className="flex items-center gap-2 w-36 flex-shrink-0">
          <span className="text-base">{icon}</span>
          <span className="text-slate-300 text-sm">{label}</span>
        </div>

        {/* Input de monto */}
        <div className="flex-1 relative">
          <input
            ref={inputRef}
            type="number"
            min="0"
            step="0.01"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder="0.00"
            className="w-full bg-slate-800 border border-slate-600 rounded-lg px-3 py-2
              text-white text-sm font-mono text-right focus:outline-none focus:ring-2
              focus:ring-indigo-500 transition-colors placeholder-slate-600"
          />
          {/* Badge de moneda */}
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 text-xs font-mono">
            {currency === 'VES' ? 'Bs' : '$'}
          </span>
        </div>

        {/* Equivalente en USD si el pago es en Bs */}
        <div className="w-20 text-right flex-shrink-0">
          {equivalent
            ? <span className="text-slate-500 text-xs font-mono">{equivalent}</span>
            : <span />
          }
        </div>
      </div>

      {/* Input de referencia (Pago Movil / POS) */}
      {onRefChange !== undefined && (
        <div className="ml-[9.5rem] flex-1">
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