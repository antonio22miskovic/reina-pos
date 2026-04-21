import { useState, useRef } from 'react'
import { useAppStore } from '../../store/appStore'
import { formatUSD } from '../../utils/currency'

/**
 * Componente de identificación de cliente en el POS.
 * Flujo:
 *   1. Cajero escribe la Cédula/RIF y presiona Enter o sale del campo
 *   2. Si el cliente existe → muestra nombre y saldo
 *   3. Si no existe → muestra campos para registrarlo al momento
 *   4. El customerId queda en appStore disponible para el PaymentModal
 */
export default function CustomerHeader() {
  const activeCustomer = useAppStore((s) => s.activeCustomer)
  const setActiveCustomer = useAppStore((s) => s.setActiveCustomer)

  const [taxId, setTaxId] = useState('')
  const [isSearching, setIsSearching] = useState(false)
  const [notFound, setNotFound] = useState(false)

  // Campos para registro rápido cuando el cliente no existe
  const [newName, setNewName] = useState('')
  const [newPhone, setNewPhone] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [saveError, setSaveError] = useState(null)

  const taxIdRef = useRef(null)

  // Busca el cliente por Cédula/RIF
  async function handleSearch() {
    const trimmed = taxId.trim()
    if (!trimmed) return

    setIsSearching(true)
    setNotFound(false)
    setSaveError(null)

    const res = await window.api.getCustomerByTaxId({ taxId: trimmed })
    setIsSearching(false)

    if (res.success && res.data) {
      // Cliente encontrado: lo activa en el store
      setActiveCustomer(res.data)
      setNotFound(false)
    } else {
      // No existe: muestra formulario de registro rápido
      setNotFound(true)
      setActiveCustomer(null)
    }
  }

  // Registra el cliente nuevo y lo activa
  async function handleRegister(e) {
    e.preventDefault()
    if (!newName.trim()) return

    setIsSaving(true)
    setSaveError(null)

    const res = await window.api.upsertCustomer({
      taxId: taxId.trim(),
      name: newName.trim(),
      phone: newPhone.trim() || null
    })

    setIsSaving(false)

    if (res.success) {
      setActiveCustomer(res.data)
      setNotFound(false)
      setNewName('')
      setNewPhone('')
    } else {
      setSaveError(res.error || 'Error al registrar el cliente.')
    }
  }

  // Limpia el cliente activo y resetea el formulario
  function handleClear() {
    setActiveCustomer(null)
    setTaxId('')
    setNotFound(false)
    setNewName('')
    setNewPhone('')
    setSaveError(null)
    taxIdRef.current?.focus()
  }

  // ── Cliente ya identificado ───────────────────────────────────────────────
  if (activeCustomer) {
    return (
      <div className="flex items-center justify-between bg-indigo-950/40 border border-indigo-800/50
        rounded-xl px-4 py-2.5 mb-3">
        <div className="flex items-center gap-3">
          <span className="text-indigo-400 text-lg">👤</span>
          <div>
            <p className="text-white text-sm font-semibold">{activeCustomer.name}</p>
            <p className="text-indigo-300 text-xs font-mono">{activeCustomer.tax_id}</p>
          </div>
          {activeCustomer.balance > 0 && (
            <div className="ml-2 px-2 py-0.5 rounded-full bg-red-900/50 border border-red-700/50">
              <span className="text-red-300 text-xs font-mono">
                Debe: {formatUSD(activeCustomer.balance)}
              </span>
            </div>
          )}
        </div>
        <button
          onClick={handleClear}
          className="text-slate-500 hover:text-slate-300 text-xs transition-colors"
        >
          ✕ Cambiar
        </button>
      </div>
    )
  }

  // ── Formulario de búsqueda / registro ─────────────────────────────────────
  return (
    <div className="mb-3">
      {/* Input de Cédula/RIF */}
      <div className="flex gap-2">
        <input
          ref={taxIdRef}
          type="text"
          value={taxId}
          onChange={(e) => {
            setTaxId(e.target.value)
            setNotFound(false)
            setSaveError(null)
          }}
          onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
          onBlur={handleSearch}
          placeholder="Cédula/RIF del cliente (opcional)"
          className="flex-1 bg-slate-800/60 border border-slate-700 rounded-lg px-3 py-2
            text-white text-xs placeholder-slate-500 focus:outline-none focus:ring-1
            focus:ring-indigo-500 transition-colors font-mono"
        />
        {isSearching && (
          <div className="flex items-center px-2">
            <span className="w-4 h-4 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
          </div>
        )}
      </div>

      {/* Formulario de registro rápido si el cliente no existe */}
      {notFound && (
        <form
          onSubmit={handleRegister}
          className="mt-2 bg-slate-800/60 border border-slate-700 rounded-lg p-3 flex flex-col gap-2"
        >
          <p className="text-amber-400 text-xs">
            Cliente no encontrado. Regístralo ahora:
          </p>
          <div className="flex gap-2">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Nombre completo *"
              required
              autoFocus
              className="flex-1 bg-slate-800 border border-slate-600 rounded-lg px-3 py-1.5
                text-white text-xs placeholder-slate-500 focus:outline-none focus:ring-1
                focus:ring-indigo-500 transition-colors"
            />
            <input
              type="text"
              value={newPhone}
              onChange={(e) => setNewPhone(e.target.value)}
              placeholder="Teléfono (opcional)"
              className="w-36 bg-slate-800 border border-slate-600 rounded-lg px-3 py-1.5
                text-white text-xs placeholder-slate-500 focus:outline-none focus:ring-1
                focus:ring-indigo-500 transition-colors"
            />
          </div>
          {saveError && <p className="text-red-400 text-xs">{saveError}</p>}
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={isSaving || !newName.trim()}
              className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white
                text-xs font-semibold transition-colors disabled:opacity-40"
            >
              {isSaving ? 'Guardando...' : 'Registrar y Continuar'}
            </button>
            <button
              type="button"
              onClick={handleClear}
              className="px-3 py-1.5 rounded-lg border border-slate-600 text-slate-400
                hover:text-white text-xs transition-colors"
            >
              Cancelar
            </button>
          </div>
        </form>
      )}
    </div>
  )
}