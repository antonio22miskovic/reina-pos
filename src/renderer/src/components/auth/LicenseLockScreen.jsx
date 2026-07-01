import { useState, useEffect, useMemo } from 'react'
import LogoHorizontal from '../LogoHorizontal'
import {
  isValidVenezuelanRif,
  isValidJwtStructure,
  decodeJwtHeader,
  formatRif
} from '../../utils/validators'

/**
 * Mensajes de UI para cada código de razón de bloqueo.
 * Permite mostrar mensajes claros y accionables al usuario.
 */
const LOCK_MESSAGES = {
  EXPIRED: {
    title:    'Periodo de prueba terminado',
    subtitle: 'Tu licencia de prueba ha expirado. Contacta al proveedor para renovarla.',
    icon:     '⏰',
    color:    'text-amber-400'
  },
  HARDWARE_MISMATCH: {
    title:    'Licencia no válida para este equipo',
    subtitle: 'Esta licencia fue generada para otro hardware. Solicita una nueva licencia con el Machine ID de este equipo.',
    icon:     '🔒',
    color:    'text-red-400'
  },
  BUSINESS_ID_MISMATCH: {
    title:    'Licencia para otro negocio',
    subtitle: 'Esta licencia fue generada para otro RIF. Solicita una licencia con el RIF de este negocio.',
    icon:     '🏢',
    color:    'text-orange-400'
  },
  CLOCK_MANIPULATION: {
    title:    'Reloj del sistema manipulado',
    subtitle: 'Se detectó una manipulación del reloj. Restaura la hora correcta para continuar.',
    icon:     '🕐',
    color:    'text-red-400'
  },
  NOT_FOUND: {
    title:    'Reina POS no está activado',
    subtitle: 'No se encontró una licencia válida. Ingresa tu token de activación para continuar.',
    icon:     '🔑',
    color:    'text-indigo-400'
  },
  INVALID: {
    title:    'Token de licencia inválido',
    subtitle: 'El token proporcionado no es válido o ha sido modificado. Verifica el token con tu proveedor.',
    icon:     '⚠️',
    color:    'text-red-400'
  },
  NO_PUBLIC_KEY: {
    title:    'Error de configuración',
    subtitle: 'No se encontró la llave pública de verificación. Contacta al soporte técnico.',
    icon:     '🛠️',
    color:    'text-slate-400'
  }
}

/**
 * Mapeo de códigos de razón del backend a mensajes amigables para el usuario.
 * El backend retorna códigos como 'INVALID', 'HARDWARE_MISMATCH', etc.
 */
const FRIENDLY_ERRORS = {
  INVALID:              'El token no es válido. Verifica que esté completo y sin modificar.',
  EXPIRED:              'La licencia ha expirado. Contacta al proveedor para renovarla.',
  HARDWARE_MISMATCH:    'La licencia fue generada para otro equipo. Solicita una nueva con el Machine ID actual.',
  BUSINESS_ID_MISMATCH: 'La licencia no corresponde a este RIF. Verifica que coincida con el registrado.',
  NOT_FOUND:            'No se encontró la licencia en la base de datos.',
  NO_PUBLIC_KEY:        'Falta la llave pública de verificación. Contacta al soporte técnico.',
  CLOCK_MANIPULATION:   'Se detectó manipulación del reloj del sistema. Restaura la hora correcta.'
}

const ACTIVATION_TIMEOUT_MS = 10_000

export default function LicenseLockScreen({ reason = 'NOT_FOUND', onUnlock }) {
  const [machineId, setMachineId]   = useState('')
  const [rif, setRif]               = useState('')
  const [token, setToken]           = useState('')
  const [isActivating, setIsActivating] = useState(false)
  const [activateError, setActivateError] = useState(null)
  const [copied, setCopied]         = useState(false)

  // Validez derivada (tiempo real)
  const isRifValid = useMemo(() => isValidVenezuelanRif(rif), [rif])
  const isTokenValid = useMemo(() => isValidJwtStructure(token), [token])
  const isFormValid = isRifValid && isTokenValid

  // Header del JWT para mostrar el algoritmo detectado
  const jwtHeader = useMemo(() => {
    if (!isTokenValid) return null
    return decodeJwtHeader(token)
  }, [token, isTokenValid])

  // Carga el Machine ID al montar la pantalla
  useEffect(() => {
    window.api.getMachineId().then((res) => {
      if (res.success) setMachineId(res.data)
    }).catch(() => {})
  }, [])

  async function handleCopyMachineId() {
    try {
      await navigator.clipboard.writeText(machineId)
    } catch {
      const el = document.createElement('textarea')
      el.value = machineId
      document.body.appendChild(el)
      el.select()
      document.execCommand('copy')
      document.body.removeChild(el)
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  /**
   * Activa la licencia con el token ingresado.
   * Robusto contra:
   *   - Excepciones del IPC (try/catch)
   *   - Cuelgues del main process (timeout 10s con Promise.race)
   *   - finally garantiza que isActivating siempre se resetee
   */
  async function handleActivate(e) {
    e?.preventDefault()
    if (!isFormValid || isActivating) return

    setIsActivating(true)
    setActivateError(null)

    console.log('[LicenseLock] Activando licencia...', {
      rifLen: rif.trim().length,
      tokenLen: token.trim().length
    })

    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(
        () => reject(new Error('Timeout: el proceso principal no respondió en 10s')),
        ACTIVATION_TIMEOUT_MS
      )
    )

    try {
      const res = await Promise.race([
        window.api.verifyAndSaveLicense({
          token: token.trim(),
          rif:   rif.trim().toUpperCase()
        }),
        timeoutPromise
      ])

      console.log('[LicenseLock] Respuesta recibida:', res)

      if (res.success) {
        onUnlock()
      } else {
        const friendly = FRIENDLY_ERRORS[res.error] || res.error || 'Token inválido. Verifica el token con tu proveedor.'
        setActivateError(friendly)
      }
    } catch (err) {
      console.error('[LicenseLock] Error al activar:', err)
      setActivateError(`Error: ${err.message}. Revisa la consola del main process.`)
    } finally {
      setIsActivating(false)
    }
  }

  const msg = LOCK_MESSAGES[reason] ?? LOCK_MESSAGES.NOT_FOUND

  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
      <div className="w-full max-w-lg flex flex-col gap-6">

        <div className="flex flex-col items-center">
          <div className="text-5xl mb-3">{msg.icon}</div>
          <LogoHorizontal className="w-64" />
          <p className={`text-lg font-semibold mt-3 ${msg.color}`}>{msg.title}</p>
          <p className="text-slate-400 text-sm mt-1 max-w-md text-center">{msg.subtitle}</p>
        </div>

        {/* Machine ID */}
        <div className="bg-slate-900 border border-slate-700 rounded-xl p-4">
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs text-slate-400 uppercase tracking-wider font-semibold">
              🖥️ Machine ID de este equipo
            </p>
            <button
              onClick={handleCopyMachineId}
              disabled={!machineId}
              className={`text-xs px-3 py-1 rounded-lg transition-colors font-medium
                ${copied
                  ? 'bg-emerald-700/50 text-emerald-300 border border-emerald-700/50'
                  : 'bg-slate-700 text-slate-300 hover:bg-slate-600 border border-slate-600'}`}
            >
              {copied ? '✓ Copiado' : '📋 Copiar'}
            </button>
          </div>
          <p className="text-xs font-mono text-indigo-300 break-all leading-relaxed">
            {machineId || 'Cargando...'}
          </p>
          <p className="text-xs text-slate-600 mt-2">
            Envía este ID a tu proveedor para obtener el token de activación.
          </p>
        </div>

        {/* Formulario de activación */}
        <form onSubmit={handleActivate} className="bg-slate-900 border border-slate-700 rounded-xl p-5 flex flex-col gap-4">
          <div>
            <label className="text-sm font-medium text-slate-300 block mb-1.5">
              🏢 RIF del Negocio
            </label>
            <input
              type="text"
              value={rif}
              onChange={(e) => { setRif(formatRif(e.target.value)); setActivateError(null) }}
              placeholder="J-7237626382"
              maxLength={12}
              className="w-full bg-slate-800 border border-slate-600 rounded-lg px-3 py-2.5
                text-white text-sm placeholder-slate-500 focus:outline-none focus:ring-2
                focus:ring-indigo-500 transition-colors"
            />
            {isRifValid && (
              <p className="text-xs text-emerald-400 mt-1">
                ✓ RIF válido
              </p>
            )}
            <p className="text-xs text-slate-600 mt-1">
              Ingresa el RIF de tu negocio (será validado contra la licencia)
            </p>
          </div>

          <div>
            <label className="text-sm font-medium text-slate-300 block mb-1.5">
              🔐 Token de Activación JWT
            </label>
            <textarea
              value={token}
              onChange={(e) => { setToken(e.target.value.trim()); setActivateError(null) }}
              placeholder="Pega aquí el token JWT proporcionado por tu proveedor..."
              rows={5}
              maxLength={4096}
              className="w-full bg-slate-800 border border-slate-600 rounded-lg px-3 py-2.5
                text-white text-xs placeholder-slate-500 focus:outline-none focus:ring-2
                focus:ring-indigo-500 transition-colors font-mono resize-none"
            />
            {jwtHeader && (
              <p className="text-xs text-emerald-400 mt-1">
                ✓ JWT válido ({jwtHeader.alg || 'algoritmo desconocido'})
              </p>
            )}
            <p className="text-xs text-slate-600 mt-1">
              Formato: eyJ... (JWT firmado con RSA-256)
            </p>
          </div>

          {activateError && (
            <div className="bg-red-950/50 border border-red-800/50 rounded-lg px-4 py-3">
              <p className="text-red-400 text-sm">{activateError}</p>
            </div>
          )}

          <button
            type="submit"
            disabled={!isFormValid || isActivating}
            className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white
              font-bold text-sm transition-colors disabled:opacity-40 disabled:cursor-not-allowed
              flex items-center justify-center gap-2"
          >
            {isActivating ? (
              <><span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /><span>Verificando...</span></>
            ) : (
              <><span>🔓</span><span>Activar Reina POS</span></>
            )}
          </button>
        </form>

        <p className="text-center text-xs text-slate-700">
          Reina POS — Sistema de Punto de Venta · Licencia RSA-2048
        </p>
      </div>
    </div>
  )
}
