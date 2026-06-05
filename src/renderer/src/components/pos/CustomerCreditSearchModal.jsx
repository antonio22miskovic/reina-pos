import { useState, useRef, useCallback, useEffect } from 'react'
import { useHotkeys } from 'react-hotkeys-hook'
import { formatUSD } from '../../utils/currency'

export default function CustomerCreditSearchModal({ onSelect, onClose }) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState([])
  const [selectedIndex, setSelectedIndex] = useState(-1)
  const [isSearching, setIsSearching] = useState(false)
  const [searchError, setSearchError] = useState(null)

  const inputRef = useRef(null)
  const resultsRef = useRef(null)
  const debounceRef = useRef(null)

  useEffect(() => {
    setTimeout(() => inputRef.current?.focus(), 30)
  }, [])

  useHotkeys(
    'escape',
    (e) => {
      e.preventDefault()
      e.stopPropagation()
      handleClose()
    },
    { enableOnFormTags: true }
  )

  useHotkeys(
    'up',
    (e) => {
      e.preventDefault()
      e.stopPropagation()
      navigateSelection(-1)
    },
    { enableOnFormTags: true }
  )

  useHotkeys(
    'down',
    (e) => {
      e.preventDefault()
      e.stopPropagation()
      navigateSelection(1)
    },
    { enableOnFormTags: true }
  )

  useHotkeys(
    'enter',
    (e) => {
      e.preventDefault()
      e.stopPropagation()
      handleSelect()
    },
    { enableOnFormTags: true }
  )

  const searchDebtors = useCallback(async (term) => {
    if (!term.trim()) {
      setResults([])
      setSelectedIndex(-1)
      return
    }
    setIsSearching(true)
    setSearchError(null)
    const res = await window.api.searchDebtors({ query: term })
    setIsSearching(false)
    if (res.success) {
      setResults(res.data)
      setSelectedIndex(res.data.length > 0 ? 0 : -1)
    } else {
      setSearchError(res.error)
      setResults([])
      setSelectedIndex(-1)
    }
  }, [])

  function handleQueryChange(e) {
    const val = e.target.value
    setQuery(val)
    clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => searchDebtors(val), 200)
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter') {
      e.preventDefault()
      e.stopPropagation()
      clearTimeout(debounceRef.current)
      searchDebtors(query)
    }
  }

  function navigateSelection(direction) {
    if (results.length === 0) return
    setSelectedIndex((prev) => {
      let newIndex = prev + direction
      if (newIndex < 0) newIndex = results.length - 1
      else if (newIndex >= results.length) newIndex = 0
      return newIndex
    })
  }

  function handleSelect() {
    if (selectedIndex < 0 || selectedIndex >= results.length) return
    clearTimeout(debounceRef.current)
    onSelect(results[selectedIndex])
  }

  function handleClose() {
    clearTimeout(debounceRef.current)
    onClose()
  }

  useEffect(() => {
    if (selectedIndex >= 0 && resultsRef.current) {
      const el = resultsRef.current.children[selectedIndex]
      if (el) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    }
  }, [selectedIndex])

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/90 p-4"
      onClick={(e) => { if (e.target === e.currentTarget) handleClose() }}
    >
      <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-xl shadow-2xl flex flex-col max-h-[85vh]">

        <div className="px-6 py-4 border-b border-slate-700 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="text-2xl">📋</span>
            <div>
              <p className="text-white font-semibold">Registrar Abono</p>
              <p className="text-slate-400 text-xs mt-0.5">
                Busca un cliente con deuda por nombre, cédula o teléfono
              </p>
            </div>
          </div>
          <button
            onClick={handleClose}
            className="text-slate-500 hover:text-white text-lg leading-none transition-colors"
          >
            ✕
          </button>
        </div>

        <div className="px-6 pt-5 pb-3">
          <div className="relative">
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={handleQueryChange}
              onKeyDown={handleKeyDown}
              placeholder="Nombre, cédula o teléfono..."
              className="w-full bg-slate-800 border border-slate-600 rounded-xl px-4 py-3
                text-white text-base placeholder-slate-500 focus:outline-none focus:ring-2
                focus:ring-amber-500 transition-colors font-mono"
            />
            {isSearching && (
              <div className="absolute right-4 top-1/2 -translate-y-1/2">
                <span className="w-4 h-4 border-2 border-amber-500 border-t-transparent rounded-full animate-spin block" />
              </div>
            )}
          </div>
          {searchError && (
            <p className="text-red-400 text-xs mt-2">{searchError}</p>
          )}
        </div>

        <div
          ref={resultsRef}
          className="px-6 pb-6 flex flex-col gap-2 overflow-y-auto"
          style={{ maxHeight: '50vh' }}
        >
          {!query && results.length === 0 && (
            <div className="flex flex-col items-center justify-center py-10 gap-2 text-slate-600">
              <span className="text-4xl">📋</span>
              <p className="text-sm">Escribe para buscar clientes con deuda</p>
              <p className="text-xs text-slate-700">Usa ↑↓ para navegar, ENTER para seleccionar</p>
            </div>
          )}

          {query && results.length === 0 && !isSearching && (
            <div className="flex flex-col items-center justify-center py-8 gap-2 text-slate-500">
              <span className="text-3xl">😕</span>
              <p className="text-sm">Sin resultados para "{query}"</p>
              <p className="text-xs text-slate-600">Solo se muestran clientes con saldo pendiente</p>
            </div>
          )}

          {results.map((customer, index) => (
            <button
              key={customer.id}
              onClick={() => { setSelectedIndex(index); handleSelect() }}
              className={`w-full text-left bg-slate-800 border rounded-xl px-5 py-4 flex items-center gap-4 transition-colors ${
                index === selectedIndex
                  ? 'bg-slate-700 border-amber-500'
                  : 'border-slate-700 hover:border-slate-600'
              }`}
            >
              <div className="w-10 h-10 rounded-full bg-amber-900/50 border border-amber-700/50 flex items-center justify-center text-amber-400 font-bold flex-shrink-0">
                {customer.name?.charAt(0)?.toUpperCase() || '?'}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-white font-semibold text-base truncate">{customer.name}</p>
                <div className="flex items-center gap-3 mt-0.5 flex-wrap">
                  <span className="text-slate-400 text-xs font-mono">{customer.tax_id}</span>
                  {customer.phone && (
                    <span className="text-slate-500 text-xs">{customer.phone}</span>
                  )}
                </div>
              </div>
              <div className="flex-shrink-0 text-right">
                {customer.blocked ? (
                  <span className="text-red-400 text-xs font-semibold">🚫 Bloqueado</span>
                ) : (
                  <>
                    <p className="text-red-400 text-xs">Debe</p>
                    <p className="text-red-300 font-mono font-bold">{formatUSD(customer.balance)}</p>
                  </>
                )}
              </div>
            </button>
          ))}
        </div>

        <div className="px-6 py-3 border-t border-slate-700/50 flex items-center justify-between">
          <p className="text-slate-600 text-xs">
            ENTER para seleccionar • ESC para cerrar
          </p>
          <div className="flex items-center gap-2">
            <kbd className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-500 text-xs font-mono">↑↓</kbd>
            <kbd className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-500 text-xs font-mono">ENTER</kbd>
            <kbd className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-500 text-xs font-mono">ESC</kbd>
          </div>
        </div>
      </div>
    </div>
  )
}
