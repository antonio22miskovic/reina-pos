import { useState, useEffect } from 'react'
import { formatUSD, formatVES } from '../../utils/currency'

// Etiquetas legibles para métodos de pago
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
 * Dashboard principal del administrador con KPIs y alertas.
 * Muestra métricas de ventas, top productos y alertas de stock bajo.
 */
export default function DashboardHome() {
  const [data, setData] = useState(null)
  const [lowStock, setLowStock] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState(null)

  // Carga las métricas del dashboard
  async function loadData() {
    setIsLoading(true)
    setError(null)

    try {
      const [dashRes, stockRes] = await Promise.all([
        window.api.getDashboardData(),
        window.api.getLowStock()
      ])

      if (dashRes.success) setData(dashRes.data)
      else setError(dashRes.error)

      if (stockRes.success) setLowStock(stockRes.data)
    } catch (err) {
      setError('Error al cargar las métricas del dashboard.')
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <span className="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  if (error) {
    return (
      <p className="text-red-400 text-sm bg-red-950/40 border border-red-800/40 rounded-lg px-4 py-3">
        {error}
      </p>
    )
  }

  // Calcula el cambio porcentual de hoy vs ayer
  const changePercent =
    data.yesterday.totalUsd > 0
      ? Math.round(((data.today.totalUsd - data.yesterday.totalUsd) / data.yesterday.totalUsd) * 100)
      : 0

  return (
    <div className="flex flex-col gap-6">
      {/* Header con botón de refrescar */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-white">Dashboard Administrativo</h2>
          <p className="text-slate-400 text-sm mt-0.5">Métricas y alertas en tiempo real</p>
        </div>
        <button
          onClick={loadData}
          className="px-3 py-1.5 rounded-lg border border-slate-600 text-slate-400
            hover:text-white hover:bg-slate-700 transition-colors text-xs"
        >
          ↻ Actualizar
        </button>
      </div>

      {/* KPIs principales */}
      <div className="grid grid-cols-3 gap-4">
        <KpiCard
          label="Ventas Hoy"
          value={formatUSD(data.today.totalUsd)}
          change={changePercent}
          icon="💰"
        />
        <KpiCard
          label="Transacciones Hoy"
          value={data.today.transactions}
          icon="🧾"
        />
        <KpiCard
          label="Productos Críticos"
          value={lowStock.length}
          alert={lowStock.length > 0}
          icon="⚠️"
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        {/* Top 5 productos */}
        <div className="bg-slate-800/50 border border-slate-700 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-4">
            Top 5 Productos (30 días)
          </h3>
          {data.topProducts.length > 0 ? (
            <div className="flex flex-col gap-2">
              {data.topProducts.map((p, i) => (
                <div key={p.id} className="flex items-center gap-3">
                  <span className="text-slate-500 text-xs font-mono w-4">#{i + 1}</span>
                  <div className="flex-1 min-w-0">
                    <p className="text-white text-sm truncate">{p.name}</p>
                    <p className="text-slate-500 text-xs">{p.total_qty} uds vendidas</p>
                  </div>
                  <span className="text-emerald-400 font-mono text-sm font-semibold">
                    {formatUSD(p.total_usd)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-slate-500 text-sm text-center py-6">Sin ventas en los últimos 30 días</p>
          )}
        </div>

        {/* Métodos de pago */}
        <div className="bg-slate-800/50 border border-slate-700 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-slate-400 uppercase tracking-wider mb-4">
            Métodos de Pago (30 días)
          </h3>
          {data.paymentMethods.length > 0 ? (
            <div className="flex flex-col gap-2">
              {data.paymentMethods.map((pm) => (
                <div key={pm.method} className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-slate-300 text-sm">{PAYMENT_LABELS[pm.method] || pm.method}</span>
                    <span className="text-slate-500 text-xs">({pm.transactions})</span>
                  </div>
                  <span className="text-white font-mono text-sm font-semibold">
                    {formatUSD(pm.total_usd)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-slate-500 text-sm text-center py-6">Sin pagos registrados</p>
          )}
        </div>
      </div>

      {/* Alertas de stock bajo */}
      {lowStock.length > 0 && (
        <div className="bg-amber-950/30 border border-amber-800/50 rounded-xl p-5">
          <div className="flex items-center gap-2 mb-4">
            <span className="text-xl">⚠️</span>
            <h3 className="text-sm font-semibold text-amber-400 uppercase tracking-wider">
              Productos con Stock Crítico ({lowStock.length})
            </h3>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {lowStock.slice(0, 10).map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between px-3 py-2
                  bg-slate-800/60 rounded-lg border border-slate-700"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-white text-sm truncate">{p.name}</p>
                  <p className="text-slate-500 text-xs">{p.category_name || 'Sin categoría'}</p>
                </div>
                <div className="text-right flex-shrink-0 ml-3">
                  <p className={`font-mono text-sm font-bold ${p.stock === 0 ? 'text-red-400' : 'text-amber-400'}`}>
                    {p.stock}
                  </p>
                  <p className="text-slate-500 text-xs">mín: {p.min_stock ?? 5}</p>
                </div>
              </div>
            ))}
          </div>
          {lowStock.length > 10 && (
            <p className="text-slate-500 text-xs text-center mt-3">
              +{lowStock.length - 10} productos más con stock bajo
            </p>
          )}
        </div>
      )}
    </div>
  )
}

// ─── Componentes auxiliares ───────────────────────────────────────────────────

function KpiCard({ label, value, change, icon, alert = false }) {
  return (
    <div className={`border rounded-xl p-5 flex flex-col gap-2
      ${alert ? 'bg-amber-950/30 border-amber-800/50' : 'bg-slate-800/50 border-slate-700'}`}
    >
      <div className="flex items-center justify-between">
        <span className="text-slate-400 text-xs uppercase tracking-wider">{label}</span>
        <span className="text-xl">{icon}</span>
      </div>
      <div className="flex items-end gap-2">
        <span className={`font-mono font-bold text-2xl ${alert ? 'text-amber-400' : 'text-white'}`}>
          {value}
        </span>
        {change !== undefined && change !== 0 && (
          <span className={`text-xs font-semibold mb-1 ${change > 0 ? 'text-emerald-400' : 'text-red-400'}`}>
            {change > 0 ? '↑' : '↓'} {Math.abs(change)}%
          </span>
        )}
      </div>
    </div>
  )
}