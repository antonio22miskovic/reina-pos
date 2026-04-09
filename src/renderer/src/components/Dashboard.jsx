import Layout from './Layout'
import { useAppStore } from '../store/appStore'

/**
 * Vista principal del dashboard — placeholder hasta las tareas de operaciones diarias.
 * Muestra un mensaje de bienvenida con el nombre del usuario autenticado.
 */
export default function Dashboard() {
  const currentUser = useAppStore((s) => s.currentUser)

  return (
    <Layout>
      <div className="flex flex-col items-center justify-center h-full min-h-[60vh] text-center">
        <h2 className="text-2xl font-bold text-white mb-2">Bienvenido, {currentUser?.username}</h2>
        <p className="text-slate-400 text-sm">Dashboard — Fase 2 (próximamente)</p>
      </div>
    </Layout>
  )
}
