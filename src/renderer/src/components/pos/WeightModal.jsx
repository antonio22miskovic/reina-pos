import { useState, useEffect, useRef } from 'react'
import { useHotkeys } from 'react-hotkeys-hook'

/**
 * Modal de captura de peso para productos pesables (is_weighable=1).
 *
 * Comportamiento según estado de la balanza:
 *
 *   scaleConnected=true  → Modo balanza: espera el peso del hardware.
 *                          El cajero NO puede confirmar sin peso de la balanza.
 *                          Puede editar el valor recibido antes de confirmar.
 *                          Botón "Ingreso Manual" disponible como fallback.
 *
 *   scaleConnected=false → Modo manual: abre directamente con el input activo.
 *                          El cajero escribe el peso con el teclado.
 *                          No muestra spinner de espera.
 *
 * Props:
 *   productName    - Nombre del producto que se está pesando
 *   priceUsd       - Precio por kg del producto
 *   scaleConnected - true si hay balanza conectada, false si no
 *   onConfirm      - Callback(weight: number) al confirmar
 *   onCancel       - Callback al cancelar
 */
export default function WeightModal({ productName, priceUsd, scaleConnected, onConfirm, onCancel }) {
  // Peso recibido de la balanza (null = aún no llegó)
  const [scaleWeight, setScaleWeight] = useState(null)
  // Valor del input (string para manejar decimales mientras se escribe)
  const [inputValue, setInputValue]   = useState('')
  // true = modo manual activo (sin balanza o fallback)
  const [isManual, setIsManual]       = useState(!scaleConnected)
  // Error del puerto serie
  const [scaleError, setScaleError]   = useState(null)
  // true = esperando primer dato de la balanza
  const [isWaiting, setIsWaiting]     = useState(scaleConnected)

  const inputRef = useRef(null)

  // Peso efectivo para el cálculo: manual tiene prioridad si está activo
  const effectiveWeight = isManual
    ? (parseFloat(inputValue) || 0)
    : (scaleWeight ?? 0)

  const subtotal   = Math.round(effectiveWeight * priceUsd * 100) / 100
  const canConfirm = effectiveWeight > 0

  // Suscribe al evento de peso solo si hay balanza conectada
  useEffect(() => {
    if (!scaleConnected) return

    const unsub = window.api.onWeightUpdate((w) => {
      setScaleWeight(w)
      setIsWaiting(false)
      setScaleError(null)
      // Sincroniza el input con el peso recibido para que el cajero pueda editarlo
      setInputValue(w.toFixed(3))
    })

    const unsubErr = window.api.onScaleError((err) => {
      setScaleError(err)
      setIsWaiting(false)
    })

    return () => {
      unsub()
      unsubErr()
    }
  }, [scaleConnected])

  // Enfoca el input al montar si es modo manual, o cuando se activa el modo manual
  useEffect(() => {
    if (isManual) {
      setTimeout(() => inputRef.current?.focus(), 50)
    }
  }, [isManual])

  // Enter: confirma si hay peso válido
  useHotkeys('enter', (e) => {
    e.preventDefault()
    if (canConfirm) handleConfirm()
  }, { enableOnFormTags: false })

  // ESC: cancela
  useHotkeys('escape', (e) => {
    e.preventDefault()
    onCancel()
  }, { enableOnFormTags: true })

  function handleConfirm() {
    if (!canConfirm) return
    onConfirm(Math.round(effectiveWeight * 1000) / 1000)
  }

  // Cambia a modo manual y pre-llena con el peso de la balanza si ya llegó
  function handleSwitchToManual() {
    setIsManual(true)
    if (scaleWeight !== null && !inputValue) {
      setInputValue(scaleWeight.toFixed(3))
    }
  }

  // ── Determina el estado visual del display ────────────────────────────────
  const displayState = (() => {
    if (isManual)                          return 'manual'
    if (scaleError)                        return 'error'
    if (isWaiting)                         return 'waiting'
    if (scaleWeight !== null)              return 'received'
    return 'waiting'
  })()

  const displayBg = {
    manual:   'bg-indigo-950/30 border-indigo-800/50',
    error:    'bg-red-950/40 border-red-800/50',
    waiting:  'bg-slate-800/60 border-slate-700',
    received: 'bg-emerald-950/40 border-emerald-800/50'
  }[displayState]

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-sm shadow-2xl">

        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-700">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <span className="text-2xl">⚖️</span>
              <div>
                <p className="text-white font-semibold text-sm">Captura de Peso</p>
                <p className="text-slate-400 text-xs mt-0.5 truncate max-w-[180px]">{productName}</p>
              </div>
            </div>
            {/* Badge de estado de la balanza */}
            <div className={`flex items-center gap-1.5 px-2 py-1 rounded-full text-xs
              ${scaleConnected
                ? 'bg-emerald-900/50 text-emerald-400 border border-emerald-800/50'
                : 'bg-slate-800 text-slate-500 border border-slate-700'}`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${scaleConnected ? 'bg-emerald-400' : 'bg-slate-600'}`} />
              {scaleConnected ? 'Balanza conectada' : 'Sin balanza'}
            </div>
          </div>
        </div>

        <div className="px-6 py-5 flex flex-col gap-4">

          {/* Display principal */}
          <div className={`rounded-xl p-5 text-center border ${displayBg}`}>

            {displayState === 'waiting' && (
              <>
                <div className="flex items-center justify-center gap-2 mb-2">
                  <span className="w-4 h-4 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
                  <span className="text-slate-400 text-sm">Esperando balanza...</span>
                </div>
                <p className="text-slate-600 text-xs">Coloca el producto sobre la balanza</p>
              </>
            )}

            {displayState === 'error' && (
              <>
                <p className="text-red-400 text-sm font-semibold mb-1">⚠ Error de balanza</p>
                <p className="text-red-400/70 text-xs mb-2">{scaleError}</p>
                <p className="text-amber-400 text-xs">Usa el ingreso manual para continuar</p>
              </>
            )}

            {displayState === 'received' && (
              <>
                <p className="text-emerald-400 text-xs mb-2 uppercase tracking-wider">Peso detectado</p>
                {/* Input editable con el peso recibido */}
                <div className="flex items-center justify-center gap-2">
                  <input
                    ref={inputRef}
                    type="number"
                    min="0.001"
                    step="0.001"
                    value={inputValue}
                    onChange={(e) => setInputValue(e.target.value)}
                    className="w-36 bg-slate-800/80 border border-emerald-700/50 rounded-lg px-3 py-2
                      text-white text-3xl font-mono text-center focus:outline-none focus:ring-2
                      focus:ring-emerald-500"
                  />
                  <span className="text-slate-400 text-xl font-mono">kg</span>
                </div>
                <p className="text-slate-600 text-xs mt-2">Puedes editar el valor si es necesario</p>
              </>
            )}

            {displayState === 'manual' && (
              <>
                <p className="text-indigo-300 text-xs mb-2 uppercase tracking-wider">
                  {scaleConnected ? 'Ingreso Manual (fallback)' : 'Ingreso Manual'}
                </p>
                <div className="flex items-center justify-center gap-2">
                  <input
                    ref={inputRef}
                    type="number"
                    min="0.001"
                    step="0.001"
                    value={inputValue}
                    onChange={(e) => setInputValue(e.target.value)}
                    placeholder="0.000"
                    autoFocus
                    className="w-36 bg-slate-800 border border-indigo-700/50 rounded-lg px-3 py-2
                      text-white text-3xl font-mono text-center focus:outline-none focus:ring-2
                      focus:ring-indigo-500"
                  />
                  <span className="text-slate-400 text-xl font-mono">kg</span>
                </div>
                <p className="text-slate-600 text-xs mt-2">Escribe el peso y presiona Enter</p>
              </>
            )}
          </div>

          {/* Subtotal calculado */}
          {canConfirm && (
            <div className="flex items-center justify-between bg-slate-800/50 rounded-lg px-4 py-2.5">
              <span className="text-slate-400 text-sm">
                {effectiveWeight.toFixed(3)} kg × ${priceUsd.toFixed(2)}/kg
              </span>
              <span className="text-white font-mono font-bold text-lg">
                ${subtotal.toFixed(2)}
              </span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 pb-6 flex flex-col gap-2">
          {/* Botón de ingreso manual: solo si hay balanza y no está ya en modo manual */}
          {scaleConnected && !isManual && (
            <button
              onClick={handleSwitchToManual}
              className="w-full py-2 rounded-lg border border-slate-600 text-slate-400
                hover:text-white hover:bg-slate-700 transition-colors text-xs"
            >
              ✏️ Ingreso Manual (balanza no responde)
            </button>
          )}

          <div className="flex gap-3">
            <button
              onClick={onCancel}
              className="flex-1 py-3 rounded-xl border border-slate-600 text-slate-300
                hover:bg-slate-700 transition-colors text-sm"
            >
              Cancelar (ESC)
            </button>
            <button
              onClick={handleConfirm}
              disabled={!canConfirm}
              className="flex-[2] py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white
                font-bold text-sm transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {canConfirm
                ? `Confirmar ${effectiveWeight.toFixed(3)} kg (Enter)`
                : 'Ingresa el peso'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}