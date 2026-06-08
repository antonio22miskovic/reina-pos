import { useState, useEffect, useRef } from 'react'
import { useHotkeys } from 'react-hotkeys-hook'

export default function SupervisorAuthModal({ item, onAuthorized, onCancel, isClearAll }) {
  const [code, setCode] = useState('')
  const [error, setError] = useState(null)
  const [isVerifying, setIsVerifying] = useState(false)
  const inputRef = useRef(null)

  useEffect(() => {
    setTimeout(() => inputRef.current?.focus(), 50)
  }, [])

  useHotkeys('enter', async (e) => {
    e.preventDefault()
    if (!code.trim() || isVerifying) return
    await handleVerify()
  }, { enableOnFormTags: false })

  useHotkeys('escape', (e) => {
    e.preventDefault()
    onCancel()
  }, { enableOnFormTags: true })

  async function handleVerify() {
    if (!code.trim() || isVerifying) return
    setIsVerifying(true)
    setError(null)

    const res = await window.api.verifyVoidCode({ voidCode: code.trim() })

    if (res.success) {
      if (!isClearAll) {
        await window.api.logVoid({
          productId: item.id,
          productName: item.name,
          quantity: item.quantity,
          voidedBy: res.data.id
        })
      }
      onAuthorized(res.data)
    } else {
      setError(res.error || 'Código inválido')
      setCode('')
      setTimeout(() => inputRef.current?.focus(), 100)
    }

    setIsVerifying(false)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-sm shadow-2xl">

        <div className="px-6 py-4 border-b border-slate-700">
          <div className="flex items-center gap-3">
            <span className="text-2xl">🔐</span>
            <div>
              <p className="text-white font-semibold text-sm">Autorización de Supervisor</p>
              <p className="text-slate-400 text-xs mt-0.5">
                {isClearAll ? 'Vaciar carrito completo' : 'Eliminar producto del carrito'}
              </p>
            </div>
          </div>
        </div>

        <div className="px-6 py-5 flex flex-col gap-4">

          <div className="bg-slate-800/50 rounded-xl p-4 border border-slate-700">
            <div className="flex items-center justify-between">
              <div className="min-w-0 flex-1">
                <p className="text-white text-sm font-medium truncate">{item.name}</p>
                <p className="text-slate-400 text-xs mt-0.5">
                  {isClearAll
                    ? `Total: ${item.quantity} ítems en el carrito`
                    : `Cantidad: ${item.quantity.toFixed(3)} ${item.unit_type === 'unit' ? 'uds' : item.unit_type}`}
                </p>
              </div>
              <span className="text-red-400 text-lg font-mono font-bold ml-3">✕</span>
            </div>
          </div>

          <div className="rounded-xl p-5 text-center border bg-slate-800/60 border-slate-700">
            <p className="text-indigo-300 text-xs mb-3 uppercase tracking-wider">
              Código de Supervisor
            </p>
            <input
              ref={inputRef}
              type="text"
              value={code}
              onChange={(e) => { setCode(e.target.value); setError(null) }}
              placeholder="Escanea o escribe el código..."
              autoFocus
              className="w-full bg-slate-800 border border-indigo-700/50 rounded-lg px-3 py-2.5
                text-white text-lg font-mono text-center focus:outline-none focus:ring-2
                focus:ring-indigo-500 placeholder:text-base"
            />
            {error && (
              <p className="text-red-400 text-xs mt-2">{error}</p>
            )}
            <p className="text-slate-600 text-xs mt-2">
              El supervisor debe pasar su código por el escáner
            </p>
          </div>
        </div>

        <div className="px-6 pb-6 flex gap-3">
          <button
            onClick={onCancel}
            className="flex-1 py-3 rounded-xl border border-slate-600 text-slate-300
              hover:bg-slate-700 transition-colors text-sm"
          >
            Cancelar (ESC)
          </button>
          <button
            onClick={handleVerify}
            disabled={!code.trim() || isVerifying}
            className="flex-[2] py-3 rounded-xl bg-amber-600 hover:bg-amber-500 text-white
              font-bold text-sm transition-colors disabled:opacity-40 disabled:cursor-not-allowed
              flex items-center justify-center gap-2"
          >
            {isVerifying ? (
              <>
                <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                Verificando...
              </>
            ) : 'Autorizar (Enter)'}
          </button>
        </div>
      </div>
    </div>
  )
}
