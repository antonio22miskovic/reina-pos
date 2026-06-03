import { useState, useRef, useEffect } from 'react'
import PropTypes from 'prop-types'

export default function CategoryCombobox({ categories, value, onChange }) {
  const [isOpen, setIsOpen] = useState(false)
  const [search, setSearch] = useState('')
  const containerRef = useRef(null)
  const inputRef = useRef(null)

  const selectedCategory = categories.find(c => c.id === value)
  const displayValue = selectedCategory ? selectedCategory.name : 'Todas las categorías'

  const filteredCategories = categories.filter(c =>
    c.name.toLowerCase().includes(search.toLowerCase())
  )

  useEffect(() => {
    function handleClickOutside(event) {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setIsOpen(false)
        setSearch('')
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  useEffect(() => {
    if (isOpen && inputRef.current) {
      inputRef.current.focus()
    }
  }, [isOpen])

  function handleSelect(categoryId) {
    onChange(categoryId)
    setIsOpen(false)
    setSearch('')
  }

  function handleClear() {
    onChange('')
    setIsOpen(false)
    setSearch('')
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="w-full bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white text-xs text-left focus:outline-none focus:ring-2 focus:ring-indigo-500 flex items-center justify-between"
      >
        <span className={selectedCategory ? 'text-white' : 'text-slate-500'}>
          {displayValue}
        </span>
        <svg
          className={`w-4 h-4 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {isOpen && (
        <div className="absolute z-50 mt-1 w-full bg-slate-800 border border-slate-600 rounded-lg shadow-xl">
          <div className="p-2 border-b border-slate-700">
            <input
              ref={inputRef}
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar categoría..."
              className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-white text-xs placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>

          <div className="max-h-60 overflow-y-auto">
            <button
              type="button"
              onClick={handleClear}
              className={`w-full text-left px-3 py-2 text-xs hover:bg-slate-700 transition-colors ${
                !value ? 'bg-slate-700 text-indigo-400 font-semibold' : 'text-slate-300'
              }`}
            >
              Todas las categorías
            </button>

            {filteredCategories.length === 0 ? (
              <div className="px-3 py-2 text-xs text-slate-500">
                No se encontraron categorías
              </div>
            ) : (
              filteredCategories.map((category) => (
                <button
                  key={category.id}
                  type="button"
                  onClick={() => handleSelect(category.id)}
                  className={`w-full text-left px-3 py-2 text-xs hover:bg-slate-700 transition-colors ${
                    value === category.id ? 'bg-slate-700 text-indigo-400 font-semibold' : 'text-slate-300'
                  }`}
                  style={{ paddingLeft: `${12 + category.depth * 16}px` }}
                >
                  {category.depth > 0 && <span className="text-slate-500 mr-1">└</span>}
                  {category.name}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  )
}

CategoryCombobox.propTypes = {
  categories: PropTypes.arrayOf(
    PropTypes.shape({
      id: PropTypes.string.isRequired,
      name: PropTypes.string.isRequired,
      depth: PropTypes.number.isRequired
    })
  ).isRequired,
  value: PropTypes.string,
  onChange: PropTypes.func.isRequired
}

CategoryCombobox.defaultProps = {
  value: ''
}
