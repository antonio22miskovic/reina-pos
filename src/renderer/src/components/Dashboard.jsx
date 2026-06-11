import { useEffect, useState } from 'react'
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
    <Layout currentSection={section}>
      {section === 'home' && <DashboardHome />}
      {section === 'pos' && (
        <div className="flex-1 min-h-0 flex flex-col">
          <SalesTerminal />
        </div>
      )}
      {section === 'shift' && <ShiftSummary />}
      {section === 'shift-history' && (
        <div className="flex-1 min-h-0">
          <ShiftHistory />
        </div>
      )}
      {section === 'currency' && <CurrencySettings />}
      {section === 'fiscal' && (
        <div className="flex-1 min-h-0">
          <FiscalDashboard />
        </div>
      )}
      {section === 'inventory' && (
        <div className="flex-1 min-h-0">
          <CategoryManager />
        </div>
      )}
      {section === 'products' && (
        <div className="flex-1 min-h-0">
          <ProductManager />
        </div>
      )}
      {section === 'offers' && (
        <div className="flex-1 min-h-0 flex flex-col">
          <OfferManager />
        </div>
      )}
      {section === 'history' && (
        <div className="flex-1 min-h-0">
          <SalesHistory />
        </div>
      )}
      {section === 'customers' && (
        <div className="flex-1 min-h-0">
          <CustomerManagement />
        </div>
      )}
      {section === 'settings' && <SettingsView />}
      {section === 'users' && currentUser?.role === 'admin' && (
        <div className="flex-1 min-h-0">
          <UserManagement />
        </div>
      )}
    </Layout>
  )
}


