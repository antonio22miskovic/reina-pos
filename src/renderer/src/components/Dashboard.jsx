import { useEffect, useState } from 'react'
import PropTypes from 'prop-types'
import Layout from './Layout'
import CurrencySettings from './CurrencySettings'
import CategoryManager from './inventory/CategoryManager'
import ProductManager from './inventory/ProductManager'
import OpenShiftScreen from './shifts/OpenShiftScreen'
import CloseShiftView from './shifts/CloseShiftView'
import ShiftSummary from './shifts/ShiftSummary'
import SalesHistory from './admin/SalesHistory'
import DashboardHome from './admin/DashboardHome'
import CustomerManagement from './admin/CustomerManagement'
import SettingsView from './admin/SettingsView'
import SalesTerminal from './pos/SalesTerminal'
import { useAppStore } from '../store/appStore'

/**
 * Vista principal del dashboard.
 * Al montar verifica si hay un turno activo. Si no lo hay, muestra
 * la pantalla de apertura de turno como bloqueo de seguridad.
 */
export default function Dashboard() {
  const currentUser = useAppStore((s) => s.currentUser)
  const activeShift = useAppStore((s) => s.activeShift)
  const fetchCurrentRate = useAppStore((s) => s.fetchCurrentRate)
  const fetchActiveShift = useAppStore((s) => s.fetchActiveShift)

  const [section, setSection] = useState(currentUser?.role === 'admin' ? 'home' : 'pos')
  const [shiftLoading, setShiftLoading] = useState(true)

  useEffect(() => {
    // Carga la tasa y el turno activo en paralelo al entrar al dashboard
    Promise.all([fetchCurrentRate(), fetchActiveShift()]).finally(() => {
      setShiftLoading(false)
    })
  }, [fetchCurrentRate, fetchActiveShift])

  // Spinner mientras se verifica el estado del turno
  if (shiftLoading) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  // Bloqueo de seguridad: si no hay turno activo muestra la pantalla de apertura
  if (!activeShift) {
    return <OpenShiftScreen />
  }

  return (
    <Layout>
      <nav className="flex gap-2 mb-4 border-b border-slate-700 pb-3 flex-wrap">
        {currentUser?.role === 'admin' && (
          <NavButton active={section === 'home'} onClick={() => setSection('home')}>
            📊 Inicio
          </NavButton>
        )}
        <NavButton active={section === 'pos'} onClick={() => setSection('pos')}>
          🛒 Terminal POS
        </NavButton>
        <NavButton active={section === 'shift'} onClick={() => setSection('shift')}>
          Cerrar Turno
        </NavButton>
        {currentUser?.role === 'admin' && (
          <NavButton active={section === 'currency'} onClick={() => setSection('currency')}>
            Moneda / BCV
          </NavButton>
        )}
        {currentUser?.role === 'admin' && (
          <NavButton active={section === 'inventory'} onClick={() => setSection('inventory')}>
            Categorias
          </NavButton>
        )}
        {currentUser?.role === 'admin' && (
          <NavButton active={section === 'products'} onClick={() => setSection('products')}>
            Productos
          </NavButton>
        )}
        {currentUser?.role === 'admin' && (
          <NavButton active={section === 'history'} onClick={() => setSection('history')}>
            📋 Historial
          </NavButton>
        )}
        {currentUser?.role === 'admin' && (
          <NavButton active={section === 'customers'} onClick={() => setSection('customers')}>
            👥 Clientes
          </NavButton>
        )}
        {currentUser?.role === 'admin' && (
          <NavButton active={section === 'settings'} onClick={() => setSection('settings')}>
            ⚙️ Hardware
          </NavButton>
        )}
      </nav>

      {/* El POS ocupa toda la altura disponible */}
      {section === 'home' && <DashboardHome />}
      {section === 'pos' && (
        <div className="flex-1 min-h-0" style={{ height: 'calc(100vh - 160px)' }}>
          <SalesTerminal />
        </div>
      )}
      {section === 'shift' && <ShiftSummary />}
      {section === 'currency' && <CurrencySettings />}
      {section === 'inventory' && <CategoryManager />}
      {section === 'products' && <ProductManager />}
      {section === 'history' && <SalesHistory />}
      {section === 'customers' && <CustomerManagement />}
      {section === 'settings' && <SettingsView />}
    </Layout>
  )
}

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

NavButton.propTypes = {
  active: PropTypes.bool.isRequired,
  onClick: PropTypes.func.isRequired,
  children: PropTypes.node.isRequired
}
