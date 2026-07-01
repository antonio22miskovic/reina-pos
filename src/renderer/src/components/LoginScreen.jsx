import { useState } from 'react'
import { useAppStore } from '../store/appStore'
import LogoHorizontal from './LogoHorizontal'

export default function LoginScreen() {
  const login = useAppStore((s) => s.login)

  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState(null)
  const [isLoading, setIsLoading] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    setError(null)

    // Validación mínima en el frontend antes de invocar el IPC
    if (!username.trim() || !password) {
      setError('Por favor completa todos los campos.')
      return
    }

    setIsLoading(true)

    const response = await window.api.login({ username, password })

    setIsLoading(false)

    if (response.success) {
      // Guarda el usuario en el store y redirige al dashboard
      login(response.data)
    } else {
      // Muestra el mensaje genérico que viene del proceso principal
      setError(response.error ?? 'Error al iniciar sesión.')
    }
  }

  return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        {/* Cabecera */}
        <div className="flex flex-col items-center mb-10">
          <div className="w-96 max-w-full">
            <LogoHorizontal className="w-full" />
          </div>
          <p className="text-slate-400 mt-4 text-sm">Inicia sesión para continuar</p>
        </div>

        {/* Tarjeta del formulario */}
        <form
          onSubmit={handleSubmit}
          className="bg-slate-800/50 border border-slate-700 rounded-2xl p-8 shadow-2xl backdrop-blur-sm"
        >
          <div className="flex flex-col gap-5">
            {/* Campo username */}
            <div className="flex flex-col gap-1">
              <label className="text-sm font-medium text-slate-300">Usuario</label>
              <input
                type="text"
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value)
                  setError(null)
                }}
                placeholder="admin"
                autoComplete="username"
                autoFocus
                className="bg-slate-800 border border-slate-600 rounded-lg px-4 py-2.5 text-white
                  placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500
                  transition-colors"
              />
            </div>

            {/* Campo password con toggle de visibilidad */}
            <div className="flex flex-col gap-1">
              <label className="text-sm font-medium text-slate-300">Contraseña</label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value)
                    setError(null)
                  }}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  className="w-full bg-slate-800 border border-slate-600 rounded-lg px-4 py-2.5
                    text-white placeholder-slate-500 focus:outline-none focus:ring-2
                    focus:ring-indigo-500 transition-colors pr-11"
                />
                {/* Botón para mostrar u ocultar la contraseña */}
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400
                    hover:text-slate-200 transition-colors"
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                >
                  {showPassword ? (
                    // Ícono ojo tachado (ocultar)
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      className="w-5 h-5"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21"
                      />
                    </svg>
                  ) : (
                    // Ícono ojo (mostrar)
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      className="w-5 h-5"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                      />
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
                      />
                    </svg>
                  )}
                </button>
              </div>
            </div>

            {/* Banner de error */}
            {error && (
              <div className="p-3 bg-red-900/40 border border-red-700 rounded-lg">
                <p className="text-sm text-red-300 text-center">{error}</p>
              </div>
            )}

            {/* Botón de submit */}
            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white
                font-semibold text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed
                flex items-center justify-center gap-2"
            >
              {isLoading && (
                <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              )}
              {isLoading ? 'Verificando...' : 'Iniciar Sesión'}
            </button>
          </div>
        </form>

        <p className="text-center text-xs text-slate-600 mt-4">Reina POS v1.0.0</p>
      </div>
    </div>
  )
}
