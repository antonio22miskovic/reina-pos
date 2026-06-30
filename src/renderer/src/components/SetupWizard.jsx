import { useState, useEffect, useMemo } from 'react'
import {
  isValidVenezuelanRif,
  isValidJwtStructure,
  isValidJwtAlgorithm,
  decodeJwtHeader,
  decodeJwtPayload,
  normalizeRif,
  isValidBusinessName,
  isValidUsername,
  isValidPassword,
  passwordStrength,
  formatRif
} from '../utils/validators'
import { useAppStore } from '../store/appStore'
import LogoHorizontal from './LogoHorizontal'

// ─── Componente auxiliar: indicador de paso activo ──────────────────────────

function StepIndicator({ current, total }) {
  return (
    <div className="flex items-center justify-center gap-2 mb-8">
      {Array.from({ length: total }, (_, i) => (
        <div key={i} className="flex items-center gap-2">
          <div
            className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-semibold transition-colors
              ${i + 1 === current ? 'bg-indigo-500 text-white' : ''}
              ${i + 1 < current ? 'bg-indigo-800 text-indigo-300' : ''}
              ${i + 1 > current ? 'bg-slate-700 text-slate-400' : ''}
            `}
          >
            {i + 1 < current ? '✓' : i + 1}
          </div>
          {i < total - 1 && (
            <div className={`w-12 h-0.5 ${i + 1 < current ? 'bg-indigo-500' : 'bg-slate-700'}`} />
          )}
        </div>
      ))}
    </div>
  )
}

// ─── Componente auxiliar: indicador de campo válido ─────────────────────────

function ValidBadge({ show, label = 'Válido' }) {
  if (!show) return null
  return (
    <p className="text-xs text-emerald-400 mt-1 flex items-center gap-1">
      <span>✓</span>
      <span>{label}</span>
    </p>
  )
}

// ─── Componente auxiliar: barra de fuerza de contraseña ─────────────────────

function StrengthBar({ score }) {
  // score 0-5. Colores: 0-1 rojo, 2-3 ámbar, 4-5 verde
  const labels = ['', 'Muy débil', 'Débil', 'Aceptable', 'Fuerte', 'Muy fuerte']
  const colors = [
    'bg-slate-700',
    'bg-red-500',
    'bg-red-500',
    'bg-amber-500',
    'bg-emerald-500',
    'bg-emerald-500'
  ]
  const textColors = [
    'text-slate-500',
    'text-red-400',
    'text-red-400',
    'text-amber-400',
    'text-emerald-400',
    'text-emerald-400'
  ]

  return (
    <div className="mt-1.5">
      <div className="flex gap-1">
        {[1, 2, 3, 4, 5].map((i) => (
          <div
            key={i}
            className={`h-1.5 flex-1 rounded transition-colors ${
              i <= score ? colors[score] : 'bg-slate-700'
            }`}
          />
        ))}
      </div>
      {score > 0 && (
        <p className={`text-xs mt-1 ${textColors[score]}`}>{labels[score]}</p>
      )}
    </div>
  )
}

// ─── Componente auxiliar: campo de formulario con label y error ─────────────

function Field({ label, error, hint, children }) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-sm font-medium text-slate-300">{label}</label>
      {children}
      {hint && !error && <p className="text-xs text-slate-500 mt-0.5">{hint}</p>}
      {error && <p className="text-xs text-red-400 mt-0.5">{error}</p>}
    </div>
  )
}

// ─── Step 1: Licencia ───────────────────────────────────────────────────────

function StepLicense({ data, onChange, errors, tokenValidation }) {
  const [copied, setCopied] = useState(false)

  // Decodifica el header del JWT para mostrar el algoritmo detectado
  const jwtHeader = useMemo(() => {
    if (!data.licenseKey) return null
    if (!isValidJwtStructure(data.licenseKey)) return null
    return decodeJwtHeader(data.licenseKey)
  }, [data.licenseKey])

  // Estado derivado de validación del RIF
  const isRifFormatValid = isValidVenezuelanRif(data.rif)

  // Estado derivado de validación profunda del token (recibido del padre)
  const tokenStructureValid = isValidJwtStructure(data.licenseKey)
  const hasTokenStructure = tokenStructureValid && tokenValidation.header !== null
  const isTokenFullyValid =
    tokenStructureValid &&
    tokenValidation.hasRs256Algorithm &&
    tokenValidation.isBusinessIdMatch &&
    tokenValidation.isHwIdMatch &&
    !tokenValidation.isTokenExpired

  async function handleCopyMachineId() {
    try {
      await navigator.clipboard.writeText(data.hardwareId)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      const el = document.createElement('textarea')
      el.value = data.hardwareId
      document.body.appendChild(el)
      el.select()
      document.execCommand('copy')
      document.body.removeChild(el)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-xl font-bold text-white mb-1">Identidad de la Licencia</h2>
        <p className="text-sm text-slate-400">
          El RIF, el Machine ID y el token se validan juntos para activar el sistema.
        </p>
      </div>

      {/* Machine ID — identificador único de hardware de esta máquina */}
      <div className="bg-slate-800 rounded-lg p-4 border border-slate-700">
        <div className="flex items-center justify-between mb-2">
          <p className="text-xs text-slate-400 uppercase tracking-wider font-semibold">
            🖥️ Machine ID (Hardware Lock)
          </p>
          <button
            type="button"
            onClick={handleCopyMachineId}
            className={`text-xs px-2.5 py-1 rounded-md transition-colors font-medium
              ${copied
                ? 'bg-emerald-700/50 text-emerald-300 border border-emerald-700/50'
                : 'bg-slate-700 text-slate-300 hover:bg-slate-600 border border-slate-600'}`}
          >
            {copied ? '✓ Copiado' : '📋 Copiar'}
          </button>
        </div>
        <p className="text-xs font-mono text-indigo-300 break-all leading-relaxed">
          {data.hardwareId || 'Cargando...'}
        </p>
        <p className="text-xs text-slate-600 mt-2">
          Este ID es único para este equipo. La licencia solo funcionará en esta máquina.
        </p>
      </div>

      {/* RIF del Negocio — se pide aquí porque se valida junto con la licencia */}
      <Field
        label="🏢 RIF del Negocio"
        error={errors.rif}
        hint={!isRifFormatValid && data.rif ? 'Formato: J-12345678-0 o V-12345678' : null}
      >
        <input
          type="text"
          value={data.rif}
          onChange={(e) => onChange('rif', formatRif(e.target.value))}
          placeholder="J-12345678-0"
          maxLength={12}
          className={`bg-slate-800 border rounded-lg px-4 py-2.5 text-white placeholder-slate-500
            focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-colors
            ${errors.rif ? 'border-red-500' : 'border-slate-600'}`}
        />
        {isRifFormatValid && (
          <p className="text-xs text-emerald-400 mt-1">✓ RIF válido</p>
        )}
      </Field>

      {/* Token de licencia RSA */}
      <Field
        label="🔐 Token de Licencia RSA"
        error={errors.licenseKey}
        hint={!tokenStructureValid ? 'Formato esperado: eyJ... (JWT firmado con RSA-256)' : null}
      >
        <textarea
          value={data.licenseKey}
          onChange={(e) => onChange('licenseKey', e.target.value.trim())}
          placeholder="Pega aquí el token JWT generado por el proveedor..."
          rows={4}
          maxLength={4096}
          className={`bg-slate-800 border rounded-lg px-4 py-2.5 text-white placeholder-slate-500
            focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-colors
            font-mono text-xs resize-none
            ${errors.licenseKey ? 'border-red-500' : 'border-slate-600'}`}
        />
        {/* Validación de estructura + algoritmo */}
        {hasTokenStructure && (
          <p className="text-xs text-emerald-400 mt-1">
            ✓ Formato JWT válido ({jwtHeader.alg || 'algoritmo desconocido'})
          </p>
        )}
        {hasTokenStructure && !tokenValidation.hasRs256Algorithm && (
          <p className="text-xs text-amber-400 mt-1">
            ⚠ Algoritmo no soportado (debe ser RS256)
          </p>
        )}
        {/* Validación de contenido (payload) */}
        {hasTokenStructure && tokenValidation.payload && (
          <>
            {!tokenValidation.isBusinessIdMatch && (
              <p className="text-xs text-amber-400 mt-1">
                ⚠ El token no corresponde a este RIF
              </p>
            )}
            {!tokenValidation.isHwIdMatch && (
              <p className="text-xs text-amber-400 mt-1">
                ⚠ El token fue generado para otro equipo
              </p>
            )}
            {tokenValidation.isTokenExpired && (
              <p className="text-xs text-amber-400 mt-1">
                ⚠ El token ha expirado
              </p>
            )}
            {isTokenFullyValid && (
              <p className="text-xs text-emerald-400 mt-1">
                ✓ Token verificado para este RIF y este equipo
              </p>
            )}
          </>
        )}
      </Field>
    </div>
  )
}

// ─── Step 2: Datos del negocio ──────────────────────────────────────────────

function StepBusiness({ data, onChange, errors }) {
  // Estado derivado de validación
  const isBusinessNameValid = isValidBusinessName(data.businessName)

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-xl font-bold text-white mb-1">Datos del Negocio</h2>
        <p className="text-sm text-slate-400">Configura la información de tu empresa.</p>
      </div>

      <Field label="Nombre del Negocio" error={errors.businessName}>
        <input
          type="text"
          value={data.businessName}
          onChange={(e) => onChange('businessName', e.target.value)}
          placeholder="Mi Empresa C.A."
          maxLength={100}
          className={`bg-slate-800 border rounded-lg px-4 py-2.5 text-white placeholder-slate-500
            focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-colors
            ${errors.businessName ? 'border-red-500' : 'border-slate-600'}`}
        />
        <ValidBadge show={isBusinessNameValid} label="Nombre válido" />
      </Field>

      <div className="flex items-center justify-between bg-slate-800 border border-slate-700 rounded-lg px-4 py-3">
        <div>
          <p className="text-sm font-medium text-white">Sistema de Créditos (Fiados)</p>
          <p className="text-xs text-slate-400">Permite registrar ventas a crédito por cliente</p>
        </div>
        <button
          type="button"
          onClick={() => onChange('enableCreditSystem', !data.enableCreditSystem)}
          className={`relative w-11 h-6 rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500
            ${data.enableCreditSystem ? 'bg-indigo-500' : 'bg-slate-600'}`}
          aria-checked={data.enableCreditSystem}
          role="switch"
        >
          <span
            className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform
              ${data.enableCreditSystem ? 'translate-x-5' : 'translate-x-0'}`}
          />
        </button>
      </div>
    </div>
  )
}

// ─── Step 3: Cuenta administrador ───────────────────────────────────────────

function StepAdmin({ data, onChange, errors }) {
  const isUsernameValid = isValidUsername(data.username)
  const isPasswordValid = isValidPassword(data.password)
  const isConfirmValid = data.confirmPassword.length > 0 && data.password === data.confirmPassword
  const strength = passwordStrength(data.password)

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-xl font-bold text-white mb-1">Cuenta Administrador</h2>
        <p className="text-sm text-slate-400">
          Crea las credenciales del administrador principal del sistema.
        </p>
      </div>

      <Field label="Nombre de Usuario" error={errors.username}>
        <input
          type="text"
          value={data.username}
          onChange={(e) => onChange('username', e.target.value.trim())}
          placeholder="admin"
          autoComplete="off"
          maxLength={30}
          className={`bg-slate-800 border rounded-lg px-4 py-2.5 text-white placeholder-slate-500
            focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-colors
            ${errors.username ? 'border-red-500' : 'border-slate-600'}`}
        />
        <ValidBadge show={isUsernameValid} label="Usuario válido (3-30 caracteres, alfanumérico, _ o -)" />
      </Field>

      <Field label="Contraseña" error={errors.password}>
        <input
          type="password"
          value={data.password}
          onChange={(e) => onChange('password', e.target.value)}
          placeholder="Mínimo 8 caracteres"
          autoComplete="new-password"
          maxLength={128}
          className={`bg-slate-800 border rounded-lg px-4 py-2.5 text-white placeholder-slate-500
            focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-colors
            ${errors.password ? 'border-red-500' : 'border-slate-600'}`}
        />
        <StrengthBar score={strength} />
        {isPasswordValid && (
          <ValidBadge show={true} label="Contraseña válida (mínimo 8 caracteres)" />
        )}
      </Field>

      <Field label="Confirmar Contraseña" error={errors.confirmPassword}>
        <input
          type="password"
          value={data.confirmPassword}
          onChange={(e) => onChange('confirmPassword', e.target.value)}
          placeholder="Repite la contraseña"
          autoComplete="new-password"
          maxLength={128}
          className={`bg-slate-800 border rounded-lg px-4 py-2.5 text-white placeholder-slate-500
            focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-colors
            ${errors.confirmPassword ? 'border-red-500' : 'border-slate-600'}`}
        />
        <ValidBadge show={isConfirmValid} label="Las contraseñas coinciden" />
      </Field>
    </div>
  )
}

// ─── Componente principal: SetupWizard ──────────────────────────────────────

const TOTAL_STEPS = 3

const INITIAL_FORM = {
  hardwareId: '',
  licenseKey: '',
  businessName: '',
  rif: '',
  enableCreditSystem: false,
  username: '',
  password: '',
  confirmPassword: ''
}

export default function SetupWizard() {
  const setView = useAppStore((s) => s.setView)

  const [step, setStep] = useState(1)
  const [form, setForm] = useState(INITIAL_FORM)
  const [errors, setErrors] = useState({})
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isVerifying, setIsVerifying] = useState(false)
  const [submitError, setSubmitError] = useState(null)

  // Carga el Hardware ID al montar el wizard
  useEffect(() => {
    window.api.getHardwareId().then((res) => {
      if (res.success) setForm((f) => ({ ...f, hardwareId: res.data }))
    })
  }, [])

  function handleChange(field, value) {
    setForm((f) => ({ ...f, [field]: value }))
    setErrors((e) => ({ ...e, [field]: undefined }))
  }

  // ─── Validación profunda del token (decodifica payload sin verificar firma) ───

  const tokenValidation = useMemo(() => {
    // Si la estructura no es válida, todo lo demás es falso/null
    if (!isValidJwtStructure(form.licenseKey)) {
      return {
        payload: null,
        header: null,
        hasRs256Algorithm: false,
        isBusinessIdMatch: true,   // no aplicable
        isHwIdMatch: true,         // no aplicable
        isTokenExpired: false
      }
    }
    const header = decodeJwtHeader(form.licenseKey)
    const payload = decodeJwtPayload(form.licenseKey)
    return {
      payload,
      header,
      hasRs256Algorithm: header?.alg === 'RS256',
      isBusinessIdMatch: payload && form.rif
        ? normalizeRif(payload.businessId) === normalizeRif(form.rif)
        : true,
      isHwIdMatch: payload && form.hardwareId
        ? payload.hwId === form.hardwareId
        : true,
      isTokenExpired: payload && payload.exp !== undefined
        ? Math.floor(Date.now() / 1000) > payload.exp
        : false
    }
  }, [form.licenseKey, form.rif, form.hardwareId])

  // Validez derivada por paso (sin mostrar errores hasta que se intente avanzar)
  const stepValid = useMemo(() => {
    if (step === 1) {
      return isValidJwtStructure(form.licenseKey) &&
             isValidJwtAlgorithm(form.licenseKey) &&
             tokenValidation.isBusinessIdMatch &&
             tokenValidation.isHwIdMatch &&
             !tokenValidation.isTokenExpired &&
             isValidVenezuelanRif(form.rif)
    }
    if (step === 2) {
      return isValidBusinessName(form.businessName)
    }
    if (step === 3) {
      return isValidUsername(form.username) &&
             isValidPassword(form.password) &&
             form.password === form.confirmPassword
    }
    return false
  }, [step, form, tokenValidation])

  // Mapeo de códigos de razón del backend a mensajes amigables
  const FRIENDLY_LICENSE_ERRORS = {
    INVALID:              'El token no es válido. Verifica que esté completo y sin modificar.',
    EXPIRED:              'La licencia ha expirado. Contacta al proveedor para renovarla.',
    HARDWARE_MISMATCH:    'Esta licencia fue generada para otro equipo. Solicita una nueva con el Machine ID actual.',
    BUSINESS_ID_MISMATCH: 'La licencia no corresponde a este RIF. Verifica que coincida con el registrado.',
    NOT_FOUND:            'No se encontró la licencia en la base de datos.',
    NO_PUBLIC_KEY:        'Falta la llave pública de verificación. Contacta al soporte técnico.',
    CLOCK_MANIPULATION:   'Se detectó manipulación del reloj del sistema. Restaura la hora correcta.'
  }

  async function handleNext() {
    if (!stepValid) {
      // Construye errores para mostrar feedback al usuario
      const newErrors = {}
      if (step === 1) {
        if (!isValidJwtStructure(form.licenseKey)) {
          newErrors.licenseKey = 'Pega un token JWT válido (3 partes separadas por puntos).'
        } else if (!isValidJwtAlgorithm(form.licenseKey)) {
          newErrors.licenseKey = 'El algoritmo del token debe ser RS256 (firma RSA).'
        } else if (!tokenValidation.isBusinessIdMatch) {
          newErrors.licenseKey = 'El token no corresponde a este RIF. Solicita una licencia para este negocio.'
        } else if (!tokenValidation.isHwIdMatch) {
          newErrors.licenseKey = 'El token fue generado para otro equipo. Solicita una licencia con el Machine ID de este equipo.'
        } else if (tokenValidation.isTokenExpired) {
          newErrors.licenseKey = 'El token ha expirado. Contacta al proveedor para renovarlo.'
        }
        if (!isValidVenezuelanRif(form.rif)) {
          newErrors.rif = 'Formato de RIF inválido. Ejemplo: J-12345678-0 o V-12345678.'
        }
      }
      if (step === 2) {
        if (!isValidBusinessName(form.businessName)) {
          newErrors.businessName = 'Nombre inválido (3-100 caracteres, letras, números y puntuación común).'
        }
      }
      if (step === 3) {
        if (!isValidUsername(form.username)) {
          newErrors.username = 'Usuario inválido (3-30 caracteres, alfanumérico, _ o -).'
        }
        if (!isValidPassword(form.password)) {
          newErrors.password = 'La contraseña debe tener al menos 8 caracteres.'
        }
        if (form.password !== form.confirmPassword) {
          newErrors.confirmPassword = 'Las contraseñas no coinciden.'
        }
      }
      setErrors(newErrors)
      return
    }

    // Step 1: validación backend con firma RSA antes de avanzar.
    // La validación client-side (estructura + contenido del payload) ya pasó,
    // pero la firma RSA solo la puede verificar el main process.
    if (step === 1) {
      setIsVerifying(true)
      setSubmitError(null)
      try {
        const res = await window.api.verifyLicense({
          token: form.licenseKey,
          rif:   form.rif
        })
        if (!res.success) {
          const friendly = FRIENDLY_LICENSE_ERRORS[res.error] || res.error || 'No se pudo verificar la licencia.'
          setSubmitError(friendly)
          return
        }
        // Token válido: avanzar a Step 2
        setStep(2)
      } finally {
        setIsVerifying(false)
      }
      return
    }

    setStep((s) => s + 1)
  }

  function handleBack() {
    setStep((s) => s - 1)
    setErrors({})
  }

  async function handleSubmit() {
    if (!stepValid) return

    setIsSubmitting(true)
    setSubmitError(null)

    // Verifica el token RSA antes de guardar la configuración
    const licenseRes = await window.api.verifyAndSaveLicense({
      token: form.licenseKey,
      rif:   form.rif
    })
    if (!licenseRes.success) {
      setIsSubmitting(false)
      const friendly = FRIENDLY_LICENSE_ERRORS[licenseRes.error] || licenseRes.error || 'No se pudo verificar la licencia.'
      setSubmitError(friendly)
      return
    }

    const response = await window.api.saveInitialConfig({
      licenseKey: form.licenseKey,
      businessName: form.businessName,
      rif: form.rif,
      enableCreditSystem: form.enableCreditSystem,
      username: form.username,
      password: form.password
    })

    setIsSubmitting(false)

    if (response.success) {
      setView('login')
    } else {
      setSubmitError(response.error ?? 'Error desconocido al guardar la configuración.')
    }
  }

  return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <LogoHorizontal height={36} className="mx-auto" />
          <p className="text-slate-400 mt-1 text-sm">Configuración inicial</p>
        </div>

        <div className="bg-slate-800/50 border border-slate-700 rounded-2xl p-8 shadow-2xl backdrop-blur-sm">
          <StepIndicator current={step} total={TOTAL_STEPS} />

          {step === 1 && <StepLicense data={form} onChange={handleChange} errors={errors} tokenValidation={tokenValidation} />}
          {step === 2 && <StepBusiness data={form} onChange={handleChange} errors={errors} />}
          {step === 3 && <StepAdmin data={form} onChange={handleChange} errors={errors} />}

          {submitError && (
            <div className="mt-5 relative overflow-hidden rounded-xl border border-red-800/50 bg-gradient-to-br from-red-950/70 to-red-900/30 p-4 shadow-lg shadow-red-950/20">
              <div className="flex items-start gap-3">
                <div className="flex-shrink-0 w-10 h-10 rounded-full bg-red-500/20 border border-red-500/30 flex items-center justify-center">
                  <span className="text-xl">⚠️</span>
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="text-sm font-semibold text-red-200 mb-1">
                    No se pudo activar la licencia
                  </h3>
                  <p className="text-sm text-red-300/90 leading-relaxed">
                    {submitError}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSubmitError(null)}
                  className="flex-shrink-0 text-red-400/60 hover:text-red-300 transition-colors p-1 -mt-1 -mr-1"
                  aria-label="Cerrar error"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>
          )}

          <div className="flex justify-between mt-8 gap-3">
            {step > 1 ? (
              <button
                type="button"
                onClick={handleBack}
                className="flex-1 px-4 py-2.5 rounded-lg border border-slate-600 text-slate-300
                  hover:bg-slate-700 transition-colors text-sm font-medium"
              >
                Atrás
              </button>
            ) : (
              <div className="flex-1" />
            )}

            {step < TOTAL_STEPS ? (
              <button
                type="button"
                onClick={handleNext}
                disabled={!stepValid || isVerifying}
                className="flex-1 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500
                  text-white transition-colors text-sm font-semibold
                  disabled:opacity-40 disabled:cursor-not-allowed
                  flex items-center justify-center gap-2"
              >
                {isVerifying ? (
                  <>
                    <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Verificando licencia...</span>
                  </>
                ) : (
                  <>Siguiente</>
                )}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSubmit}
                disabled={!stepValid || isSubmitting}
                className="flex-1 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500
                  text-white transition-colors text-sm font-semibold
                  disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {isSubmitting ? 'Guardando...' : 'Finalizar'}
              </button>
            )}
          </div>
        </div>

        <p className="text-center text-xs text-slate-600 mt-4">Reina POS v1.0.0</p>
      </div>
    </div>
  )
}
