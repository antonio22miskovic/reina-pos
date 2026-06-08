import { useState, useEffect } from 'react'
import { useAppStore } from '../../store/appStore'

// Badges de rol y estado
const ROLE_CONFIG = {
  admin:   { label: 'Admin',   classes: 'bg-indigo-900/50 text-indigo-300 border-indigo-700/50' },
  cashier: { label: 'Cajero',  classes: 'bg-slate-700/50 text-slate-300 border-slate-600/50' }
}
const STATUS_CONFIG = {
  active:   { label: 'Activo',    classes: 'bg-emerald-900/50 text-emerald-400 border-emerald-700/50' },
  inactive: { label: 'Inactivo',  classes: 'bg-red-900/50 text-red-400 border-red-700/50' }
}

/**
 * Panel de gestión de usuarios con CRUD completo.
 * Solo accesible para administradores.
 */
export default function UserManagement() {
  const currentUser = useAppStore((s) => s.currentUser)

  const [users, setUsers]       = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [actionError, setActionError] = useState(null)

  // Modal de creación
  const [showCreate, setShowCreate] = useState(false)
  const [form, setForm]             = useState({ username: '', password: '', role: 'cashier' })
  const [isCreating, setIsCreating] = useState(false)
  const [createError, setCreateError] = useState(null)

  // Modal de cambio de contraseña
  const [changePwdUser, setChangePwdUser] = useState(null)
  const [newPassword, setNewPassword]     = useState('')
  const [isChangingPwd, setIsChangingPwd] = useState(false)
  const [changePwdError, setChangePwdError] = useState(null)

  async function loadUsers() {
    setIsLoading(true); setLoadError(null)
    const res = await window.api.listUsers()
    setIsLoading(false)
    if (res.success) setUsers(res.data)
    else setLoadError(res.error || 'Error al cargar usuarios.')
  }

  useEffect(() => { loadUsers() }, [])

  // Crea un nuevo usuario
  async function handleCreate(e) {
    e.preventDefault()
    setIsCreating(true); setCreateError(null)
    const res = await window.api.createUser(form)
    setIsCreating(false)
    if (res.success) {
      setShowCreate(false)
      setForm({ username: '', password: '', role: 'cashier' })
      loadUsers()
    } else {
      setCreateError(res.error)
    }
  }

  // Activa o desactiva un usuario
  async function handleToggleStatus(user) {
    setActionError(null)
    const newStatus = user.status === 'active' ? 'inactive' : 'active'
    const res = await window.api.updateUserStatus({ userId: user.id, status: newStatus })
    if (res.success) loadUsers()
    else setActionError(res.error)
  }

  // Cambia la contraseña de un usuario
  async function handleChangePwd(e) {
    e.preventDefault()
    setIsChangingPwd(true); setChangePwdError(null)
    const res = await window.api.changeUserPassword({ userId: changePwdUser.id, newPassword })
    setIsChangingPwd(false)
    if (res.success) {
      setChangePwdUser(null); setNewPassword('')
    } else {
      setChangePwdError(res.error)
    }
  }

  return (
    <div className="flex flex-col gap-4">

      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-xl font-bold text-white">Gestión de Usuarios</h2>
          <p className="text-slate-400 text-sm mt-0.5">{users.length} usuarios registrados</p>
        </div>
        <div className="flex gap-2">
          <button onClick={loadUsers}
            className="px-3 py-1.5 rounded-lg border border-slate-600 text-slate-400 hover:text-white hover:bg-slate-700 transition-colors text-xs">
            ↻ Actualizar
          </button>
          <button onClick={() => { setShowCreate(true); setCreateError(null) }}
            className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold transition-colors flex items-center gap-2">
            <span>+</span> Nuevo Usuario
          </button>
        </div>
      </div>

      {actionError && (
        <p className="text-red-400 text-sm bg-red-950/40 border border-red-800/40 rounded-lg px-4 py-3">{actionError}</p>
      )}

      {/* Tabla */}
      <div className="bg-slate-800/50 border border-slate-700 rounded-xl overflow-hidden">
        {isLoading ? (
          <div className="flex items-center justify-center py-16">
            <span className="w-7 h-7 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : loadError ? (
          <p className="text-red-400 text-sm p-6">{loadError}</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-700 text-slate-400 text-xs uppercase tracking-wider bg-slate-800/40">
                <th className="text-left px-4 py-3">Usuario</th>
                <th className="text-center px-4 py-3">Rol</th>
                <th className="text-center px-4 py-3">Código</th>
                <th className="text-center px-4 py-3">Estado</th>
                <th className="text-center px-4 py-3">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => {
                const roleCfg   = ROLE_CONFIG[u.role]   ?? ROLE_CONFIG.cashier
                const statusCfg = STATUS_CONFIG[u.status] ?? STATUS_CONFIG.active
                const isSelf    = u.id === currentUser?.id

                return (
                  <tr key={u.id} className={`border-b border-slate-700/50 transition-colors
                    ${u.status === 'inactive' ? 'opacity-50' : 'hover:bg-slate-700/30'}`}>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-full bg-indigo-600/50 flex items-center justify-center flex-shrink-0">
                          <span className="text-white text-sm font-semibold uppercase">{u.username[0]}</span>
                        </div>
                        <div>
                          <p className="text-white text-sm font-medium">{u.username}</p>
                          {isSelf && <p className="text-indigo-400 text-xs">(tú)</p>}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className={`inline-block px-2 py-0.5 rounded-full text-xs border ${roleCfg.classes}`}>
                        {roleCfg.label}
                      </span>
                    </td>
                      <td className="px-4 py-3 text-center">
                        {u.void_code ? (
                          <span className="text-slate-400 text-xs font-mono">{u.void_code}</span>
                        ) : (
                          <span className="text-slate-600 text-xs">—</span>
                        )}
                        {u.role === 'admin' && (
                          <>
                            <button
                              onClick={async () => {
                                setActionError(null)
                                const res = await window.api.updateUser({ userId: u.id, regenerateVoidCode: true })
                                if (res.success) loadUsers()
                                else setActionError(res.error)
                              }}
                              className="ml-2 px-1.5 py-0.5 rounded bg-slate-700 hover:bg-amber-700 text-slate-400 hover:text-white text-[10px] transition-colors"
                              title="Regenerar código de autorización"
                            >↻</button>
                            <button
                              onClick={async () => {
                                setActionError(null)
                                const res = await window.api.printVoidBarcode({ voidCode: u.void_code })
                                if (!res.success) setActionError(res.error)
                              }}
                              className="ml-1 px-1.5 py-0.5 rounded bg-slate-700 hover:bg-indigo-700 text-slate-400 hover:text-white text-[10px] transition-colors"
                              title="Imprimir código de barras"
                            >🖨️</button>
                          </>
                        )}
                      </td>
                    <td className="px-4 py-3 text-center">
                      <span className={`inline-block px-2 py-0.5 rounded-full text-xs border ${statusCfg.classes}`}>
                        {statusCfg.label}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-center gap-2">
                        {/* Cambiar contraseña */}
                        <button
                          onClick={() => { setChangePwdUser(u); setNewPassword(''); setChangePwdError(null) }}
                          className="px-2.5 py-1 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-300 text-xs transition-colors"
                        >
                          🔑 Clave
                        </button>
                        {/* Activar / Desactivar — no se puede hacer sobre uno mismo */}
                        {!isSelf && (
                          <button
                            onClick={() => handleToggleStatus(u)}
                            className={`px-2.5 py-1 rounded-lg text-xs transition-colors border
                              ${u.status === 'active'
                                ? 'bg-red-900/50 hover:bg-red-800/60 text-red-400 border-red-800/40'
                                : 'bg-emerald-900/50 hover:bg-emerald-800/60 text-emerald-400 border-emerald-800/40'}`}
                          >
                            {u.status === 'active' ? 'Desactivar' : 'Activar'}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Modal: Crear usuario */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-sm shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-700 flex items-center justify-between">
              <p className="text-white font-semibold text-sm">Nuevo Usuario</p>
              <button onClick={() => setShowCreate(false)} className="text-slate-500 hover:text-white text-lg">✕</button>
            </div>
            <form onSubmit={handleCreate} className="p-5 flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <label className="text-xs text-slate-400 uppercase tracking-wider">Nombre de Usuario *</label>
                <input type="text" value={form.username} onChange={(e) => setForm((p) => ({ ...p, username: e.target.value }))}
                  placeholder="cajero01" required autoFocus
                  className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:ring-1 focus:ring-indigo-500" />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-xs text-slate-400 uppercase tracking-wider">Contraseña * (mín. 8 chars)</label>
                <input type="password" value={form.password} onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
                  placeholder="••••••••" required minLength={8}
                  className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:ring-1 focus:ring-indigo-500" />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-xs text-slate-400 uppercase tracking-wider">Rol *</label>
                <select value={form.role} onChange={(e) => setForm((p) => ({ ...p, role: e.target.value }))}
                  className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:ring-1 focus:ring-indigo-500">
                  <option value="cashier">Cajero</option>
                  <option value="admin">Administrador</option>
                </select>
              </div>
              {form.role === 'admin' && (
                <div className="flex flex-col gap-1">
                  <label className="text-xs text-slate-400 uppercase tracking-wider">
                    🔐 Código de Autorización (barcode)
                  </label>
                  <p className="text-slate-400 text-sm">Se generará automáticamente al crear el usuario.</p>
                  <p className="text-slate-500 text-xs">El supervisor pasa este código por el escáner para autorizar voids</p>
                </div>
              )}
              {createError && <p className="text-red-400 text-xs bg-red-950/40 border border-red-800/40 rounded-lg px-3 py-2">{createError}</p>}
              <div className="flex gap-2 pt-1">
                <button type="button" onClick={() => setShowCreate(false)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-600 text-slate-300 hover:bg-slate-700 transition-colors text-sm">
                  Cancelar
                </button>
                <button type="submit" disabled={isCreating}
                  className="flex-1 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-sm transition-colors disabled:opacity-40">
                  {isCreating ? 'Creando...' : 'Crear Usuario'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Cambiar contraseña */}
      {changePwdUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-sm shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-700 flex items-center justify-between">
              <div>
                <p className="text-white font-semibold text-sm">Cambiar Contraseña</p>
                <p className="text-slate-400 text-xs mt-0.5">{changePwdUser.username}</p>
              </div>
              <button onClick={() => setChangePwdUser(null)} className="text-slate-500 hover:text-white text-lg">✕</button>
            </div>
            <form onSubmit={handleChangePwd} className="p-5 flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <label className="text-xs text-slate-400 uppercase tracking-wider">Nueva Contraseña (mín. 8 chars)</label>
                <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="••••••••" required minLength={8} autoFocus
                  className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:ring-1 focus:ring-indigo-500" />
              </div>
              {changePwdError && <p className="text-red-400 text-xs bg-red-950/40 border border-red-800/40 rounded-lg px-3 py-2">{changePwdError}</p>}
              <div className="flex gap-2 pt-1">
                <button type="button" onClick={() => setChangePwdUser(null)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-600 text-slate-300 hover:bg-slate-700 transition-colors text-sm">
                  Cancelar
                </button>
                <button type="submit" disabled={isChangingPwd}
                  className="flex-1 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-semibold text-sm transition-colors disabled:opacity-40">
                  {isChangingPwd ? 'Guardando...' : 'Cambiar Clave'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}