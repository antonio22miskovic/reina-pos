import { useEffect, useState } from 'react'
import Layout from './Layout'
import CurrencySettings from './CurrencySettings'
import CategoryManager from './inventory/CategoryManager'
import ProductManager from './inventory/ProductManager'
import { useAppStore } from '../store/appStore'

/**
 * Vista principal del dashboard.
 * Carga la tasa de cambio al montar y renderiza la sección activa.
 */
export default function Dashboard() {
  const currentUser = useAppStore((s) => s.currentUser)
  const fetchCurrentRate = useAppStore((s) => s.fetchCurrentRate)

  // Sección activa del dashboard; se expandirá en tareas futuras
  const [section, setSection] = useState('home')

  // Carga la tasa de cambio al entrar al dashboard
  useEffect(() => {
    fetchCurrentRate()
  }, [fetchCurrentRate])

  return (
    <Layout>
      {/* Navegación interna del dashboard */}
      <nav className="flex gap-2 mb-6 border-b border-slate-700 pb-4">
        <NavButton active={section === 'home'} onClick={() => setSection('home')}>
          Inicio
        </NavButton>
        {/* Solo el admin puede ver la configuración de moneda */}
        {currentUser?.role === 'admin' && (
          <NavButton active={section === 'currency'} onClick={() => setSection('currency')}>
            Moneda / BCV
          </NavButton>
        )}
        {currentUser?.role === 'admin' && (
          <NavButton active={section === 'inventory'} onClick={() => setSection('inventory')}>
            Categorías
          </NavButton>
        )}
        {currentUser?.role === 'admin' && (
          <NavButton active={section === 'products'} onClick={() => setSection('products')}>
            Productos
          </NavButton>
        )}
      </nav>

      {/* Contenido de la sección activa */}
      {section === 'home' && (
        <div className="flex flex-col items-center justify-center min-h-[50vh] text-center">
          <h2 className="text-2xl font-bold text-white mb-2">
            Bienvenido, {currentUser?.username}
          </h2>
          <p className="text-slate-400 text-sm">Selecciona una sección del menú para comenzar.</p>
        </div>
      )}

      {section === 'currency' && <CurrencySettings />}
      {section === 'inventory' && <CategoryManager />}
      {section === 'products' && <ProductManager />}
    </Layout>
  )
}

/**
 * Botón de navegación interna del dashboard.
 */
function NavButton({ active, onClick, children }) {
  return (
    <button
      onClick={onClick}
      className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors
        ${active ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white hover:bg-slate-800'}`}
    >
      {children}
    </button>
  )
}
