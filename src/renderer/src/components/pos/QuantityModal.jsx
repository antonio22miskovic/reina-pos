import { useState, useEffect, useRef } from 'react'
import { useHotkeys } from 'react-hotkeys-hook'

const PRESETS = [0.5, 1, 2, 5]

const UNIT_CONFIG = {
  kg: { icon: '⚖️', title: 'Captura de Peso', label: 'kg', hasScale: true },
  lt: { icon: '🧴', title: 'Venta a Granel', label: 'lt', hasScale: false }
}

export default function QuantityModal({ unitType, productName, priceUsd, scaleConnected, onConfirm, onCancel }) {
  const cfg = UNIT_CONFIG[unitType] || UNIT_CONFIG.kg

  const [scaleWeight, setScaleWeight] = useState(null)
  const [inputValue, setInputValue]   = useState('')
  const [isManual, setIsManual]       = useState(!scaleConnected || !cfg.hasScale)
  const [scaleError, setScaleError]   = useState(null)
  const [isWaiting, setIsWaiting]     = useState(scaleConnected && cfg.hasScale)

  const inputRef = useRef(null)

  const effectiveWeight = isManual
    ? (parseFloat(inputValue) || 0)
    : (scaleWeight ?? 0)

  const subtotal   = Math.round(effectiveWeight * priceUsd * 100) / 100
  const canConfirm = effectiveWeight > 0

  useEffect(() => {
    if (!scaleConnected || !cfg.hasScale) return

    const unsub = window.api.onWeightUpdate((w) => {
      setScaleWeight(w)
      setIsWaiting(false)
      setScaleError(null)
      setInputValue(w.toFixed(3))
    })

    const unsubErr = window.api.onScaleError((err) => {
      setScaleError(err)
      setIsWaiting(false)
    })

    return () => { unsub(); unsubErr() }
  }, [scaleConnected, cfg.hasScale])

  useEffect(() => {
    if (isManual) setTimeout(() => inputRef.current?.focus(), 50)
  }, [isManual])

  useHotkeys('enter', (e) => {
    e.preventDefault()
    if (canConfirm) handleConfirm()
  }, { enableOnFormTags: false })

  useHotkeys('escape', (e) => {
    e.preventDefault()
    onCancel()
  }, { enableOnFormTags: true })

  useHotkeys('f1', (e) => { e.preventDefault(); handlePresetConfirm(PRESETS[0]) })
  useHotkeys('f2', (e) => { e.preventDefault(); handlePresetConfirm(PRESETS[1]) })
  useHotkeys('f3', (e) => { e.preventDefault(); handlePresetConfirm(PRESETS[2]) })
  useHotkeys('f4', (e) => { e.preventDefault(); handlePresetConfirm(PRESETS[3]) })

  function handleConfirm() {
    if (!canConfirm) return
    onConfirm(Math.round(effectiveWeight * 1000) / 1000)
  }

  function handlePresetConfirm(value) {
    onConfirm(value)
  }

  function handlePresetClick(value) {
    setInputValue(value.toString())
  }

  function handleSwitchToManual() {
    setIsManual(true)
    if (scaleWeight !== null && !inputValue) setInputValue(scaleWeight.toFixed(3))
  }

  const displayState = (() => {
    if (isManual)                          return 'manual'
    if (scaleError)                        return 'error'
    if (isWaiting)                         return 'waiting'
    if (scaleWeight !== null)              return 'received'
    return 'manual'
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

        <div className="px-6 py-4 border-b border-slate-700">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <span className="text-2xl">{cfg.icon}</span>
              <div>
                <p className="text-white font-semibold text-sm">{cfg.title}</p>
                <p className="text-slate-400 text-xs mt-0.5 truncate max-w-[200px]">
                  {productName} (${priceUsd.toFixed(2)} / {cfg.label})
                </p>
              </div>
            </div>
            {cfg.hasScale && (
              <div className={`flex items-center gap-1.5 px-2 py-1 rounded-full text-xs
                ${scaleConnected
                  ? 'bg-emerald-900/50 text-emerald-400 border border-emerald-800/50'
                  : 'bg-slate-800 text-slate-500 border border-slate-700'}`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${scaleConnected ? 'bg-emerald-400' : 'bg-slate-600'}`} />
                {scaleConnected ? 'Balanza conectada' : 'Sin balanza'}
              </div>
            )}
          </div>
        </div>

        <div className="px-6 py-5 flex flex-col gap-4">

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
                  <span className="text-slate-400 text-xl font-mono">{cfg.label}</span>
                </div>
                <p className="text-slate-600 text-xs mt-2">Puedes editar el valor si es necesario</p>
              </>
            )}

            {displayState === 'manual' && (
              <>
                <p className="text-indigo-300 text-xs mb-2 uppercase tracking-wider">
                  {cfg.hasScale && scaleConnected ? 'Ingreso Manual (fallback)' : `Cantidad (${cfg.label})`}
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
                  <span className="text-slate-400 text-xl font-mono">{cfg.label}</span>
                </div>
                <p className="text-slate-600 text-xs mt-2">Escribe la cantidad y presiona Enter</p>
              </>
            )}
          </div>

          {isManual && (
            <div className="grid grid-cols-4 gap-2">
              {PRESETS.map((value, idx) => (
                <button
                  key={value}
                  onClick={() => handlePresetClick(value)}
                  className="py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700
                    hover:border-indigo-600 text-white text-sm font-mono font-semibold transition-colors
                    flex flex-col items-center gap-0.5"
                >
                  <span>{value} {cfg.label}</span>
                  <span className="text-slate-500 text-xs">F{idx + 1}</span>
                </button>
              ))}
            </div>
          )}

          {canConfirm && (
            <div className="flex items-center justify-between bg-slate-800/50 rounded-lg px-4 py-2.5">
              <span className="text-slate-400 text-sm">
                {effectiveWeight.toFixed(3)} {cfg.label} × ${priceUsd.toFixed(2)}/{cfg.label}
              </span>
              <span className="text-white font-mono font-bold text-lg">
                ${subtotal.toFixed(2)}
              </span>
            </div>
          )}
        </div>

        <div className="px-6 pb-6 flex flex-col gap-2">
          {cfg.hasScale && scaleConnected && !isManual && (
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
                ? `Confirmar ${effectiveWeight.toFixed(3)} ${cfg.label} (Enter)`
                : `Ingresa la cantidad`}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
