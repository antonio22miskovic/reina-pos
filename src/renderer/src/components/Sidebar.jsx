import { useEffect, useRef } from 'react'
import PropTypes from 'prop-types'
import { useAppStore } from '../store/appStore'
import LogoHorizontal from './LogoHorizontal'

const ADMIN_SECTIONS = [
  'home', 'currency', 'inventory', 'products', 'offers',
  'history', 'customers', 'settings', 'users', 'fiscal'
]

function Icon({ paths }) {
  return (
    <svg className="w-5 h-5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
      {paths.map((d, i) => <path key={i} d={d} />)}
    </svg>
  )
}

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
        <div className="pl-3 pr-5 py-4 border-b border-slate-700">
          <LogoHorizontal className="w-48" />
        </div>

        <nav className="flex-1 px-3 py-4 flex flex-col gap-1">
          <p className="text-slate-500 text-xs uppercase tracking-wider px-2 mb-1">Punto de Venta</p>
          <SidebarButton active={section === 'pos'} onClick={() => handleNav('pos')}>
            <Icon paths={['M4 7a2 2 0 012-2h12a2 2 0 012 2v8a2 2 0 01-2 2H6a2 2 0 01-2-2V7z', 'M12 15v3m-4 3h8']} />
            <span>Terminal POS</span>
          </SidebarButton>
          <SidebarButton active={section === 'shift'} onClick={() => handleNav('shift')}>
            <Icon paths={['M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75', 'M6 10.5h12a1.5 1.5 0 011.5 1.5v6a1.5 1.5 0 01-1.5 1.5H6a1.5 1.5 0 01-1.5-1.5V12a1.5 1.5 0 011.5-1.5z']} />
            <span>Cerrar Turno</span>
          </SidebarButton>
          {currentUser?.role === 'admin' && (
            <SidebarButton active={section === 'shift-history'} onClick={() => handleNav('shift-history')}>
              <Icon paths={['M12 3a9 9 0 100 18 9 9 0 000-18z', 'M12 7v5l3 3']} />
              <span>Turnos</span>
            </SidebarButton>
          )}

          {currentUser?.role === 'admin' && (
            <>
              <div className="mt-3 mb-1 border-t border-slate-800" />
              <p className="text-slate-500 text-xs uppercase tracking-wider px-2 mb-1">Inventario</p>
              <SidebarButton active={section === 'inventory'} onClick={() => handleNav('inventory')}>
                <Icon paths={['M2.25 12.75V5.25a2.25 2.25 0 012.25-2.25h4.5a2.25 2.25 0 012.25 2.25v1.5', 'M2.25 12.75h19.5', 'M21.75 9.75v9a2.25 2.25 0 01-2.25 2.25H4.5a2.25 2.25 0 01-2.25-2.25v-9']} />
                <span>Categorías</span>
              </SidebarButton>
              <SidebarButton active={section === 'products'} onClick={() => handleNav('products')}>
                <Icon paths={['M21 7.5l-9-5.25L3 7.5m18 0v9l-9 5.25M21 7.5H3', 'M12 12.75v9m0-9L3 7.5m9 5.25l9-5.25']} />
                <span>Productos</span>
              </SidebarButton>
              <SidebarButton active={section === 'offers'} onClick={() => handleNav('offers')}>
                <Icon paths={['M9.568 3H5.25A2.25 2.25 0 003 5.25v4.318c0 .597.237 1.17.659 1.591l9.581 9.581a2.25 2.25 0 003.182 0l5.159-5.159a2.25 2.25 0 000-3.181L11.16 3.66A2.25 2.25 0 009.568 3z', 'M7.5 9a1.5 1.5 0 100-3 1.5 1.5 0 000 3z']} />
                <span>Ofertas</span>
              </SidebarButton>

              <div className="mt-3 mb-1 border-t border-slate-800" />
              <p className="text-slate-500 text-xs uppercase tracking-wider px-2 mb-1">Administración</p>
              <SidebarButton active={section === 'home'} onClick={() => handleNav('home')}>
                <Icon paths={['M3 13.125V20.25a.75.75 0 00.75.75h16.5a.75.75 0 00.75-.75v-7.125', 'M4.5 9.75v5.25', 'M10.5 6.75v8.25', 'M16.5 3.75v11.25']} />
                <span>Inicio</span>
              </SidebarButton>
              <SidebarButton active={section === 'currency'} onClick={() => handleNav('currency')}>
                <Icon paths={['M12 3a9 9 0 100 18 9 9 0 000-18z', 'M8.25 14.25a2.25 2.25 0 002.25 2.25h2.25a2.25 2.25 0 000-4.5h-1.5a2.25 2.25 0 010-4.5h2.25a2.25 2.25 0 012.25 2.25', 'M12 6v1.5m0 9V18']} />
                <span>Moneda / BCV</span>
              </SidebarButton>
              <SidebarButton active={section === 'history'} onClick={() => handleNav('history')}>
                <Icon paths={['M9.75 3.75h4.5a1.5 1.5 0 011.5 1.5v1.5H8.25v-1.5a1.5 1.5 0 011.5-1.5z', 'M5.25 6h13.5a2.25 2.25 0 012.25 2.25v9a2.25 2.25 0 01-2.25 2.25H5.25A2.25 2.25 0 013 17.25v-9A2.25 2.25 0 015.25 6z', 'M8.25 12h7.5', 'M8.25 15h7.5']} />
                <span>Ventas</span>
              </SidebarButton>
              <SidebarButton active={section === 'customers'} onClick={() => handleNav('customers')}>
                <Icon paths={['M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0z', 'M4.5 21a6.75 6.75 0 0113.5 0', 'M18.75 18.75a3.75 3.75 0 00-3.75-3.75']} />
                <span>Clientes</span>
              </SidebarButton>
              <SidebarButton active={section === 'users'} onClick={() => handleNav('users')}>
                <Icon paths={['M12 4a4 4 0 100 8 4 4 0 000-8z', 'M20 21a8 8 0 10-16 0']} />
                <span>Usuarios</span>
              </SidebarButton>

              <div className="mt-3 mb-1 border-t border-slate-800" />
              <p className="text-slate-500 text-xs uppercase tracking-wider px-2 mb-1">Sistema</p>
              <SidebarButton active={section === 'settings'} onClick={() => handleNav('settings')}>
                <Icon paths={['M12 9a3 3 0 100 6 3 3 0 000-6z', 'M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83 0 2 2 0 010-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z']} />
                <span>Hardware</span>
              </SidebarButton>
              <SidebarButton active={section === 'fiscal'} onClick={() => handleNav('fiscal')}>
                <Icon paths={['M6.75 7.5h10.5', 'M6.75 10.5h10.5', 'M6.75 13.5h7.5', 'M4.5 3h15a1.5 1.5 0 011.5 1.5v9a1.5 1.5 0 01-1.5 1.5H4.5A1.5 1.5 0 013 13.5v-9A1.5 1.5 0 014.5 3z', 'M6.75 16.5v3h10.5v-3']} />
                <span>Fiscal</span>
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
        flex items-center gap-3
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
