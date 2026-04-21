import { useState, useEffect } from 'react'

// Clave de localStorage para recordar el puerto preferido de la balanza
const SCALE_PORT_KEY = 'nexa_scale_port'
const SCALE_BAUD_KEY = 'nexa_scale_baud'

// Opciones de baudRate más comunes en balanzas digitales
const BAUD_RATES = [1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200]

/**
 * Vista de configuración de hardware del sistema.
 * Permite conectar y configurar la balanza digital via puerto serie.
 */
export default function SettingsView() {
  const [ports, setPorts]           = useState([])
  const [isLoadingPorts, setIsLoadingPorts] = useState(false)
  const [selectedPort, setSelectedPort]     = useState(
    () => localStorage.getItem(SCALE_PORT_KEY) ?? ''
  )
  const [baudRate, setBaudRate]     = useState(
    () => parseInt(localStorage.getItem(SCALE_BAUD_KEY) ?? '9600', 10)
  )
  const [isConnected, setIsConnected]   = useState(false)
  const [connectedPath, setConnectedPath] = useState(null)
  const [isConnecting, setIsConnecting] = useState(false)
  const [connectError, setConnectError] = useState(null)
  const [lastWeight, setLastWeight]     = useState(null)
  const [isSimulating, setIsSimulating] = useState(false)

  // Carga el estado de la balanza al montar
  useEffect(() => {
    loadPorts()
    checkStatus()

    // Suscribe al evento de peso para mostrar el último valor recibido
    const unsub = window.api.onWeightUpdate((w) => {
      setLastWeight(w)
      setIsSimulating(false)
    })

    return () => unsub()
  }, [])

  async function loadPorts() {
    setIsLoadingPorts(true)
    const res = await window.api.getSerialPorts()
    setIsLoadingPorts(false)
    if (res.success) {
      setPorts(res.data)
      // Si el puerto guardado ya no existe, limpia la selección
      if (selectedPort && !res.data.find((p) => p.path === selectedPort)) {
        setSelectedPort('')
      }
    }
  }

  async function checkStatus() {
    const res = await window.api.getScaleStatus()
    if (res.success) {
      setIsConnected(res.data.connected)
      setConnectedPath(res.data.path)
    }
  }

  async function handleConnect() {
    if (!selectedPort) return
    setIsConnecting(true)
    setConnectError(null)

    const res = await window.api.connectScale({ path: selectedPort, baudRate })
    setIsConnecting(false)

    if (res.success) {
      setIsConnected(true)
      setConnectedPath(selectedPort)
      // Guarda el puerto preferido para auto-conectar en el próximo inicio
      localStorage.setItem(SCALE_PORT_KEY, selectedPort)
      localStorage.setItem(SCALE_BAUD_KEY, String(baudRate))
    } else {
      setConnectError(res.error)
    }
  }

  async function handleDisconnect() {
    await window.api.disconnectScale()
    setIsConnected(false)
    setConnectedPath(null)
    setLastWeight(null)
  }

  async function handleSimulate() {
    setIsSimulating(true)
    setLastWeight(null)
    await window.api.simulateWeight()
  }

  return (
    <div className="max-w-2xl mx-auto flex flex-col gap-6">
      <div>
        <h2 className="text-xl font-bold text-white">Configuración de Hardware</h2>
        <p className="text-slate-400 text-sm mt-1">
          Conecta y configura la balanza digital para productos pesables.
        </p>
      </div>

      {/* Tarjeta de estado de la balanza */}
      <div className={`border rounded-xl p-5 flex items-center justify-between
        ${isConnected
          ? 'bg-emerald-950/30 border-emerald-800/50'
          : 'bg-slate-800/50 border-slate-700'}`}
      >
        <div className="flex items-center gap-3">
          <span className="text-2xl">⚖️</span>
          <div>
            <p className="text-white font-semibold text-sm">Balanza Digital</p>
            <p className={`text-xs mt-0.5 ${isConnected ? 'text-emerald-400' : 'text-slate-500'}`}>
              {isConnected ? `Conectada en ${connectedPath}` : 'Sin conexión'}
            </p>
          </div>
        </div>
        {/* Indicador de estado */}
        <div className={`w-3 h-3 rounded-full ${isConnected ? 'bg-emerald-400' : 'bg-slate-600'}`} />
      </div>

      {/* Configuración de conexión */}
      <div className="bg-slate-800/50 border border-slate-700 rounded-xl p-5 flex flex-col gap-4">
        <h3 className="text-sm font-semibold text-slate-300 uppercase tracking-wider">
          Configuración del Puerto Serie
        </h3>

        <div className="grid grid-cols-2 gap-4">
          {/* Selector de puerto COM */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs text-slate-400 uppercase tracking-wider">Puerto COM</label>
            <div className="flex gap-2">
              <select
                value={selectedPort}
                onChange={(e) => setSelectedPort(e.target.value)}
                disabled={isConnected}
                className="flex-1 bg-slate-800 border border-slate-600 rounded-lg px-3 py-2
                  text-white text-sm focus:outline-none focus:ring-1 focus:ring-indigo-500
                  disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <option value="">Seleccionar puerto...</option>
                {ports.map((p) => (
                  <option key={p.path} value={p.path}>
                    {p.path}{p.manufacturer ? ` — ${p.manufacturer}` : ''}
                  </option>
                ))}
              </select>
              <button
                onClick={loadPorts}
                disabled={isLoadingPorts || isConnected}
                title="Actualizar lista de puertos"
                className="px-3 py-2 rounded-lg border border-slate-600 text-slate-400
                  hover:text-white hover:bg-slate-700 transition-colors text-sm
                  disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {isLoadingPorts ? (
                  <span className="w-4 h-4 border-2 border-slate-400 border-t-transparent rounded-full animate-spin block" />
                ) : '↻'}
              </button>
            </div>
            {ports.length === 0 && !isLoadingPorts && (
              <p className="text-slate-600 text-xs">No se detectaron puertos COM.</p>
            )}
          </div>

          {/* Selector de baudRate */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs text-slate-400 uppercase tracking-wider">Velocidad (Baud)</label>
            <select
              value={baudRate}
              onChange={(e) => setBaudRate(Number(e.target.value))}
              disabled={isConnected}
              className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2
                text-white text-sm focus:outline-none focus:ring-1 focus:ring-indigo-500
                disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {BAUD_RATES.map((b) => (
                <option key={b} value={b}>{b} baud{b === 9600 ? ' (común)' : ''}</option>
              ))}
            </select>
          </div>
        </div>

        {connectError && (
          <p className="text-red-400 text-xs bg-red-950/40 border border-red-800/40 rounded-lg px-3 py-2">
            {connectError}
          </p>
        )}

        {/* Botones de conexión */}
        <div className="flex gap-3">
          {!isConnected ? (
            <button
              onClick={handleConnect}
              disabled={!selectedPort || isConnecting}
              className="flex-1 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white
                font-semibold text-sm transition-colors disabled:opacity-40 disabled:cursor-not-allowed
                flex items-center justify-center gap-2"
            >
              {isConnecting ? (
                <><span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /><span>Conectando...</span></>
              ) : '🔌 Conectar Balanza'}
            </button>
          ) : (
            <button
              onClick={handleDisconnect}
              className="flex-1 py-2.5 rounded-lg bg-red-700 hover:bg-red-600 text-white
                font-semibold text-sm transition-colors"
            >
              ⏏ Desconectar
            </button>
          )}
        </div>
      </div>

      {/* Panel de prueba */}
      <div className="bg-slate-800/50 border border-slate-700 rounded-xl p-5 flex flex-col gap-4">
        <h3 className="text-sm font-semibold text-slate-300 uppercase tracking-wider">
          Prueba de Lectura
        </h3>

        {/* Display del último peso recibido */}
        <div className={`rounded-xl p-4 text-center border
          ${lastWeight !== null
            ? 'bg-emerald-950/40 border-emerald-800/50'
            : 'bg-slate-800/60 border-slate-700'}`}
        >
          {lastWeight !== null ? (
            <>
              <p className="text-emerald-400 text-xs mb-1 uppercase tracking-wider">Último peso recibido</p>
              <p className="text-white font-mono font-bold text-3xl">
                {lastWeight.toFixed(3)} <span className="text-slate-400 text-lg">kg</span>
              </p>
            </>
          ) : (
            <p className="text-slate-500 text-sm">
              {isSimulating ? 'Simulando...' : 'Sin lecturas aún'}
            </p>
          )}
        </div>

        {/* Botón de simulación para desarrollo */}
        <button
          onClick={handleSimulate}
          disabled={isSimulating}
          className="w-full py-2.5 rounded-lg border border-amber-700/50 bg-amber-950/30
            text-amber-400 hover:bg-amber-950/50 transition-colors text-sm font-medium
            disabled:opacity-40 flex items-center justify-center gap-2"
        >
          <span>🎲</span>
          <span>{isSimulating ? 'Simulando peso...' : 'Simular Peso (Desarrollo)'}</span>
        </button>
        <p className="text-slate-600 text-xs text-center">
          La simulación emite un peso aleatorio en ~1 segundo sin necesitar balanza física.
        </p>
      </div>
    </div>
  )
}
