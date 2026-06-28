import { useState, useEffect, useMemo } from 'react'
import {
  isValidVenezuelanRif,
  isValidRifCheckDigit,
  isValidJwtStructure,
  decodeJwtHeader,
  isValidBusinessName,
  isValidUsername,
  isValidPassword,
  passwordStrength,
  formatRif
} from '../utils/validators'
import { useAppStore } from '../store/appStore'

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

function StepLicense({ data, onChange, errors }) {
  const [copied, setCopied] = useState(false)

  // Decodifica el header del JWT para mostrar el algoritmo detectado
  const jwtHeader = useMemo(() => {
    if (!data.licenseKey) return null
    if (!isValidJwtStructure(data.licenseKey)) return null
    return decodeJwtHeader(data.licenseKey)
  }, [data.licenseKey])

  // Estado derivado de validación del RIF
  const isRifFormatValid = isValidVenezuelanRif(data.rif)
  const isRifCheckDigitValid = isValidRifCheckDigit(data.rif)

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
        {isRifFormatValid && isRifCheckDigitValid && (
          <p className="text-xs text-emerald-400 mt-1">✓ RIF válido</p>
        )}
        {isRifFormatValid && !isRifCheckDigitValid && (
          <p className="text-xs text-amber-400 mt-1">
            ⚠ Formato válido pero el dígito verificador no coincide con el algoritmo SENIAT
          </p>
        )}
      </Field>

      {/* Token de licencia RSA */}
      <Field
        label="🔐 Token de Licencia RSA"
        error={errors.licenseKey}
        hint={!jwtHeader ? 'Formato esperado: eyJ... (JWT firmado con RSA-256)' : null}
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
        {jwtHeader && (
          <p className="text-xs text-emerald-400 mt-1">
            ✓ Formato JWT válido ({jwtHeader.alg || 'algoritmo desconocido'})
          </p>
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

  // Validez derivada por paso (sin mostrar errores hasta que se intente avanzar)
  const stepValid = useMemo(() => {
    if (step === 1) {
      return isValidJwtStructure(form.licenseKey) &&
             isValidVenezuelanRif(form.rif) &&
             isValidRifCheckDigit(form.rif)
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
  }, [step, form])

  function handleNext() {
    if (!stepValid) {
      // Construye errores para mostrar feedback al usuario
      const newErrors = {}
      if (step === 1) {
        if (!isValidJwtStructure(form.licenseKey)) {
          newErrors.licenseKey = 'Pega un token JWT válido (3 partes separadas por puntos).'
        }
        if (!isValidVenezuelanRif(form.rif)) {
          newErrors.rif = 'Formato de RIF inválido. Ejemplo: J-12345678-0 o V-12345678.'
        } else if (!isValidRifCheckDigit(form.rif)) {
          newErrors.rif = 'El dígito verificador del RIF no coincide con el algoritmo SENIAT.'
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
      setSubmitError(`Licencia inválida: ${licenseRes.error}`)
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
          <h1 className="text-3xl font-bold text-white tracking-tight">Reina POS</h1>
          <p className="text-slate-400 mt-1 text-sm">Configuración inicial</p>
        </div>

        <div className="bg-slate-800/50 border border-slate-700 rounded-2xl p-8 shadow-2xl backdrop-blur-sm">
          <StepIndicator current={step} total={TOTAL_STEPS} />

          {step === 1 && <StepLicense data={form} onChange={handleChange} errors={errors} />}
          {step === 2 && <StepBusiness data={form} onChange={handleChange} errors={errors} />}
          {step === 3 && <StepAdmin data={form} onChange={handleChange} errors={errors} />}

          {submitError && (
            <div className="mt-4 p-3 bg-red-900/40 border border-red-700 rounded-lg">
              <p className="text-sm text-red-300">{submitError}</p>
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
                disabled={!stepValid}
                className="flex-1 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500
                  text-white transition-colors text-sm font-semibold
                  disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Siguiente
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
