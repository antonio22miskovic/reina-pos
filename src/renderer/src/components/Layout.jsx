import PropTypes from 'prop-types'
import { useState, useEffect } from 'react'
import { useAppStore } from '../store/appStore'
import { formatRemainingTime, isTrialLicense, isExpiringSoon } from '../utils/licenseTime'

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

  // Licencia vitalicia: no mostrar nada o badge sutil
  if (licenseStatus.lifetime) {
    return (
      <div className="mt-auto pt-4 border-t border-slate-700">
        <div className="flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-900/30 border border-emerald-800/50">
          <span className="text-emerald-400 text-xs">&#9733;</span>
          <span className="text-emerald-300 text-xs font-medium">Versión Pro</span>
        </div>
      </div>
    )
  }

  // Licencia de prueba: mostrar tiempo restante
  const remainingText = formatRemainingTime(licenseStatus.data?.exp)
  const expiringSoon = isExpiringSoon(licenseStatus.data?.exp)

  if (!remainingText) return null

  return (
    <div className="mt-auto pt-4 border-t border-slate-700">
      <div
        className={`flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium ${
          expiringSoon
            ? 'bg-amber-900/30 border border-amber-800/50 text-amber-300'
            : 'bg-indigo-900/30 border border-indigo-800/50 text-indigo-300'
        }`}
      >
        <span>{expiringSoon ? '&#9888;' : '&#128197;'}</span>
        <span>Prueba: {remainingText}</span>
      </div>
    </div>
  )
}

/**
 * Layout principal de la aplicación autenticada.
 * Muestra la barra de navegación superior con indicador BCV, red P2P y usuario activo.
 */
export default function Layout({ children }) {
  const currentUser = useAppStore((s) => s.currentUser)
  const currentRate = useAppStore((s) => s.currentRate)
  const logout      = useAppStore((s) => s.logout)
  const netStatus   = useNetworkStatus()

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
      <header className="bg-slate-800 border-b border-slate-700 px-6 py-3 flex items-center justify-between">
        <span className="text-white font-bold text-lg tracking-tight">Nexa POS</span>

        <div className="flex items-center gap-5">
          {/* Indicador de licencia (trial/pro) */}
          <LicenseStatusIndicator />

          {/* Indicador de red P2P */}
          {netStatus && (
            <>
              <div className="w-px h-5 bg-slate-700" />
              <NetworkIndicator status={netStatus} />
            </>
          )}

          {/* Indicador de tasa BCV con tooltip de estado */}
          <div title={rateTooltip} className="flex items-center gap-1.5 cursor-default">
            <span
              className={`w-2 h-2 rounded-full ${
                rateIsAbsent ? 'bg-slate-500' : rateIsStale ? 'bg-amber-400' : 'bg-emerald-400'
              }`}
            />
            <span className={`text-sm font-mono font-medium ${rateColorClass}`}>{rateLabel}</span>
            {rateIsStale && <span className="text-amber-400 text-xs">&#9888;</span>}
          </div>

          <div className="w-px h-5 bg-slate-700" />

          {/* Información del usuario autenticado */}
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-full bg-indigo-600 flex items-center justify-center">
              <span className="text-white text-sm font-semibold uppercase">
                {currentUser?.username?.[0] ?? '?'}
              </span>
            </div>
            <div className="flex flex-col leading-tight">
              <span className="text-white text-sm font-medium">{currentUser?.username}</span>
              <span className="text-slate-400 text-xs capitalize">{currentUser?.role}</span>
            </div>
          </div>

          <button
            onClick={logout}
            className="px-3 py-1.5 rounded-lg border border-slate-600 text-slate-300 text-sm
              hover:bg-slate-700 hover:text-white transition-colors"
          >
            Logout
          </button>
        </div>
      </header>

      <main className="flex-1 p-6">{children}</main>
    </div>
  )
}

Layout.propTypes = {
  children: PropTypes.node.isRequired
}