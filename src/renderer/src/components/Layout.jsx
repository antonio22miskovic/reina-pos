import PropTypes from 'prop-types'
import { useState, useEffect, useRef } from 'react'
import { useAppStore } from '../store/appStore'
import { useThemeStore } from '../store/themeStore'
import { formatRemainingTime, isTrialLicense, isExpiringSoon } from '../utils/licenseTime'
import Sidebar from './Sidebar'
import LogoHorizontal from './LogoHorizontal'
import LogoIcon from './LogoIcon'

/**
 * Hook que carga y mantiene actualizado el estado de la red P2P.
 * Suscribe al evento network:status-change para actualizaciones en tiempo real.
 */
function useNetworkStatus() {
  const [netStatus, setNetStatus] = useState(null)

  useEffect(() => {
    // Carga el estado inicial al montar
    window.api.getNetworkStatus().then((res) => {
      if (res.success) setNetStatus(res.data)
    }).catch(() => {})

    // Suscribe a cambios en tiempo real (solo para nodos)
    const unsub = window.api.onNetworkStatusChange((status) => {
      setNetStatus((prev) => ({ ...prev, ...status }))
    })

    return () => unsub()
  }, [])

  return netStatus
}

/**
 * Determina si una fecha ISO es de hoy (en la zona horaria local).
 * @param {string|null} isoDate
 * @returns {boolean}
 */
function isToday(isoDate) {
  if (!isoDate) return false
  const today = new Date().toDateString()
  return new Date(isoDate).toDateString() === today
}

/**
 * Indicador de estado de la red P2P en el header.
 * Main: punto verde + "Servidor Local Activo"
 * Node online: punto verde + "Conectado al Principal"
 * Node offline: punto rojo + "Desconectado"
 * Sin config: nada
 */
function NetworkIndicator({ status }) {
  if (!status) return null

  let dot = 'bg-slate-500'
  let label = ''
  let tooltip = ''

  if (status.role === 'main') {
    dot   = status.serverRunning ? 'bg-emerald-400' : 'bg-red-400'
    label = status.serverRunning ? 'Servidor Activo' : 'Servidor Inactivo'
    tooltip = `Modo Principal — Puerto ${status.port ?? 4545}`
  } else {
    dot   = status.online ? 'bg-emerald-400' : 'bg-red-400'
    label = status.online ? 'Conectado al Principal' : 'Desconectado'
    tooltip = status.online
      ? `Sincronizado con ${status.mainUrl ?? '—'}`
      : 'Sin conexión con el servidor principal. Operando en modo offline.'
  }

  return (
    <div title={tooltip} className="flex items-center gap-1.5 cursor-default">
      <span className={`w-2 h-2 rounded-full ${dot}`} />
      <span className="text-xs text-slate-400 font-medium">{label}</span>
    </div>
  )
}

NetworkIndicator.propTypes = {
  status: PropTypes.object
}

/**
 * Indicador de estado de licencia en la parte inferior del sidebar.
 * Muestra tiempo restante para licencias de prueba o badge para vitalicias.
 */
function LicenseStatusIndicator() {
  const [licenseStatus, setLicenseStatus] = useState(null)

  useEffect(() => {
    // Carga el estado de licencia al montar
    window.api.checkLicenseStatus().then((res) => {
      if (res.success) {
        setLicenseStatus(res.data)
      }
    }).catch(() => {})

    // Suscribe a cambios de estado de licencia (si el IPC lo emite)
    const unsub = window.api.onLicenseStatusChange?.((status) => {
      setLicenseStatus(status)
    })

    return () => unsub?.()
  }, [])

  if (!licenseStatus?.isValid) {
    return null // La pantalla de bloqueo se muestra antes
  }

  // Licencia vitalicia: badge sutil
  if (licenseStatus.lifetime) {
    return (
      <span className="text-emerald-400 text-xs font-medium whitespace-nowrap flex items-center gap-1">
        <span>&#9733;</span> Pro
      </span>
    )
  }

  // Licencia de prueba: mostrar tiempo restante
  const remainingText = formatRemainingTime(licenseStatus.data?.exp)
  const expiringSoon = isExpiringSoon(licenseStatus.data?.exp)

  if (!remainingText) return null

  return (
    <span
      className={`text-xs font-medium whitespace-nowrap flex items-center gap-1 ${
        expiringSoon ? 'text-amber-300' : 'text-indigo-300'
      }`}
    >
      <span>{expiringSoon ? '⚠️' : '⏱️'}</span>
      <span>Prueba: {remainingText}</span>
    </span>
  )
}

/**
 * Layout principal de la aplicación autenticada.
 * Muestra la barra de navegación superior con indicador BCV, red P2P y usuario activo.
 */
export default function Layout({ children, currentSection }) {
  const currentUser = useAppStore((s) => s.currentUser)
  const currentRate = useAppStore((s) => s.currentRate)
  const logout      = useAppStore((s) => s.logout)
  const setCurrentUser = useAppStore((s) => s.setCurrentUser)
  const netStatus   = useNetworkStatus()
  const theme = useThemeStore((s) => s.theme)
  const cycleTheme = useThemeStore((s) => s.cycleTheme)

  // Sidebar
  const [sidebarOpen, setSidebarOpen] = useState(false)

  // Dropdown de perfil
  const [showProfile, setShowProfile] = useState(false)
  const profileRef = useRef(null)
  const [profileMsg, setProfileMsg] = useState('')

  useEffect(() => {
    function handleClick(e) {
      if (profileRef.current && !profileRef.current.contains(e.target)) {
        setShowProfile(false)
      }
    }
    if (showProfile) document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [showProfile])

  async function handleRegenerateVoidCode() {
    setProfileMsg('')
    const res = await window.api.updateUser({ userId: currentUser.id, regenerateVoidCode: true })
    if (res.success) {
      setCurrentUser({ ...currentUser, void_code: res.data.void_code })
      setProfileMsg('✅ Código regenerado')
    } else {
      setProfileMsg('❌ ' + (res.error || 'Error'))
    }
  }

  async function handlePrintVoidCode() {
    setProfileMsg('')
    if (!currentUser.void_code) {
      setProfileMsg('❌ No hay código de autorización')
      return
    }
    const res = await window.api.printVoidBarcode({ voidCode: currentUser.void_code })
    if (res.success) {
      setProfileMsg('✅ Código enviado a impresora')
    } else {
      setProfileMsg('❌ ' + (res.error || 'Error al imprimir'))
    }
  }

  const rateIsStale  = currentRate.rate > 0 && !isToday(currentRate.createdAt)
  const rateIsAbsent = currentRate.rate === 0

  // Color del indicador: gris si no hay tasa, ambar si desactualizada, verde si es de hoy
  const rateColorClass = rateIsAbsent
    ? 'text-slate-500'
    : rateIsStale
      ? 'text-amber-400'
      : 'text-emerald-400'

  const rateLabel = rateIsAbsent
    ? 'Sin tasa'
    : `BCV: ${parseFloat(currentRate.rate).toFixed(2)} Bs/$`

  const rateTooltip = rateIsStale
    ? `Tasa desactualizada — última actualización: ${new Date(currentRate.createdAt).toLocaleDateString('es-VE')}`
    : rateIsAbsent
      ? 'No se ha registrado ninguna tasa de cambio'
      : `Actualizada hoy por ${currentRate.updatedBy ?? 'sistema'}`

  return (
    <div className="min-h-screen bg-slate-900 flex flex-col">
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} section={currentSection} />

      <header className="bg-slate-800 border-b border-slate-700 px-6 py-3 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            onClick={() => setSidebarOpen(true)}
            className="text-slate-400 hover:text-white text-lg leading-none cursor-pointer transition-colors"
            title="Abrir menú"
          >
            ☰
          </button>
          <LogoIcon className="w-12 h-12" />
        </div>

        <div className="flex items-center gap-3 min-w-0 flex-wrap justify-end">
          {/* Selector de tema */}
          <button
            onClick={cycleTheme}
            title={
              theme === 'dark' ? 'Modo oscuro' : theme === 'light' ? 'Modo claro' : 'Modo sepia'
            }
            className="text-lg leading-none cursor-pointer transition-transform hover:scale-110 flex-shrink-0"
          >
            {theme === 'dark' ? '🌙' : theme === 'light' ? '☀️' : '📜'}
          </button>

          <span className="w-px h-4 bg-slate-700 flex-shrink-0" />

          {/* Indicador de licencia (trial/pro) */}
          <LicenseStatusIndicator />

          {/* Indicador de red P2P */}
          {netStatus && (
            <>
              <span className="w-px h-4 bg-slate-700 flex-shrink-0" />
              <NetworkIndicator status={netStatus} />
            </>
          )}

          {/* Indicador de tasa BCV con tooltip de estado */}
          <div title={rateTooltip} className="flex items-center gap-1.5 cursor-default flex-shrink-0">
            <span
              className={`w-2 h-2 rounded-full ${
                rateIsAbsent ? 'bg-slate-500' : rateIsStale ? 'bg-amber-400' : 'bg-emerald-400'
              }`}
            />
            <span className={`text-xs font-mono font-medium ${rateColorClass}`}>{rateLabel}</span>
            {rateIsStale && <span className="text-amber-400 text-xs">&#9888;</span>}
          </div>

          <span className="w-px h-4 bg-slate-700 flex-shrink-0" />

          {/* Perfil de usuario — dropdown */}
          <div ref={profileRef} className="relative">
            <button
              onClick={() => setShowProfile(!showProfile)}
              className="flex items-center gap-2 cursor-pointer focus:outline-none"
            >
              <div className="w-8 h-8 rounded-full bg-indigo-600 flex items-center justify-center">
                <span className="text-white text-sm font-semibold uppercase">
                  {currentUser?.username?.[0] ?? '?'}
                </span>
              </div>
              <div className="flex flex-col leading-tight text-left">
                <span className="text-white text-sm font-medium">{currentUser?.username}</span>
                <span className="text-slate-400 text-xs capitalize">{currentUser?.role}</span>
              </div>
            </button>

            {showProfile && (
              <div className="absolute right-0 mt-2 w-72 bg-slate-800 border border-slate-700 rounded-xl shadow-2xl z-50 p-4 flex flex-col gap-3">
                <div className="flex items-center gap-3 pb-3 border-b border-slate-700">
                  <div className="w-10 h-10 rounded-full bg-indigo-600 flex items-center justify-center flex-shrink-0">
                    <span className="text-white text-lg font-semibold uppercase">
                      {currentUser?.username?.[0] ?? '?'}
                    </span>
                  </div>
                  <div>
                    <p className="text-white font-medium text-sm">{currentUser?.username}</p>
                    <p className="text-slate-400 text-xs capitalize">{currentUser?.role}</p>
                  </div>
                </div>

                {currentUser?.role === 'admin' && (
                  <div className="flex flex-col gap-2">
                    <label className="text-xs text-slate-400 uppercase tracking-wider">🔐 Código de Autorización</label>
                    <div className="bg-slate-900 rounded-lg px-3 py-2 text-white text-sm font-mono break-all select-all">
                      {currentUser?.void_code || <span className="text-slate-500 italic">No asignado</span>}
                    </div>
                    <div className="flex gap-2">
                      <button onClick={handleRegenerateVoidCode}
                        className="flex-1 px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-amber-700 text-slate-300 hover:text-white text-xs transition-colors">
                        ↻ Regenerar
                      </button>
                      <button
                        onClick={handlePrintVoidCode}
                        disabled={!currentUser?.void_code}
                        className="flex-1 px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-indigo-700 text-slate-300 hover:text-white text-xs transition-colors disabled:opacity-40 disabled:cursor-not-allowed">
                        🖨️ Imprimir
                      </button>
                    </div>
                    {profileMsg && <p className="text-xs text-slate-400">{profileMsg}</p>}
                  </div>
                )}

                <button onClick={logout}
                  className="w-full py-2 rounded-lg border border-slate-600 text-slate-300 text-sm
                    hover:bg-slate-700 hover:text-white transition-colors">
                  Cerrar Sesión
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 px-6 py-4 flex flex-col min-h-0 overflow-y-auto">{children}</main>
    </div>
  )
}

Layout.propTypes = {
  children: PropTypes.node.isRequired,
  currentSection: PropTypes.string
}