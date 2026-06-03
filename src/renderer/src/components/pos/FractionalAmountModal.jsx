import { useState, useEffect, useRef } from 'react'
import { useHotkeys } from 'react-hotkeys-hook'

const PRESETS = [0.5, 1, 2, 5]

export default function FractionalAmountModal({ product, onConfirm, onCancel }) {
  const [inputValue, setInputValue] = useState('')
  const inputRef = useRef(null)

  const quantity = parseFloat(inputValue) || 0
  const subtotal = Math.round(quantity * product.price_usd * 100) / 100
  const canConfirm = quantity > 0

  useEffect(() => {
    setTimeout(() => inputRef.current?.focus(), 50)
  }, [])

  useHotkeys('enter', (e) => {
    e.preventDefault()
    if (canConfirm) handleConfirm()
  }, { enableOnFormTags: false })

  useHotkeys('escape', (e) => {
    e.preventDefault()
    onCancel()
  }, { enableOnFormTags: true })

  useHotkeys('f1', (e) => {
    e.preventDefault()
    handlePresetConfirm(PRESETS[0])
  })

  useHotkeys('f2', (e) => {
    e.preventDefault()
    handlePresetConfirm(PRESETS[1])
  })

  useHotkeys('f3', (e) => {
    e.preventDefault()
    handlePresetConfirm(PRESETS[2])
  })

  useHotkeys('f4', (e) => {
    e.preventDefault()
    handlePresetConfirm(PRESETS[3])
  })

  function handleConfirm() {
    if (!canConfirm) return
    onConfirm(Math.round(quantity * 1000) / 1000)
  }

  function handlePresetConfirm(value) {
    onConfirm(value)
  }

  function handlePresetClick(value) {
    setInputValue(value.toString())
  }

  const unitLabel = product.unit_type === 'kg' ? 'kg' : 'lt'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-sm shadow-2xl">

        <div className="px-6 py-4 border-b border-slate-700">
          <div className="flex items-center gap-3">
            <span className="text-2xl">{product.unit_type === 'kg' ? '⚖️' : '🧴'}</span>
            <div>
              <p className="text-white font-semibold text-sm">Venta a Granel</p>
              <p className="text-slate-400 text-xs mt-0.5 truncate max-w-[220px]">
                {product.name} (${product.price_usd.toFixed(2)} / {unitLabel})
              </p>
            </div>
          </div>
        </div>

        <div className="px-6 py-5 flex flex-col gap-4">

          <div className="rounded-xl p-5 text-center border bg-slate-800/60 border-slate-700">
            <p className="text-indigo-300 text-xs mb-2 uppercase tracking-wider">
              Cantidad ({unitLabel})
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
              <span className="text-slate-400 text-xl font-mono">{unitLabel}</span>
            </div>
            <p className="text-slate-600 text-xs mt-2">Escribe la cantidad y presiona Enter</p>
          </div>

          <div className="grid grid-cols-4 gap-2">
            {PRESETS.map((value, idx) => (
              <button
                key={value}
                onClick={() => handlePresetClick(value)}
                className="py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700
                  hover:border-indigo-600 text-white text-sm font-mono font-semibold transition-colors
                  flex flex-col items-center gap-0.5"
              >
                <span>{value} {unitLabel}</span>
                <span className="text-slate-500 text-xs">F{idx + 1}</span>
              </button>
            ))}
          </div>

          {canConfirm && (
            <div className="flex items-center justify-between bg-slate-800/50 rounded-lg px-4 py-2.5">
              <span className="text-slate-400 text-sm">
                {quantity.toFixed(3)} {unitLabel} × ${product.price_usd.toFixed(2)}/{unitLabel}
              </span>
              <span className="text-white font-mono font-bold text-lg">
                ${subtotal.toFixed(2)}
              </span>
            </div>
          )}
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
            onClick={handleConfirm}
            disabled={!canConfirm}
            className="flex-[2] py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white
              font-bold text-sm transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {canConfirm
              ? `Confirmar ${quantity.toFixed(3)} ${unitLabel} (Enter)`
              : `Ingresa la cantidad`}
          </button>
        </div>
      </div>
    </div>
  )
}
