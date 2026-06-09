import { useState, useEffect, useCallback, Fragment } from 'react'
import { formatUSD, formatVES } from '../../utils/currency'
import { useAppStore } from '../../store/appStore'
import Pagination from '../ui/Pagination'
import CreditPaymentModal from './CreditPaymentModal'

const DEFAULT_PAGE_SIZE = 20

const PAYMENT_METHOD_LABELS = {
  CASH_USD: 'Efectivo USD',
  CASH_BS: 'Efectivo Bs',
  PAGO_MOVIL: 'Pago Móvil',
  ZELLE: 'Zelle',
  CARD: 'Punto de Venta',
  CASHEA: 'Cashea',
  CRYPTO: 'USDT / Crypto'
}

/**
 * Vista de administración de clientes con tabla paginada,
 * filtros y modal de estado de cuenta.
 */
export default function CustomerManagement() {
  const [customers, setCustomers] = useState([])
  const [total, setTotal]         = useState(0)
  const [page, setPage]           = useState(1)
  const [pageSize, setPageSize]   = useState(DEFAULT_PAGE_SIZE)
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)

  // Filtros
  const [filters, setFilters]       = useState({ name: '', taxId: '', phone: '', balanceStatus: 'all', blockedStatus: 'all' })
  const [applied, setApplied]       = useState({ name: '', taxId: '', phone: '', balanceStatus: 'all', blockedStatus: 'all' })

  // Modal de estado de cuenta
  const [accountData, setAccountData]       = useState(null)
  const [isLoadingAccount, setIsLoadingAccount] = useState(false)
  const [expandedSale, setExpandedSale]     = useState(null)

  // Modal de edición rápida
  const [editCustomer, setEditCustomer] = useState(null)
  const [editName, setEditName]         = useState('')
  const [editPhone, setEditPhone]       = useState('')
  const [editEmail, setEditEmail]       = useState('')
  const [isSaving, setIsSaving]         = useState(false)
  const [saveError, setSaveError]       = useState(null)

  // Modal de gestión de crédito
  const [creditCustomer, setCreditCustomer] = useState(null)

  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const currentUser = useAppStore((s) => s.currentUser)

  const loadCustomers = useCallback(async (pg, ps, flt) => {
    setIsLoading(true)
    setLoadError(null)
    const res = await window.api.listCustomers({ page: pg, pageSize: ps, filters: flt })
    setIsLoading(false)
    if (res.success) {
      setCustomers(res.data.customers)
      setTotal(res.data.total)
    } else {
      setLoadError(res.error || 'Error al cargar clientes.')
    }
  }, [])

  useEffect(() => {
    loadCustomers(page, pageSize, applied)
  }, [page, pageSize, applied, loadCustomers])

  function handleApply(e) {
    e.preventDefault()
    setPage(1)
    setApplied({ ...filters })
  }

  function handleClear() {
    setFilters({ name: '', taxId: '', phone: '', balanceStatus: 'all', blockedStatus: 'all' })
    setApplied({ name: '', taxId: '', phone: '', balanceStatus: 'all', blockedStatus: 'all' })
    setPage(1)
  }

  // Abre el estado de cuenta del cliente
  async function handleViewAccount(customerId) {
    setIsLoadingAccount(true)
    setAccountData(null)
    setExpandedSale(null)
    const res = await window.api.getCustomerSales({ customerId })
    setIsLoadingAccount(false)
    if (res.success) setAccountData(res.data)
  }

  // Abre el modal de edición
  function handleEdit(customer) {
    setEditCustomer(customer)
    setEditName(customer.name)
    setEditPhone(customer.phone || '')
    setEditEmail(customer.email || '')
    setSaveError(null)
  }

  // Guarda los cambios del cliente
  async function handleSaveEdit(e) {
    e.preventDefault()
    if (!editName.trim()) return
    setIsSaving(true)
    setSaveError(null)
    const res = await window.api.upsertCustomer({
      taxId: editCustomer.tax_id || editCustomer.identification_number,
      name: editName.trim(),
      phone: editPhone.trim() || null,
      email: editEmail.trim() || null
    })
    setIsSaving(false)
    if (res.success) {
      setEditCustomer(null)
      loadCustomers(page, pageSize, applied)
    } else {
      setSaveError(res.error || 'Error al guardar.')
    }
  }

  // Callback cuando se completa un abono exitosamente
  function handleCreditSuccess() {
    setCreditCustomer(null)
    loadCustomers(page, pageSize, applied)
  }

  const activeFilterCount = Object.entries(applied).filter(
    ([k, v]) => (k === 'balanceStatus' || k === 'blockedStatus') ? v !== 'all' : v !== ''
  ).length

  return (
    <div className="flex flex-col gap-4">

      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-xl font-bold text-white">Gestión de Clientes</h2>
          <p className="text-slate-400 text-sm mt-0.5">{total} clientes registrados</p>
        </div>
        <button
          onClick={() => loadCustomers(page, pageSize, applied)}
          className="px-3 py-1.5 rounded-lg border border-slate-600 text-slate-400
            hover:text-white hover:bg-slate-700 transition-colors text-xs"
        >
          ↻ Actualizar
        </button>
      </div>

      {/* Filtros */}
      <form
        onSubmit={handleApply}
        className="bg-slate-800/60 border border-slate-700 rounded-xl p-4 flex flex-col gap-3"
      >
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">

          {/* Nombre */}
          <div className="flex flex-col gap-1">
            <label className="text-xs text-slate-400 uppercase tracking-wider">Nombre</label>
            <input
              type="text"
              value={filters.name}
              onChange={(e) => setFilters((p) => ({ ...p, name: e.target.value }))}
              placeholder="Buscar por nombre..."
              className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white
                text-xs placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>

          {/* Cédula / RIF */}
          <div className="flex flex-col gap-1">
            <label className="text-xs text-slate-400 uppercase tracking-wider">Cédula / RIF</label>
            <input
              type="text"
              value={filters.taxId}
              onChange={(e) => setFilters((p) => ({ ...p, taxId: e.target.value }))}
              placeholder="V-12345678..."
              className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white
                text-xs placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 font-mono"
            />
          </div>

          {/* Teléfono */}
          <div className="flex flex-col gap-1">
            <label className="text-xs text-slate-400 uppercase tracking-wider">Teléfono</label>
            <input
              type="text"
              value={filters.phone}
              onChange={(e) => setFilters((p) => ({ ...p, phone: e.target.value }))}
              placeholder="0414-..."
              className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white
                text-xs placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>

          {/* Estado de saldo — selector visual con 3 opciones */}
          <div className="flex flex-col gap-1">
            <label className="text-xs text-slate-400 uppercase tracking-wider">Estado de Cuenta</label>
            <div className="flex rounded-lg overflow-hidden border border-slate-600 h-[34px]">
              {[
                { value: 'all',     label: 'Todos',    activeClass: 'bg-slate-600 text-white' },
                { value: 'current', label: '✓ Al día', activeClass: 'bg-emerald-700 text-white' },
                { value: 'pending', label: '⚠ Deben',  activeClass: 'bg-red-700 text-white' }
              ].map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setFilters((p) => ({ ...p, balanceStatus: opt.value }))}
                  className={`flex-1 text-xs font-medium transition-colors
                    ${filters.balanceStatus === opt.value
                      ? opt.activeClass
                      : 'bg-slate-800 text-slate-400 hover:text-white hover:bg-slate-700'}`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Estado de bloqueo */}
          <div className="flex flex-col gap-1">
            <label className="text-xs text-slate-400 uppercase tracking-wider">Estado</label>
            <div className="flex rounded-lg overflow-hidden border border-slate-600 h-[34px]">
              {[
                { value: 'all',     label: 'Todos',    activeClass: 'bg-slate-600 text-white' },
                { value: 'active',  label: '✓ Activos', activeClass: 'bg-emerald-700 text-white' },
                { value: 'blocked', label: '🚫 Bloqueados',  activeClass: 'bg-red-700 text-white' }
              ].map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setFilters((p) => ({ ...p, blockedStatus: opt.value }))}
                  className={`flex-1 text-xs font-medium transition-colors
                    ${filters.blockedStatus === opt.value
                      ? opt.activeClass
                      : 'bg-slate-800 text-slate-400 hover:text-white hover:bg-slate-700'}`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Botones */}
        <div className="flex gap-2">
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white
              text-xs font-semibold transition-colors flex items-center gap-1.5"
          >
            Buscar
            {activeFilterCount > 0 && (
              <span className="bg-indigo-400 text-indigo-900 text-xs rounded-full w-4 h-4
                flex items-center justify-center font-bold">
                {activeFilterCount}
              </span>
            )}
          </button>
          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={handleClear}
              className="px-4 py-2 rounded-lg border border-slate-600 text-slate-400
                hover:text-white hover:bg-slate-700 transition-colors text-xs"
            >
              Limpiar filtros
            </button>
          )}
        </div>
      </form>

      {/* Tabla */}
      <div className="bg-slate-800/50 border border-slate-700 rounded-xl overflow-hidden">
        {isLoading ? (
          <div className="flex items-center justify-center py-16">
            <span className="w-7 h-7 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : loadError ? (
          <p className="text-red-400 text-sm p-6">{loadError}</p>
        ) : customers.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-14 gap-2 text-slate-500">
            <span className="text-3xl">👥</span>
            <p className="text-sm">No se encontraron clientes.</p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-700 text-slate-400 text-xs uppercase tracking-wider bg-slate-800/40">
                    <th className="text-left px-4 py-3">Cédula / RIF</th>
                    <th className="text-left px-4 py-3">Nombre</th>
                    <th className="text-left px-4 py-3">Teléfono</th>
                    <th className="text-center px-4 py-3">Estado</th>
                    <th className="text-right px-4 py-3">Saldo Pendiente</th>
                    <th className="text-center px-4 py-3">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {customers.map((c) => (
                    <tr
                      key={c.id}
                      className="border-b border-slate-700/50 hover:bg-slate-700/30 transition-colors"
                    >
                      <td className="px-4 py-3 font-mono text-xs text-slate-300">
                        {c.tax_id || c.identification_number}
                      </td>
                      <td className="px-4 py-3 text-white text-sm">{c.name}</td>
                      <td className="px-4 py-3 text-slate-400 text-xs">{c.phone || '—'}</td>
                      <td className="px-4 py-3 text-center">
                        {c.blocked ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full
                            bg-red-900/50 text-red-300 text-xs font-medium border border-red-800/40">
                            🚫 Bloqueado
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full
                            bg-emerald-900/50 text-emerald-300 text-xs font-medium border border-emerald-800/40">
                            ✓ Activo
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {c.balance > 0 ? (
                          <span className="text-red-400 font-mono font-semibold text-sm">
                            {formatUSD(c.balance)}
                          </span>
                        ) : (
                          <span className="text-emerald-400 text-xs">Al día ✓</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-center gap-2">
                          <button
                            onClick={() => handleViewAccount(c.id)}
                            className="px-2.5 py-1 rounded-lg bg-slate-700 hover:bg-slate-600
                              text-slate-300 text-xs transition-colors"
                          >
                            Estado de Cuenta
                          </button>
                          <button
                            onClick={() => handleEdit(c)}
                            className="px-2.5 py-1 rounded-lg bg-indigo-900/50 hover:bg-indigo-800/60
                              text-indigo-300 text-xs transition-colors border border-indigo-800/40"
                          >
                            Editar
                          </button>
                          <button
                            onClick={() => setCreditCustomer(c)}
                            disabled={c.balance <= 0}
                            title={c.balance <= 0 ? 'Cliente al día' : undefined}
                            className="px-2.5 py-1 rounded-lg bg-emerald-900/50 hover:bg-emerald-800/60
                              text-emerald-300 text-xs transition-colors border border-emerald-800/40
                              disabled:opacity-30 disabled:cursor-not-allowed"
                          >
                            Abonar
                          </button>
                          <button
                            onClick={async () => {
                              if (!confirm(`¿${c.blocked ? 'Desbloquear' : 'Bloquear'} a "${c.name}"?`)) return
                              const res = await window.api.toggleCustomerBlock({ customerId: c.id })
                              if (res.success) loadCustomers(page, pageSize, applied)
                            }}
                            className={`px-2.5 py-1 rounded-lg text-xs transition-colors border
                              ${c.blocked
                                ? 'bg-emerald-900/50 hover:bg-emerald-800/60 text-emerald-300 border-emerald-800/40'
                                : 'bg-red-900/50 hover:bg-red-800/60 text-red-300 border-red-800/40'}`}
                          >
                            {c.blocked ? 'Desbloquear' : 'Bloquear'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={page}
              totalPages={totalPages}
              totalCount={total}
              pageSize={pageSize}
              onPageChange={(p) => setPage(Math.max(1, Math.min(totalPages, p)))}
              onPageSizeChange={(s) => { setPageSize(s); setPage(1) }}
            />
          </>
        )}
      </div>

      {/* Modal: Estado de Cuenta */}
      {(isLoadingAccount || accountData) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-3xl flex flex-col shadow-2xl max-h-[85vh]">
            <div className="px-5 py-4 border-b border-slate-700 flex items-center justify-between">
              <div>
                <p className="text-white font-semibold">Estado de Cuenta</p>
                {accountData && (
                  <p className="text-slate-400 text-xs mt-0.5">
                    {accountData.customer?.name} —
                    Saldo: <span className={accountData.customer?.balance > 0 ? 'text-red-400' : 'text-emerald-400'}>
                      {formatUSD(accountData.customer?.balance ?? 0)}
                    </span>
                  </p>
                )}
              </div>
              <button
                onClick={() => { setAccountData(null); setExpandedSale(null) }}
                className="text-slate-500 hover:text-white text-lg leading-none"
              >✕</button>
            </div>

            {isLoadingAccount ? (
              <div className="flex items-center justify-center py-12">
                <span className="w-6 h-6 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
              </div>
            ) : (
              <div className="overflow-y-auto flex-1 p-5 flex flex-col gap-6">

                {/* ── Sección 1: Compras realizadas ── */}
                <div>
                  <p className="text-slate-400 text-xs uppercase tracking-wider font-semibold mb-3">
                    Compras Realizadas
                  </p>
                  {accountData?.sales?.length === 0 ? (
                    <p className="text-slate-600 text-sm text-center py-4">Sin facturas registradas.</p>
                  ) : (
                    <div className="bg-slate-800/40 border border-slate-700/60 rounded-xl overflow-hidden">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="text-slate-500 uppercase tracking-wider border-b border-slate-700/60">
                            <th className="w-6 px-2 py-2.5" />
                            <th className="text-left px-2 py-2.5">Fecha</th>
                            <th className="text-left px-2 py-2.5">ID</th>
                            <th className="text-right px-2 py-2.5">Total</th>
                            <th className="text-right px-2 py-2.5">Crédito</th>
                            <th className="text-center px-2 py-2.5">Estado</th>
                          </tr>
                        </thead>
                        <tbody>
                          {accountData.sales.map((s) => (
                            <Fragment key={s.id}>
                              <tr
                                className={`border-b border-slate-700/30 cursor-pointer transition-colors ${
                                  expandedSale === s.id
                                    ? 'bg-slate-700/30'
                                    : 'hover:bg-slate-700/20'
                                }`}
                                onClick={() => setExpandedSale(expandedSale === s.id ? null : s.id)}
                              >
                                <td className="px-2 py-2.5 text-slate-500 text-center select-none">
                                  {s.items?.length > 0 ? (
                                    expandedSale === s.id ? '▼' : '▶'
                                  ) : (
                                    <span className="text-slate-700">·</span>
                                  )}
                                </td>
                                <td className="px-2 py-2.5 text-slate-400 font-mono whitespace-nowrap">
                                  {new Date(s.created_at).toLocaleDateString('es-VE')}
                                </td>
                                <td className="px-2 py-2.5 text-slate-500 font-mono">
                                  #{s.id.slice(0, 8).toUpperCase()}
                                </td>
                                <td className="px-2 py-2.5 text-right text-white font-mono font-semibold">
                                  {formatUSD(s.total_usd)}
                                </td>
                                <td className="px-2 py-2.5 text-right">
                                  {s.is_credit && s.credit_amount_usd > 0 ? (
                                    <span className="text-red-400 font-mono">{formatUSD(s.credit_amount_usd)}</span>
                                  ) : (
                                    <span className="text-slate-600">—</span>
                                  )}
                                </td>
                                <td className="px-2 py-2.5 text-center">
                                  <span className={`px-2 py-0.5 rounded-full text-xs border
                                    ${s.status === 'annulled'
                                      ? 'bg-red-900/50 text-red-400 border-red-700/50'
                                      : 'bg-emerald-900/50 text-emerald-400 border-emerald-700/50'}`}>
                                    {s.status === 'annulled' ? 'Anulada' : 'Completada'}
                                  </span>
                                </td>
                              </tr>
                              {expandedSale === s.id && s.items?.length > 0 && (
                                <tr key={`${s.id}-items`}>
                                  <td colSpan={6} className="px-4 pb-3 pt-1 bg-slate-900/30">
                                    <table className="w-full text-xs">
                                      <thead>
                                        <tr className="text-slate-600 uppercase tracking-wider">
                                          <th className="text-left py-1.5 pr-3 pl-8">Producto</th>
                                          <th className="text-right py-1.5 px-3">Cant.</th>
                                          <th className="text-right py-1.5 px-3">Precio</th>
                                          <th className="text-right py-1.5 pl-3">Total</th>
                                        </tr>
                                      </thead>
                                      <tbody>
                                        {s.items.map((item, i) => (
                                          <tr key={i} className="border-t border-slate-700/20">
                                            <td className="py-1.5 pr-3 pl-8 text-slate-300">{item.product_name}</td>
                                            <td className="py-1.5 px-3 text-right text-slate-400 font-mono">
                                              {item.quantity}
                                              {item.unit_type === 'kg' ? ' kg' : item.unit_type === 'lt' ? ' lt' : ''}
                                            </td>
                                            <td className="py-1.5 px-3 text-right text-slate-400 font-mono">
                                              {formatUSD(item.price_usd)}
                                              {item.unit_type !== 'unit' && (
                                                <span className="text-slate-600">/{item.unit_type}</span>
                                              )}
                                            </td>
                                            <td className="py-1.5 pl-3 text-right text-white font-mono font-semibold">
                                              {formatUSD(item.total_usd)}
                                            </td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </td>
                                </tr>
                              )}
                            </Fragment>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* ── Sección 2: Historial de Abonos ── */}
                <div>
                  <p className="text-slate-400 text-xs uppercase tracking-wider font-semibold mb-3">
                    Historial de Abonos
                  </p>
                  {accountData?.payments?.length === 0 ? (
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
                          {accountData.payments.map((p) => (
                            <tr key={p.id} className="border-b border-slate-700/30 hover:bg-slate-700/20">
                              <td className="px-4 py-2.5 text-slate-400 font-mono whitespace-nowrap">
                                {new Date(p.created_at).toLocaleDateString('es-VE')}
                              </td>
                              <td className="px-4 py-2.5 text-slate-300">
                                {PAYMENT_METHOD_LABELS[p.payment_method] || p.payment_method || p.type}
                              </td>
                              <td className="px-4 py-2.5 text-right text-white font-mono">
                                {formatUSD(p.amount_usd)}
                              </td>
                              <td className="px-4 py-2.5 text-right text-slate-400 font-mono">
                                {p.amount_bs > 0 ? formatVES(p.amount_bs) : '—'}
                              </td>
                              <td className="px-4 py-2.5 text-slate-500 font-mono">
                                {p.reference_code || '—'}
                              </td>
                              <td className="px-4 py-2.5 text-slate-500">
                                {p.cashier_name || '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: Editar cliente */}
      {editCustomer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-sm shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-700 flex items-center justify-between">
              <p className="text-white font-semibold text-sm">Editar Cliente</p>
              <button onClick={() => setEditCustomer(null)} className="text-slate-500 hover:text-white text-lg">✕</button>
            </div>
            <form onSubmit={handleSaveEdit} className="p-5 flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <label className="text-xs text-slate-400 uppercase tracking-wider">Cédula/RIF</label>
                <p className="text-slate-300 text-sm font-mono">
                  {editCustomer.tax_id || editCustomer.identification_number}
                </p>
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-xs text-slate-400 uppercase tracking-wider">Nombre *</label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  required
                  className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white
                    text-sm focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-xs text-slate-400 uppercase tracking-wider">Teléfono</label>
                <input
                  type="text"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white
                    text-sm focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-xs text-slate-400 uppercase tracking-wider">Email</label>
                <input
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white
                    text-sm focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
              </div>
              {saveError && <p className="text-red-400 text-xs">{saveError}</p>}
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setEditCustomer(null)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-600 text-slate-300
                    hover:bg-slate-700 transition-colors text-sm"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="flex-1 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white
                    font-semibold text-sm transition-colors disabled:opacity-40"
                >
                  {isSaving ? 'Guardando...' : 'Guardar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Gestión de crédito */}
      {creditCustomer && currentUser && (
        <CreditPaymentModal
          customer={creditCustomer}
          userId={currentUser.id}
          onClose={() => setCreditCustomer(null)}
          onSuccess={handleCreditSuccess}
        />
      )}
    </div>
  )
}