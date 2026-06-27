import { useEffect, useRef } from 'react'
import PropTypes from 'prop-types'
import { useAppStore } from '../store/appStore'

const ADMIN_SECTIONS = [
  'home', 'currency', 'inventory', 'products', 'offers',
  'history', 'customers', 'settings', 'users', 'fiscal'
]

export default function Sidebar({ open, onClose, section }) {
  const currentUser = useAppStore((s) => s.currentUser)
  const setDashboardSection = useAppStore((s) => s.setDashboardSection)
  const sidebarRef = useRef(null)

  useEffect(() => {
    function handleKey(e) {
      if (e.key === 'Escape') onClose()
    }
    if (open) {
      document.addEventListener('keydown', handleKey)
      document.body.style.overflow = 'hidden'
    }
    return () => {
      document.removeEventListener('keydown', handleKey)
      document.body.style.overflow = ''
    }
  }, [open, onClose])

  function handleNav(newSection) {
    if (currentUser?.role !== 'admin' && ADMIN_SECTIONS.includes(newSection)) {
      setDashboardSection('pos')
    } else {
      setDashboardSection(newSection)
    }
    onClose()
  }

  return (
    <>
      {open && (
        <div
          className="fixed inset-0 bg-black/60 z-30 transition-opacity"
          onClick={onClose}
        />
      )}

      <aside
        ref={sidebarRef}
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-slate-900 border-r border-slate-700
          transform transition-transform duration-200 ease-in-out
          ${open ? 'translate-x-0' : '-translate-x-full'}
          flex flex-col overflow-y-auto`}
      >
        <div className="px-5 py-4 border-b border-slate-700">
          <span className="text-white font-bold text-lg tracking-tight">Reina POS</span>
        </div>

        <nav className="flex-1 px-3 py-4 flex flex-col gap-1">
          <p className="text-slate-500 text-xs uppercase tracking-wider px-2 mb-1">Punto de Venta</p>
          <SidebarButton active={section === 'pos'} onClick={() => handleNav('pos')}>
            ðŸ›’ Terminal POS
          </SidebarButton>
          <SidebarButton active={section === 'shift'} onClick={() => handleNav('shift')}>
            ðŸ”’ Cerrar Turno
          </SidebarButton>
          {currentUser?.role === 'admin' && (
            <SidebarButton active={section === 'shift-history'} onClick={() => handleNav('shift-history')}>
              ðŸ• Turnos
            </SidebarButton>
          )}

          {currentUser?.role === 'admin' && (
            <>
              <div className="mt-3 mb-1 border-t border-slate-800" />
              <p className="text-slate-500 text-xs uppercase tracking-wider px-2 mb-1">Inventario</p>
              <SidebarButton active={section === 'inventory'} onClick={() => handleNav('inventory')}>
                ðŸ“ CategorÃ­as
              </SidebarButton>
              <SidebarButton active={section === 'products'} onClick={() => handleNav('products')}>
                ðŸ·ï¸ Productos
              </SidebarButton>
              <SidebarButton active={section === 'offers'} onClick={() => handleNav('offers')}>
                ðŸŽ¯ Ofertas
              </SidebarButton>

              <div className="mt-3 mb-1 border-t border-slate-800" />
              <p className="text-slate-500 text-xs uppercase tracking-wider px-2 mb-1">AdministraciÃ³n</p>
              <SidebarButton active={section === 'home'} onClick={() => handleNav('home')}>
                ðŸ“Š Inicio
              </SidebarButton>
              <SidebarButton active={section === 'currency'} onClick={() => handleNav('currency')}>
                ðŸ’± Moneda / BCV
              </SidebarButton>
              <SidebarButton active={section === 'history'} onClick={() => handleNav('history')}>
                ðŸ“‹ Ventas
              </SidebarButton>
              <SidebarButton active={section === 'customers'} onClick={() => handleNav('customers')}>
                ðŸ‘¥ Clientes
              </SidebarButton>
              <SidebarButton active={section === 'users'} onClick={() => handleNav('users')}>
                ðŸ‘¤ Usuarios
              </SidebarButton>

              <div className="mt-3 mb-1 border-t border-slate-800" />
              <p className="text-slate-500 text-xs uppercase tracking-wider px-2 mb-1">Sistema</p>
              <SidebarButton active={section === 'settings'} onClick={() => handleNav('settings')}>
                âš™ï¸ Hardware
              </SidebarButton>
              <SidebarButton active={section === 'fiscal'} onClick={() => handleNav('fiscal')}>
                ðŸ–¥ï¸ Fiscal
              </SidebarButton>
            </>
          )}
        </nav>
      </aside>
    </>
  )
}

function SidebarButton({ active, onClick, children }) {
  return (
    <button
      onClick={onClick}
      className={`w-full text-left px-3 py-2 text-sm font-medium rounded-lg transition-colors
        ${active
          ? 'text-white bg-indigo-600/20 border border-indigo-500/30'
          : 'text-slate-400 hover:text-white hover:bg-slate-800'}`}
    >
      {children}
    </button>
  )
}

SidebarButton.propTypes = {
  active: PropTypes.bool.isRequired,
  onClick: PropTypes.func.isRequired,
  children: PropTypes.node.isRequired
}

Sidebar.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  section: PropTypes.string.isRequired
}
