import { useState, useEffect } from 'react'
import { useAppStore } from '../../store/appStore'
import { formatUSD, formatVES } from '../../utils/currency'
import ZReportTemplate from '../pos/ZReportTemplate'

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
 * Vista de cierre de turno con Reporte Z.
 * Al montar carga el resumen del turno via shifts:get-summary.
 * Al cerrar el turno muestra el Reporte Z e imprime automáticamente.
 */
export default function ShiftSummary() {
  const currentUser = useAppStore((s) => s.currentUser)
  const activeShift = useAppStore((s) => s.activeShift)
  const setActiveShift = useAppStore((s) => s.setActiveShift)

  // Resumen del turno cargado desde el backend
  const [summary, setSummary] = useState(null)
  const [isLoadingSummary, setIsLoadingSummary] = useState(true)
  const [summaryError, setSummaryError] = useState(null)

  // Estado del proceso de cierre
  const [isClosing, setIsClosing] = useState(false)
  const [closeError, setCloseError] = useState(null)

  // Datos del reporte Z tras cierre exitoso
  const [zReportData, setZReportData] = useState(null)
  const [closingTime, setClosingTime] = useState(null)

  // Carga el resumen del turno al montar el componente
  useEffect(() => {
    if (!activeShift?.id) return

    async function loadSummary() {
      setIsLoadingSummary(true)
      setSummaryError(null)
      const res = await window.api.getShiftSummary({ shiftId: activeShift.id })
      setIsLoadingSummary(false)
      if (res.success) {
        setSummary(res.data)
      } else {
        setSummaryError(res.error || 'Error al cargar el resumen del turno.')
      }
    }

    loadSummary()
  }, [activeShift?.id])

  // Cierra el turno y genera el Reporte Z
  async function handleCloseShift() {
    if (isClosing) return
    setIsClosing(true)
    setCloseError(null)

    const res = await window.api.closeShift({
      shiftId: activeShift.id,
      userId: currentUser.id
    })

    if (!res.success) {
      setCloseError(res.error || 'Error al cerrar el turno.')
      setIsClosing(false)
      return
    }

    // Cierre exitoso: guarda los datos del reporte Z y muestra la vista de impresión
    const now = new Date().toISOString()
    setClosingTime(now)
    setZReportData(summary)
    setIsClosing(false)
  }

  // Imprime el Reporte Z y limpia el turno activo para volver a OpenShiftScreen
  function handlePrintAndClose() {
    window.print()
    setActiveShift(null)
  }

  // Cierra sin imprimir
  function handleCloseWithoutPrint() {
    setActiveShift(null)
  }

  // ── Vista del Reporte Z (post-cierre) ─────────────────────────────────────
  if (zReportData) {
    return (
      <div className="max-w-md mx-auto flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-emerald-400 font-semibold">✓ Turno Cerrado</p>
            <p className="text-slate-400 text-sm mt-0.5">Reporte Z generado correctamente</p>
          </div>
          <span className="text-3xl">📊</span>
        </div>

        {/* Vista previa del Reporte Z */}
        <div className="bg-white rounded-xl overflow-y-auto max-h-[55vh] shadow-inner">
          <ZReportTemplate
            summary={zReportData}
            closingTime={closingTime}
          />
        </div>

        <div className="flex gap-3">
          <button
            onClick={handleCloseWithoutPrint}
            className="flex-1 py-3 rounded-xl border border-slate-600 text-slate-300
              hover:bg-slate-700 transition-colors text-sm"
          >
            Cerrar sin Imprimir
          </button>
          <button
            onClick={handlePrintAndClose}
            className="flex-[2] py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white
              font-bold text-sm transition-colors flex items-center justify-center gap-2"
          >
            <span>🖨️</span>
            <span>Imprimir Reporte Z</span>
          </button>
        </div>
      </div>
    )
  }

  // ── Vista de carga ────────────────────────────────────────────────────────
  if (isLoadingSummary) {
    return (
      <div className="flex items-center justify-center py-20">
        <span className="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  if (summaryError) {
    return (
      <div className="max-w-md mx-auto">
        <p className="text-red-400 text-sm bg-red-950/40 border border-red-800/40 rounded-lg px-4 py-3">
          {summaryError}
        </p>
      </div>
    )
  }

  // ── Vista principal: resumen + botón de cierre ────────────────────────────
  return (
    <div className="max-w-2xl mx-auto flex flex-col gap-6">
      <div>
        <h2 className="text-xl font-bold text-white">Cierre de Turno</h2>
        <p className="text-slate-400 text-sm mt-1">
          Revisa el resumen antes de cerrar. Esta acción generará el Reporte Z.
        </p>
      </div>

      {/* Tarjetas de totales generales */}
      <div className="grid grid-cols-3 gap-4">
        <TotalCard
          label="Transacciones"
          value={summary?.totalTransactions ?? 0}
          unit=""
        />
        <TotalCard
          label="Total Vendido USD"
          value={formatUSD(summary?.totalSalesUsd ?? 0)}
          highlight
        />
        <TotalCard
          label="Total Vendido Bs"
          value={formatVES(summary?.totalSalesVes ?? 0)}
        />
      </div>

      {/* Desglose por método de pago */}
      <div className="bg-slate-800/50 border border-slate-700 rounded-xl p-5">
        <h3 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-4">
          Dinero Esperado en Caja por Método
        </h3>

        {summary?.paymentsByMethod?.length > 0 ? (
          <div className="flex flex-col gap-2">
            {summary.paymentsByMethod.map((p) => (
              <div
                key={p.method}
                className="flex items-center justify-between py-2.5 px-4
                  bg-slate-800 rounded-lg border border-slate-700"
              >
                <span className="text-slate-300 text-sm">
                  {PAYMENT_LABELS[p.method] || p.method}
                </span>
                <div className="text-right">
                  {/* Muestra el monto principal según el tipo de moneda del método */}
                  <p className="text-white font-mono font-semibold text-sm">
                    {p.total_usd > 0 ? formatUSD(p.total_usd) : formatVES(p.total_ves)}
                  </p>
                  {/* Equivalente en la otra moneda si aplica */}
                  {p.total_usd > 0 && p.total_ves > 0 && (
                    <p className="text-slate-500 font-mono text-xs">{formatVES(p.total_ves)}</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-slate-500 text-sm text-center py-4">
            No hay ventas registradas en este turno.
          </p>
        )}
      </div>

      {/* Info del turno */}
      <div className="bg-slate-800/30 border border-slate-700/50 rounded-xl p-4 grid grid-cols-2 gap-3">
        <InfoItem label="Cajero" value={currentUser?.username} />
        <InfoItem label="Apertura" value={
          activeShift?.opening_time
            ? new Date(activeShift.opening_time).toLocaleString('es-VE')
            : activeShift?.openingTime
              ? new Date(activeShift.openingTime).toLocaleString('es-VE')
              : '—'
        } />
        <InfoItem label="Efectivo inicial USD" value={formatUSD(activeShift?.initial_cash_usd ?? 0)} />
        <InfoItem label="Efectivo inicial Bs" value={formatVES(activeShift?.initial_cash_ves ?? 0)} />
      </div>

      {closeError && (
        <p className="text-red-400 text-sm bg-red-950/40 border border-red-800/40 rounded-lg px-4 py-3">
          {closeError}
        </p>
      )}

      {/* Botón de cierre */}
      <button
        onClick={handleCloseShift}
        disabled={isClosing}
        className="w-full py-4 rounded-xl bg-red-700 hover:bg-red-600 text-white
          font-bold text-base transition-colors disabled:opacity-50
          flex items-center justify-center gap-3"
      >
        {isClosing ? (
          <>
            <span className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
            <span>Cerrando turno...</span>
          </>
        ) : (
          <>
            <span>🔒</span>
            <span>Cerrar Turno y Generar Reporte Z</span>
          </>
        )}
      </button>
    </div>
  )
}

// ─── Componentes auxiliares ───────────────────────────────────────────────────

function TotalCard({ label, value, highlight = false, unit = '' }) {
  return (
    <div className="bg-slate-800/50 border border-slate-700 rounded-xl p-4 flex flex-col gap-1">
      <span className="text-slate-500 text-xs uppercase tracking-wider">{label}</span>
      <span className={`font-mono font-bold text-lg ${highlight ? 'text-emerald-400' : 'text-white'}`}>
        {value}{unit}
      </span>
    </div>
  )
}

function InfoItem({ label, value }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-xs text-slate-500 uppercase tracking-wider">{label}</span>
      <span className="text-sm font-medium text-white">{value ?? '—'}</span>
    </div>
  )
}