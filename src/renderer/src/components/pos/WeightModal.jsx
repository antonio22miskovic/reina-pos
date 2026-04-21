import { useState, useEffect, useRef } from 'react'
import { useHotkeys } from 'react-hotkeys-hook'

/**
 * Modal de captura de peso para productos pesables.
 * Se abre automáticamente cuando el cajero agrega un producto con is_weighable=1.
 *
 * Flujo:
 *   1. Muestra "Esperando balanza..." y escucha scale:weight-update
 *   2. Cuando llega el peso, lo muestra y habilita "Confirmar"
 *   3. El cajero puede editar el peso manualmente o usar "Ingreso Manual"
 *   4. Al confirmar, llama onConfirm(weight) para agregar al carrito con esa cantidad
 *
 * Props:
 *   productName - Nombre del producto que se está pesando
 *   priceUsd    - Precio por kg del producto
 *   onConfirm   - Callback(weight: number) al confirmar el peso
 *   onCancel    - Callback al cancelar
 */
export default function WeightModal({ productName, priceUsd, onConfirm, onCancel }) {
  const [weight, setWeight]           = useState(null)
  const [manualInput, setManualInput] = useState('')
  const [isManual, setIsManual]       = useState(false)
  const [isWaiting, setIsWaiting]     = useState(true)
  const [scaleError, setScaleError]   = useState(null)

  const manualRef = useRef(null)

  // Calcula el subtotal en tiempo real
  const effectiveWeight = isManual
    ? (parseFloat(manualInput) || 0)
    : (weight ?? 0)
  const subtotal = Math.round(effectiveWeight * priceUsd * 100) / 100
  const canConfirm = effectiveWeight > 0

  // Suscribe al evento de peso de la balanza al montar el modal
  useEffect(() => {
    const unsub = window.api.onWeightUpdate((w) => {
      setWeight(w)
      setIsWaiting(false)
      setScaleError(null)
    })

    const unsubErr = window.api.onScaleError((err) => {
      setScaleError(err)
      setIsWaiting(false)
    })

    // Limpia las suscripciones al desmontar
    return () => {
      unsub()
      unsubErr()
    }
  }, [])

  // Enfoca el input manual cuando se activa el modo manual
  useEffect(() => {
    if (isManual) {
      setTimeout(() => manualRef.current?.focus(), 50)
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
    onConfirm(effectiveWeight)
  }

  function handleSwitchToManual() {
    setIsManual(true)
    // Pre-llena con el peso de la balanza si ya llegó
    if (weight !== null) {
      setManualInput(weight.toFixed(3))
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-sm shadow-2xl">

        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-700">
          <div className="flex items-center gap-3">
            <span className="text-2xl">⚖️</span>
            <div>
              <p className="text-white font-semibold text-sm">Captura de Peso</p>
              <p className="text-slate-400 text-xs mt-0.5 truncate max-w-[220px]">{productName}</p>
            </div>
          </div>
        </div>

        <div className="px-6 py-5 flex flex-col gap-4">

          {/* Display del peso */}
          <div className={`rounded-xl p-5 text-center border
            ${isWaiting && !scaleError
              ? 'bg-slate-800/60 border-slate-700'
              : scaleError
                ? 'bg-red-950/40 border-red-800/50'
                : 'bg-emerald-950/40 border-emerald-800/50'}`}
          >
            {isWaiting && !isManual && !scaleError ? (
              <>
                <div className="flex items-center justify-center gap-2 mb-2">
                  <span className="w-4 h-4 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
                  <span className="text-slate-400 text-sm">Esperando balanza...</span>
                </div>
                <p className="text-slate-600 text-xs">Coloca el producto sobre la balanza</p>
              </>
            ) : scaleError && !isManual ? (
              <>
                <p className="text-red-400 text-sm font-semibold mb-1">Error de balanza</p>
                <p className="text-red-400/70 text-xs">{scaleError}</p>
              </>
            ) : isManual ? (
              <>
                <p className="text-slate-400 text-xs mb-2 uppercase tracking-wider">Ingreso Manual</p>
                <div className="flex items-center justify-center gap-2">
                  <input
                    ref={manualRef}
                    type="number"
                    min="0.001"
                    step="0.001"
                    value={manualInput}
                    onChange={(e) => setManualInput(e.target.value)}
                    placeholder="0.000"
                    className="w-32 bg-slate-800 border border-slate-600 rounded-lg px-3 py-2
                      text-white text-2xl font-mono text-center focus:outline-none focus:ring-2
                      focus:ring-indigo-500"
                  />
                  <span className="text-slate-400 text-lg font-mono">kg</span>
                </div>
              </>
            ) : (
              <>
                <p className="text-emerald-400 text-xs mb-1 uppercase tracking-wider">Peso detectado</p>
                <p className="text-white font-mono font-bold text-4xl">
                  {weight?.toFixed(3)}
                  <span className="text-slate-400 text-xl ml-1">kg</span>
                </p>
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

          {/* Error de balanza con opción de ingreso manual */}
          {scaleError && !isManual && (
            <p className="text-amber-400 text-xs text-center">
              Usa el ingreso manual para continuar
            </p>
          )}
        </div>

        {/* Footer con botones */}
        <div className="px-6 pb-6 flex flex-col gap-2">
          {/* Botón de ingreso manual (solo si no está en modo manual) */}
          {!isManual && (
            <button
              onClick={handleSwitchToManual}
              className="w-full py-2 rounded-lg border border-slate-600 text-slate-400
                hover:text-white hover:bg-slate-700 transition-colors text-xs"
            >
              ✏️ Ingreso Manual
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
              Confirmar (Enter)
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
