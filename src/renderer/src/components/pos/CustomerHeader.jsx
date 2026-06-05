import { useState, useRef, useEffect } from 'react'
import { useAppStore } from '../../store/appStore'
import { formatUSD } from '../../utils/currency'

/**
 * CustomerHeader — Identificacion de cliente en el POS.
 *
 * Flujo:
 *   - Al montar (inicio de venta) muestra un modal de identificacion
 *   - Cajero escribe la Cedula/RIF y presiona Enter
 *   - Si existe: carga nombre, cedula y saldo automaticamente
 *   - Si no existe: muestra campos para registrarlo (nombre obligatorio, telefono opcional)
 *   - "Continuar sin cliente" siempre disponible
 *   - Una vez identificado: muestra barra compacta con datos + boton Cambiar
 */
export default function CustomerHeader() {
  const activeCustomer = useAppStore((s) => s.activeCustomer)
  const setActiveCustomer = useAppStore((s) => s.setActiveCustomer)

  // Controla si el modal de identificacion esta abierto
  const [modalOpen, setModalOpen] = useState(false)

  // Estado del formulario dentro del modal
  const [taxId, setTaxId]       = useState('')
  const [isSearching, setIsSearching] = useState(false)
  const [notFound, setNotFound] = useState(false)
  const [foundCustomer, setFoundCustomer] = useState(null)

  // Campos de registro rapido
  const [newName, setNewName]   = useState('')
  const [newPhone, setNewPhone] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [saveError, setSaveError] = useState(null)

  const taxIdRef  = useRef(null)
  const nameRef   = useRef(null)

  // Enfoca el input de cedula al abrir el modal
  useEffect(() => {
    if (modalOpen) {
      setTimeout(() => taxIdRef.current?.focus(), 50)
    }
  }, [modalOpen])

  // Enfoca el campo nombre cuando aparece el formulario de registro
  useEffect(() => {
    if (notFound) {
      setTimeout(() => nameRef.current?.focus(), 50)
    }
  }, [notFound])

  // Busca el cliente por Cedula/RIF
  async function handleSearch() {
    const trimmed = taxId.trim()
    if (!trimmed) return

    setIsSearching(true)
    setNotFound(false)
    setFoundCustomer(null)
    setSaveError(null)

    const res = await window.api.getCustomerByTaxId({ taxId: trimmed })
    setIsSearching(false)

    if (res.success && res.data) {
      // Cliente encontrado: lo muestra para confirmar
      setFoundCustomer(res.data)
      setNotFound(false)
    } else {
      // No existe: muestra formulario de registro
      setNotFound(true)
      setFoundCustomer(null)
    }
  }

  // Confirma el cliente encontrado y cierra el modal
  function handleConfirmFound() {
    setActiveCustomer(foundCustomer)
    closeModal()
  }

  // Registra el cliente nuevo, lo activa y cierra el modal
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
      closeModal()
    } else {
      setSaveError(res.error || 'Error al registrar el cliente.')
    }
  }

  // Continua sin cliente
  function handleSkip() {
    setActiveCustomer(null)
    closeModal()
  }

  // Cierra el modal y resetea el estado interno
  function closeModal() {
    setModalOpen(false)
    setTaxId('')
    setNotFound(false)
    setFoundCustomer(null)
    setNewName('')
    setNewPhone('')
    setSaveError(null)
  }

  // Cambia el cliente (reabre el modal)
  function handleChange() {
    setActiveCustomer(null)
    setModalOpen(true)
  }

  // ── Barra compacta cuando hay cliente identificado ────────────────────────
  if (activeCustomer) {
    return (
      <div className="flex items-center justify-between bg-indigo-950/40 border border-indigo-800/50
        rounded-xl px-4 py-2.5 mb-3">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-indigo-400 text-base flex-shrink-0">👤</span>
          <div className="min-w-0">
            <p className="text-white text-sm font-semibold truncate">{activeCustomer.name}</p>
            <p className="text-indigo-300 text-xs font-mono">
              {activeCustomer.tax_id || activeCustomer.identification_number}
            </p>
          </div>
          {activeCustomer.blocked && (
            <div className="flex-shrink-0 px-2 py-0.5 rounded-full bg-red-900/50 border border-red-700/50">
              <span className="text-red-300 text-xs font-mono">🚫 Bloqueado</span>
            </div>
          )}
          {activeCustomer.balance > 0 && (
            <div className="flex-shrink-0 px-2 py-0.5 rounded-full bg-red-900/50 border border-red-700/50">
              <span className="text-red-300 text-xs font-mono">
                Debe: {formatUSD(activeCustomer.balance)}
              </span>
            </div>
          )}
        </div>
        <button
          onClick={handleChange}
          className="text-slate-500 hover:text-slate-300 text-xs transition-colors flex-shrink-0 ml-2"
        >
          ✕ Cambiar
        </button>
      </div>
    )
  }

  // ── Barra de invitacion cuando no hay cliente ─────────────────────────────
  return (
    <>
      <button
        onClick={() => setModalOpen(true)}
        className="w-full flex items-center gap-2 bg-slate-800/40 border border-slate-700
          border-dashed rounded-xl px-4 py-2.5 mb-3 text-slate-500 hover:text-slate-300
          hover:border-slate-600 hover:bg-slate-800/60 transition-colors text-xs"
      >
        <span>👤</span>
        <span>Identificar cliente (opcional)</span>
        <span className="ml-auto text-slate-600">clic para buscar</span>
      </button>

      {/* Modal de identificacion */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-md shadow-2xl">

            {/* Header del modal */}
            <div className="px-6 py-4 border-b border-slate-700 flex items-center justify-between">
              <div>
                <p className="text-white font-semibold">Identificar Cliente</p>
                <p className="text-slate-400 text-xs mt-0.5">
                  Ingresa la Cédula o RIF para buscar o registrar
                </p>
              </div>
              <button
                onClick={handleSkip}
                className="text-slate-500 hover:text-white text-lg leading-none"
              >✕</button>
            </div>

            <div className="px-6 py-5 flex flex-col gap-4">

              {/* Input de Cedula/RIF */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs text-slate-400 uppercase tracking-wider">
                  Cédula / RIF *
                </label>
                <div className="flex gap-2">
                  <input
                    ref={taxIdRef}
                    type="text"
                    value={taxId}
                    onChange={(e) => {
                      setTaxId(e.target.value)
                      setNotFound(false)
                      setFoundCustomer(null)
                      setSaveError(null)
                    }}
                    onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                    placeholder="V-12345678 / J-87654321"
                    className="flex-1 bg-slate-800 border border-slate-600 rounded-lg px-3 py-2.5
                      text-white text-sm placeholder-slate-500 focus:outline-none focus:ring-2
                      focus:ring-indigo-500 transition-colors font-mono"
                  />
                  <button
                    type="button"
                    onClick={handleSearch}
                    disabled={isSearching || !taxId.trim()}
                    className="px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white
                      text-sm font-semibold transition-colors disabled:opacity-40"
                  >
                    {isSearching ? (
                      <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin block" />
                    ) : 'Buscar'}
                  </button>
                </div>
              </div>

              {/* Cliente encontrado */}
              {foundCustomer && (
                <div className={`bg-emerald-950/40 border rounded-xl p-4
                  ${foundCustomer.blocked
                    ? 'border-red-800/50'
                    : 'border-emerald-800/50'}`}>
                  <p className="text-emerald-400 text-xs font-semibold uppercase tracking-wider mb-2">
                    ✓ Cliente encontrado
                  </p>
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-white font-semibold">{foundCustomer.name}</p>
                      <p className="text-slate-400 text-xs font-mono mt-0.5">
                        {foundCustomer.tax_id || foundCustomer.identification_number}
                      </p>
                      {foundCustomer.phone && (
                        <p className="text-slate-500 text-xs mt-0.5">{foundCustomer.phone}</p>
                      )}
                    </div>
                    <div className="text-right flex flex-col gap-1">
                      {foundCustomer.blocked && (
                        <span className="text-red-400 text-xs font-semibold">🚫 Bloqueado</span>
                      )}
                      {foundCustomer.balance > 0 && (
                        <>
                          <p className="text-red-400 text-xs">Saldo pendiente</p>
                          <p className="text-red-300 font-mono font-bold">
                            {formatUSD(foundCustomer.balance)}
                          </p>
                        </>
                      )}
                    </div>
                  </div>
                  <button
                    onClick={foundCustomer.blocked
                      ? () => alert('El cliente está bloqueado. No se pueden realizar ventas.')
                      : handleConfirmFound}
                    className={`mt-3 w-full py-2.5 rounded-lg font-semibold text-sm transition-colors
                      ${foundCustomer.blocked
                        ? 'bg-red-900/50 text-red-300 cursor-not-allowed border border-red-800/40'
                        : 'bg-emerald-600 hover:bg-emerald-500 text-white'}`}
                  >
                    {foundCustomer.blocked ? '🚫 Cliente Bloqueado' : 'Confirmar y Continuar'}
                  </button>
                </div>
              )}

              {/* Cliente no encontrado: formulario de registro rapido */}
              {notFound && (
                <form onSubmit={handleRegister} className="flex flex-col gap-3">
                  <div className="bg-amber-950/30 border border-amber-800/40 rounded-lg px-3 py-2">
                    <p className="text-amber-400 text-xs">
                      No se encontró ningún cliente con esa Cédula/RIF.
                      Completa los datos para registrarlo:
                    </p>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs text-slate-400 uppercase tracking-wider">
                      Nombre completo *
                    </label>
                    <input
                      ref={nameRef}
                      type="text"
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="Nombre y apellido"
                      required
                      className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2.5
                        text-white text-sm placeholder-slate-500 focus:outline-none focus:ring-2
                        focus:ring-indigo-500 transition-colors"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs text-slate-400 uppercase tracking-wider">
                      Teléfono <span className="text-slate-600 normal-case">(opcional)</span>
                    </label>
                    <input
                      type="text"
                      value={newPhone}
                      onChange={(e) => setNewPhone(e.target.value)}
                      placeholder="0414-1234567"
                      className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2.5
                        text-white text-sm placeholder-slate-500 focus:outline-none focus:ring-2
                        focus:ring-indigo-500 transition-colors"
                    />
                  </div>

                  {saveError && (
                    <p className="text-red-400 text-xs bg-red-950/40 border border-red-800/40
                      rounded-lg px-3 py-2">{saveError}</p>
                  )}

                  <button
                    type="submit"
                    disabled={isSaving || !newName.trim()}
                    className="w-full py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white
                      font-semibold text-sm transition-colors disabled:opacity-40"
                  >
                    {isSaving ? 'Registrando...' : 'Registrar y Continuar'}
                  </button>
                </form>
              )}

              {/* Separador */}
              <div className="flex items-center gap-3">
                <div className="flex-1 h-px bg-slate-700" />
                <span className="text-slate-600 text-xs">o</span>
                <div className="flex-1 h-px bg-slate-700" />
              </div>

              {/* Continuar sin cliente */}
              <button
                onClick={handleSkip}
                className="w-full py-2.5 rounded-lg border border-slate-600 text-slate-400
                  hover:text-white hover:bg-slate-700 transition-colors text-sm"
              >
                Continuar sin identificar cliente
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}