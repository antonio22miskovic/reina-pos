import { useEffect, useState } from 'react'
import PropTypes from 'prop-types'
import Layout from './Layout'
import CurrencySettings from './CurrencySettings'
import CategoryManager from './inventory/CategoryManager'
import ProductManager from './inventory/ProductManager'
import OfferManager from './inventory/OfferManager'
import OpenShiftScreen from './shifts/OpenShiftScreen'
import CloseShiftView from './shifts/CloseShiftView'
import ShiftSummary from './shifts/ShiftSummary'
import ShiftHistory from './shifts/ShiftHistory'
import SalesHistory from './admin/SalesHistory'
import DashboardHome from './admin/DashboardHome'
import CustomerManagement from './admin/CustomerManagement'
import SettingsView from './admin/SettingsView'
import UserManagement from './admin/UserManagement'
import SalesTerminal from './pos/SalesTerminal'
import FiscalDashboard from './fiscal/FiscalDashboard'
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
  const dashboardSection = useAppStore((s) => s.dashboardSection)
  const setDashboardSection = useAppStore((s) => s.setDashboardSection)

  // Secciones exclusivas de admin — si un cajero intenta acceder, se redirige al POS
  const ADMIN_SECTIONS = ['home', 'currency', 'inventory', 'products', 'offers', 'history', 'customers', 'settings', 'users', 'fiscal']

  // Determina la sección inicial
  const initialSection = dashboardSection || (currentUser?.role === 'admin' ? 'home' : 'pos')
  const [section, setSection] = useState(initialSection)

  // Sincroniza con el store cuando cambia dashboardSection
  useEffect(() => {
    if (dashboardSection) {
      setSection(dashboardSection)
      setDashboardSection(null) // Limpiar después de usar
    }
  }, [dashboardSection, setDashboardSection])

  // Función de navegación con protección RBAC
  function navigateTo(newSection) {
    if (currentUser?.role !== 'admin' && ADMIN_SECTIONS.includes(newSection)) {
      setSection('pos')
      return
    }
    setSection(newSection)
  }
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
      <nav className="flex items-center gap-1 mb-4 border-b border-slate-700 pb-3 flex-wrap">
        {/* ── Punto de Venta ── */}
        <NavButton active={section === 'pos'} onClick={() => navigateTo('pos')}>
          🛒 Terminal POS
        </NavButton>
        <NavButton active={section === 'shift'} onClick={() => navigateTo('shift')}>
          🔒 Cerrar Turno
        </NavButton>
        {currentUser?.role === 'admin' && (
          <NavButton active={section === 'shift-history'} onClick={() => navigateTo('shift-history')}>
            🕐 Turnos
          </NavButton>
        )}

        {currentUser?.role === 'admin' && (
          <>
            <span className="w-1 h-1 rounded-full bg-slate-600 mx-2 flex-shrink-0" />

            {/* ── Inventario ── */}
            <NavButton active={section === 'inventory'} onClick={() => navigateTo('inventory')}>
              📁 Categorías
            </NavButton>
            <NavButton active={section === 'products'} onClick={() => navigateTo('products')}>
              🏷️ Productos
            </NavButton>
            <NavButton active={section === 'offers'} onClick={() => navigateTo('offers')}>
              🎯 Ofertas
            </NavButton>

            <span className="w-1 h-1 rounded-full bg-slate-600 mx-2 flex-shrink-0" />

            {/* ── Administración ── */}
            <NavButton active={section === 'home'} onClick={() => navigateTo('home')}>
              📊 Inicio
            </NavButton>
            <NavButton active={section === 'currency'} onClick={() => navigateTo('currency')}>
              💱 Moneda / BCV
            </NavButton>
            <NavButton active={section === 'history'} onClick={() => navigateTo('history')}>
              📋 Ventas
            </NavButton>
            <NavButton active={section === 'customers'} onClick={() => navigateTo('customers')}>
              👥 Clientes
            </NavButton>
            <NavButton active={section === 'users'} onClick={() => navigateTo('users')}>
              👤 Usuarios
            </NavButton>

            <span className="w-1 h-1 rounded-full bg-slate-600 mx-2 flex-shrink-0" />

            {/* ── Sistema ── */}
            <NavButton active={section === 'settings'} onClick={() => navigateTo('settings')}>
              ⚙️ Hardware
            </NavButton>
            <NavButton active={section === 'fiscal'} onClick={() => navigateTo('fiscal')}>
              🖥️ Fiscal
            </NavButton>
          </>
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
      {section === 'shift-history' && <ShiftHistory />}
      {section === 'currency' && <CurrencySettings />}
      {section === 'fiscal' && <FiscalDashboard />}
      {section === 'inventory' && <CategoryManager />}
      {section === 'products' && <ProductManager />}
      {section === 'offers' && <OfferManager />}
      {section === 'history' && <SalesHistory />}
      {section === 'customers' && <CustomerManagement />}
      {section === 'settings' && <SettingsView />}
      {section === 'users' && currentUser?.role === 'admin' && <UserManagement />}
    </Layout>
  )
}

function NavButton({ active, onClick, children }) {
  return (
    <button
      onClick={onClick}
      className={`px-2.5 py-1.5 text-sm font-medium whitespace-nowrap transition-colors rounded-md
        ${active
          ? 'text-white bg-slate-700/50'
          : 'text-slate-500 hover:text-slate-300 hover:bg-slate-800/30'}`}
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
