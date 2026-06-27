import { useState, useEffect } from 'react'
import { isValidVenezuelanRif, isValidPassword } from '../utils/validators'
import { useAppStore } from '../store/appStore'

// â”€â”€â”€ Componente auxiliar: indicador de paso activo â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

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
            {i + 1 < current ? 'âœ“' : i + 1}
          </div>
          {i < total - 1 && (
            <div className={`w-12 h-0.5 ${i + 1 < current ? 'bg-indigo-500' : 'bg-slate-700'}`} />
          )}
        </div>
      ))}
    </div>
  )
}

// â”€â”€â”€ Componente auxiliar: campo de formulario con label y error â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function Field({ label, error, children }) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-sm font-medium text-slate-300">{label}</label>
      {children}
      {/* Mensaje de error con color rojo segÃºn las reglas de validaciÃ³n */}
      {error && <p className="text-xs text-red-400 mt-0.5">{error}</p>}
    </div>
  )
}

// â”€â”€â”€ Step 1: Licencia â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function StepLicense({ data, onChange, errors }) {
  const [copied, setCopied] = useState(false)

  // Copia el Machine ID al portapapeles
  async function handleCopyMachineId() {
    try {
      await navigator.clipboard.writeText(data.hardwareId)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Fallback para entornos sin clipboard API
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
        <h2 className="text-xl font-bold text-white mb-1">ActivaciÃ³n de Licencia</h2>
        <p className="text-sm text-slate-400">
          Comparte tu Machine ID con el proveedor para obtener tu token de licencia.
        </p>
      </div>

      {/* Machine ID â€” identificador Ãºnico de hardware de esta mÃ¡quina */}
      <div className="bg-slate-800 rounded-lg p-4 border border-slate-700">
        <div className="flex items-center justify-between mb-2">
          <p className="text-xs text-slate-400 uppercase tracking-wider font-semibold">
            ðŸ–¥ï¸ Machine ID (Hardware Lock)
          </p>
          <button
            type="button"
            onClick={handleCopyMachineId}
            className={`text-xs px-2.5 py-1 rounded-md transition-colors font-medium
              ${copied
                ? 'bg-emerald-700/50 text-emerald-300 border border-emerald-700/50'
                : 'bg-slate-700 text-slate-300 hover:bg-slate-600 border border-slate-600'}`}
          >
            {copied ? 'âœ“ Copiado' : 'ðŸ“‹ Copiar'}
          </button>
        </div>
        <p className="text-xs font-mono text-indigo-300 break-all leading-relaxed">
          {data.hardwareId || 'Cargando...'}
        </p>
        <p className="text-xs text-slate-600 mt-2">
          Este ID es Ãºnico para este equipo. La licencia solo funcionarÃ¡ en esta mÃ¡quina.
        </p>
      </div>

      {/* Token de licencia RSA â€” generado por el desarrollador con license-gen.js */}
      <Field label="Token de Licencia RSA" error={errors.licenseKey}>
        <textarea
          value={data.licenseKey}
          onChange={(e) => onChange('licenseKey', e.target.value)}
          placeholder="Pega aquÃ­ el token JWT generado por el proveedor..."
          rows={4}
          className={`bg-slate-800 border rounded-lg px-4 py-2.5 text-white placeholder-slate-500
            focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-colors
            font-mono text-xs resize-none
            ${errors.licenseKey ? 'border-red-500' : 'border-slate-600'}`}
        />
        <p className="text-xs text-slate-500">
          El token tiene el formato: eyJ... (JWT firmado con RSA-256)
        </p>
      </Field>
    </div>
  )
}

// â”€â”€â”€ Step 2: Datos del negocio â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function StepBusiness({ data, onChange, errors }) {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-xl font-bold text-white mb-1">Datos del Negocio</h2>
        <p className="text-sm text-slate-400">Configura la informaciÃ³n de tu empresa.</p>
      </div>

      <Field label="Nombre del Negocio" error={errors.businessName}>
        <input
          type="text"
          value={data.businessName}
          onChange={(e) => onChange('businessName', e.target.value)}
          placeholder="Mi Empresa C.A."
          className={`bg-slate-800 border rounded-lg px-4 py-2.5 text-white placeholder-slate-500
            focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-colors
            ${errors.businessName ? 'border-red-500' : 'border-slate-600'}`}
        />
      </Field>

      <Field label="RIF" error={errors.rif}>
        <input
          type="text"
          value={data.rif}
          onChange={(e) => onChange('rif', e.target.value)}
          placeholder="J-12345678-0"
          className={`bg-slate-800 border rounded-lg px-4 py-2.5 text-white placeholder-slate-500
            focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-colors
            ${errors.rif ? 'border-red-500' : 'border-slate-600'}`}
        />
        {/* Hint de formato siempre visible para guiar al usuario */}
        {!errors.rif && (
          <p className="text-xs text-slate-500">Formato: J-12345678-0 o V-12345678</p>
        )}
      </Field>

      {/* Toggle para el sistema de crÃ©ditos (fiados) */}
      <div className="flex items-center justify-between bg-slate-800 border border-slate-700 rounded-lg px-4 py-3">
        <div>
          <p className="text-sm font-medium text-white">Sistema de CrÃ©ditos (Fiados)</p>
          <p className="text-xs text-slate-400">Permite registrar ventas a crÃ©dito por cliente</p>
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

// â”€â”€â”€ Step 3: Cuenta administrador â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function StepAdmin({ data, onChange, errors }) {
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
          onChange={(e) => onChange('username', e.target.value)}
          placeholder="admin"
          autoComplete="off"
          className={`bg-slate-800 border rounded-lg px-4 py-2.5 text-white placeholder-slate-500
            focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-colors
            ${errors.username ? 'border-red-500' : 'border-slate-600'}`}
        />
      </Field>

      <Field label="ContraseÃ±a" error={errors.password}>
        <input
          type="password"
          value={data.password}
          onChange={(e) => onChange('password', e.target.value)}
          placeholder="MÃ­nimo 8 caracteres"
          autoComplete="new-password"
          className={`bg-slate-800 border rounded-lg px-4 py-2.5 text-white placeholder-slate-500
            focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-colors
            ${errors.password ? 'border-red-500' : 'border-slate-600'}`}
        />
      </Field>

      <Field label="Confirmar ContraseÃ±a" error={errors.confirmPassword}>
        <input
          type="password"
          value={data.confirmPassword}
          onChange={(e) => onChange('confirmPassword', e.target.value)}
          placeholder="Repite la contraseÃ±a"
          autoComplete="new-password"
          className={`bg-slate-800 border rounded-lg px-4 py-2.5 text-white placeholder-slate-500
            focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-colors
            ${errors.confirmPassword ? 'border-red-500' : 'border-slate-600'}`}
        />
      </Field>
    </div>
  )
}

// â”€â”€â”€ Componente principal: SetupWizard â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

const TOTAL_STEPS = 3

const INITIAL_FORM = {
  // Step 1
  hardwareId: '',
  licenseKey: '',
  // Step 2
  businessName: '',
  rif: '',
  enableCreditSystem: false,
  // Step 3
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

  // Actualiza un campo del formulario y limpia su error al editar
  function handleChange(field, value) {
    setForm((f) => ({ ...f, [field]: value }))
    setErrors((e) => ({ ...e, [field]: undefined }))
  }

  // Valida los campos del paso actual; retorna true si son vÃ¡lidos
  function validateCurrentStep() {
    const newErrors = {}

    if (step === 1) {
      if (!form.licenseKey.trim()) newErrors.licenseKey = 'La clave de licencia es requerida.'
    }

    if (step === 2) {
      if (!form.businessName.trim()) newErrors.businessName = 'El nombre del negocio es requerido.'
      if (!isValidVenezuelanRif(form.rif))
        newErrors.rif = 'Formato invÃ¡lido. Ejemplo: J-12345678-0 o V-12345678.'
    }

    if (step === 3) {
      if (!form.username.trim() || form.username.trim().length < 3)
        newErrors.username = 'El usuario debe tener al menos 3 caracteres.'
      if (!isValidPassword(form.password))
        newErrors.password = 'La contraseÃ±a debe tener al menos 8 caracteres.'
      if (form.password !== form.confirmPassword)
        newErrors.confirmPassword = 'Las contraseÃ±as no coinciden.'
    }

    setErrors(newErrors)
    return Object.keys(newErrors).length === 0
  }

  function handleNext() {
    if (validateCurrentStep()) setStep((s) => s + 1)
  }

  function handleBack() {
    setStep((s) => s - 1)
    setErrors({})
  }

  // EnvÃ­a la configuraciÃ³n al proceso principal y redirige al login si es exitoso
  async function handleSubmit() {
    if (!validateCurrentStep()) return

    setIsSubmitting(true)
    setSubmitError(null)

    // Verifica el token RSA antes de guardar la configuraciÃ³n
    const licenseRes = await window.api.verifyAndSaveLicense({ token: form.licenseKey })
    if (!licenseRes.success) {
      setIsSubmitting(false)
      setSubmitError(`Licencia invÃ¡lida: ${licenseRes.error}`)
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
      // ConfiguraciÃ³n guardada: redirige al login
      setView('login')
    } else {
      setSubmitError(response.error ?? 'Error desconocido al guardar la configuraciÃ³n.')
    }
  }

  return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        {/* Cabecera */}
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold text-white tracking-tight">Reina POS</h1>
          <p className="text-slate-400 mt-1 text-sm">ConfiguraciÃ³n inicial</p>
        </div>

        {/* Tarjeta del wizard */}
        <div className="bg-slate-800/50 border border-slate-700 rounded-2xl p-8 shadow-2xl backdrop-blur-sm">
          <StepIndicator current={step} total={TOTAL_STEPS} />

          {/* Contenido del paso activo */}
          {step === 1 && <StepLicense data={form} onChange={handleChange} errors={errors} />}
          {step === 2 && <StepBusiness data={form} onChange={handleChange} errors={errors} />}
          {step === 3 && <StepAdmin data={form} onChange={handleChange} errors={errors} />}

          {/* Error global de envÃ­o */}
          {submitError && (
            <div className="mt-4 p-3 bg-red-900/40 border border-red-700 rounded-lg">
              <p className="text-sm text-red-300">{submitError}</p>
            </div>
          )}

          {/* NavegaciÃ³n entre pasos */}
          <div className="flex justify-between mt-8 gap-3">
            {step > 1 ? (
              <button
                type="button"
                onClick={handleBack}
                className="flex-1 px-4 py-2.5 rounded-lg border border-slate-600 text-slate-300
                  hover:bg-slate-700 transition-colors text-sm font-medium"
              >
                AtrÃ¡s
              </button>
            ) : (
              <div className="flex-1" />
            )}

            {step < TOTAL_STEPS ? (
              <button
                type="button"
                onClick={handleNext}
                className="flex-1 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500
                  text-white transition-colors text-sm font-semibold"
              >
                Siguiente
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSubmit}
                disabled={isSubmitting}
                className="flex-1 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500
                  text-white transition-colors text-sm font-semibold
                  disabled:opacity-50 disabled:cursor-not-allowed"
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
