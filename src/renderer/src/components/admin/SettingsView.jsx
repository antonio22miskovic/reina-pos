import { useState, useEffect } from 'react'

// Clave de localStorage para recordar el puerto preferido de la balanza
const SCALE_PORT_KEY = 'reina_scale_port'
const SCALE_BAUD_KEY = 'reina_scale_baud'

// Opciones de baudRate más comunes en balanzas digitales
const BAUD_RATES = [1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200]

/**
 * Vista de configuración del sistema.
 * Pestañas: Hardware (balanza) | Nube / SaaS (cloud sync)
 */
export default function SettingsView() {
  const [activeTab, setActiveTab] = useState('business')

  return (
    <div className="max-w-4xl mx-auto flex flex-col gap-6">
      <div>
        <h2 className="text-xl font-bold text-white">Configuración del Sistema</h2>
        <p className="text-slate-400 text-sm mt-1">Hardware y sincronización en la nube.</p>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 bg-slate-800/60 border border-slate-700 rounded-xl p-1">
        {[
          { id: 'hardware', label: '⚖️ Hardware' },
          { id: 'business', label: '🏢 Negocio' },
          { id: 'cloud',    label: '☁️ Nube / SaaS' }
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex-1 py-2 rounded-lg text-sm font-medium transition-colors
              ${activeTab === tab.id
                ? 'bg-indigo-600 text-white'
                : 'text-slate-400 hover:text-white hover:bg-slate-700'}`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'hardware' && <HardwareTab />}
      {activeTab === 'business' && <BusinessTab />}
      {activeTab === 'cloud'    && <CloudTab />}
    </div>
  )
}

// ─── Pestaña Hardware ─────────────────────────────────────────────────────────

function HardwareTab() {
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

  useEffect(() => {
    loadPorts()
    checkStatus()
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
      if (selectedPort && !res.data.find((p) => p.path === selectedPort)) setSelectedPort('')
    }
  }

  async function checkStatus() {
    const res = await window.api.getScaleStatus()
    if (res.success) { setIsConnected(res.data.connected); setConnectedPath(res.data.path) }
  }

  async function handleConnect() {
    if (!selectedPort) return
    setIsConnecting(true); setConnectError(null)
    const res = await window.api.connectScale({ path: selectedPort, baudRate })
    setIsConnecting(false)
    if (res.success) {
      setIsConnected(true); setConnectedPath(selectedPort)
      localStorage.setItem(SCALE_PORT_KEY, selectedPort)
      localStorage.setItem(SCALE_BAUD_KEY, String(baudRate))
    } else { setConnectError(res.error) }
  }

  async function handleDisconnect() {
    await window.api.disconnectScale()
    setIsConnected(false); setConnectedPath(null); setLastWeight(null)
  }

  async function handleSimulate() {
    setIsSimulating(true); setLastWeight(null)
    await window.api.simulateWeight()
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Estado de la balanza */}
      <div className={`border rounded-xl p-5 flex items-center justify-between
        ${isConnected ? 'bg-emerald-950/30 border-emerald-800/50' : 'bg-slate-800/50 border-slate-700'}`}>
        <div className="flex items-center gap-3">
          <span className="text-2xl">⚖️</span>
          <div>
            <p className="text-white font-semibold text-sm">Balanza Digital</p>
            <p className={`text-xs mt-0.5 ${isConnected ? 'text-emerald-400' : 'text-slate-500'}`}>
              {isConnected ? `Conectada en ${connectedPath}` : 'Sin conexión'}
            </p>
          </div>
        </div>
        <div className={`w-3 h-3 rounded-full ${isConnected ? 'bg-emerald-400' : 'bg-slate-600'}`} />
      </div>

      {/* Configuración del puerto */}
      <div className="bg-slate-800/50 border border-slate-700 rounded-xl p-5 flex flex-col gap-4">
        <h3 className="text-sm font-semibold text-slate-300 uppercase tracking-wider">Puerto Serie</h3>
        <div className="grid grid-cols-2 gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-xs text-slate-400 uppercase tracking-wider">Puerto COM</label>
            <div className="flex gap-2">
              <select value={selectedPort} onChange={(e) => setSelectedPort(e.target.value)} disabled={isConnected}
                className="flex-1 bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-50">
                <option value="">Seleccionar puerto...</option>
                {ports.map((p) => (
                  <option key={p.path} value={p.path}>{p.path}{p.manufacturer ? ` — ${p.manufacturer}` : ''}</option>
                ))}
              </select>
              <button onClick={loadPorts} disabled={isLoadingPorts || isConnected}
                className="px-3 py-2 rounded-lg border border-slate-600 text-slate-400 hover:text-white hover:bg-slate-700 transition-colors text-sm disabled:opacity-40">
                {isLoadingPorts ? <span className="w-4 h-4 border-2 border-slate-400 border-t-transparent rounded-full animate-spin block" /> : '↻'}
              </button>
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-xs text-slate-400 uppercase tracking-wider">Velocidad (Baud)</label>
            <select value={baudRate} onChange={(e) => setBaudRate(Number(e.target.value))} disabled={isConnected}
              className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-50">
              {BAUD_RATES.map((b) => <option key={b} value={b}>{b} baud{b === 9600 ? ' (común)' : ''}</option>)}
            </select>
          </div>
        </div>
        {connectError && <p className="text-red-400 text-xs bg-red-950/40 border border-red-800/40 rounded-lg px-3 py-2">{connectError}</p>}
        <div className="flex gap-3">
          {!isConnected ? (
            <button onClick={handleConnect} disabled={!selectedPort || isConnecting}
              className="flex-1 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-sm transition-colors disabled:opacity-40 flex items-center justify-center gap-2">
              {isConnecting ? <><span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /><span>Conectando...</span></> : '🔌 Conectar Balanza'}
            </button>
          ) : (
            <button onClick={handleDisconnect} className="flex-1 py-2.5 rounded-lg bg-red-700 hover:bg-red-600 text-white font-semibold text-sm transition-colors">⏏ Desconectar</button>
          )}
        </div>
      </div>

      {/* Prueba de lectura */}
      <div className="bg-slate-800/50 border border-slate-700 rounded-xl p-5 flex flex-col gap-4">
        <h3 className="text-sm font-semibold text-slate-300 uppercase tracking-wider">Prueba de Lectura</h3>
        <div className={`rounded-xl p-4 text-center border ${lastWeight !== null ? 'bg-emerald-950/40 border-emerald-800/50' : 'bg-slate-800/60 border-slate-700'}`}>
          {lastWeight !== null ? (
            <><p className="text-emerald-400 text-xs mb-1 uppercase tracking-wider">Último peso recibido</p>
            <p className="text-white font-mono font-bold text-3xl">{lastWeight.toFixed(3)} <span className="text-slate-400 text-lg">kg</span></p></>
          ) : <p className="text-slate-500 text-sm">{isSimulating ? 'Simulando...' : 'Sin lecturas aún'}</p>}
        </div>
        <button onClick={handleSimulate} disabled={isSimulating}
          className="w-full py-2.5 rounded-lg border border-amber-700/50 bg-amber-950/30 text-amber-400 hover:bg-amber-950/50 transition-colors text-sm font-medium disabled:opacity-40 flex items-center justify-center gap-2">
          <span>🎲</span><span>{isSimulating ? 'Simulando peso...' : 'Simular Peso (Desarrollo)'}</span>
        </button>
      </div>

      {/* ─── Impresora Térmica ESC/POS ─────────────────────────────────── */}
      <PrinterConfig />
    </div>
  )
}

// ─── Badge de conectividad ─────────────────────────────────────────────────────

const STATUS_PROPS = {
  unknown:   { dot: 'bg-slate-500', text: 'Desconocido' },
  checking:  { dot: 'bg-yellow-400 animate-pulse', text: 'Verificando...' },
  connected: { dot: 'bg-emerald-400', text: 'Conectada' },
  disconnected: { dot: 'bg-red-400', text: 'Sin conexión' }
}

function PrinterStatusBadge({ status }) {
  const s = STATUS_PROPS[status] || STATUS_PROPS.unknown
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
      <span className={`inline-block w-2 h-2 rounded-full ${s.dot}`} />
      {s.text}
    </span>
  )
}

// ─── Impresora Térmica ESC/POS ────────────────────────────────────────────────

function PrinterConfig() {
  const [config, setConfig]         = useState({ enabled: false, ip: '', port: 9100, paperWidth: 42, encoding: 'CP850', cutType: 'standard' })
  const [isLoading, setIsLoading]   = useState(true)
  const [isSaving, setIsSaving]     = useState(false)
  const [testMsg, setTestMsg]       = useState(null)
  const [saveMsg, setSaveMsg]       = useState(null)
  const [connectionStatus, setConnectionStatus] = useState('unknown')

  useEffect(() => { loadConfig() }, [])

  async function loadConfig() {
    setIsLoading(true)
    const res = await window.api.getPrinterConfig()
    setIsLoading(false)
    if (res.success) setConfig(res.data)
  }

  useEffect(() => {
    if (config.enabled && config.ip.trim()) {
      checkConnection()
    } else {
      setConnectionStatus('unknown')
    }
  }, [config.enabled, config.ip, config.port])

  async function checkConnection() {
    if (!config.ip.trim()) { setConnectionStatus('unknown'); return }
    setConnectionStatus('checking')
    const res = await window.api.checkPrinterConnection({ ip: config.ip.trim(), port: config.port })
    setConnectionStatus(res.success ? 'connected' : 'disconnected')
  }

  async function handleSave() {
    setIsSaving(true)
    setSaveMsg(null)
    const res = await window.api.setPrinterConfig({
      enabled: config.enabled,
      ip: config.ip,
      port: config.port,
      paperWidth: config.paperWidth,
      encoding: config.encoding,
      cutType: config.cutType
    })
    setIsSaving(false)
    if (res.success) {
      setSaveMsg({ type: 'ok', text: 'Configuración guardada.' })
      checkConnection()
    } else {
      setSaveMsg({ type: 'err', text: res.error || 'Error al guardar.' })
    }
  }

  async function handleTest() {
    setTestMsg(null)
    if (!config.ip.trim()) {
      setTestMsg({ type: 'err', text: 'Ingresa la IP de la impresora.' })
      return
    }
    setTestMsg({ type: 'info', text: 'Enviando ticket de prueba...' })
    const res = await window.api.testPrinter({
      ip: config.ip.trim(),
      port: config.port,
      paperWidth: config.paperWidth,
      encoding: config.encoding,
      cutType: config.cutType
    })
    if (res.success) {
      setTestMsg({ type: 'ok', text: '✅ Ticket de prueba impreso correctamente.' })
      setConnectionStatus('connected')
    } else {
      setTestMsg({ type: 'err', text: res.error || 'Error de conexión.' })
      checkConnection()
    }
  }

  if (isLoading) {
    return <div className="flex items-center justify-center py-8">
      <span className="w-5 h-5 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
    </div>
  }

  return (
    <div className="bg-slate-800/50 border border-slate-700 rounded-xl p-5 flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-300 uppercase tracking-wider">
          🖨️ Impresora Térmica
        </h3>
        <PrinterStatusBadge status={connectionStatus} />
      </div>

      <div className="flex items-center gap-3">
        <label className="relative inline-flex items-center cursor-pointer">
          <input
            type="checkbox"
            checked={config.enabled}
            onChange={(e) => setConfig((p) => ({ ...p, enabled: e.target.checked }))}
            className="sr-only peer"
          />
          <div className="w-9 h-5 bg-slate-700 peer-focus:outline-none peer-focus:ring-1 peer-focus:ring-indigo-500 rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-indigo-600" />
        </label>
        <span className="text-sm text-slate-300">{config.enabled ? 'Impresora activa' : 'Impresora desactivada'}</span>
      </div>

      <div className="grid grid-cols-5 gap-3">
        <div className="col-span-3 flex flex-col gap-1.5">
          <label className="text-xs text-slate-400 uppercase tracking-wider">Dirección IP</label>
          <input
            type="text"
            value={config.ip}
            onChange={(e) => setConfig((p) => ({ ...p, ip: e.target.value }))}
            placeholder="192.168.1.100"
            className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2.5 text-white text-sm
              placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 font-mono"
          />
        </div>
        <div className="col-span-2 flex flex-col gap-1.5">
          <label className="text-xs text-slate-400 uppercase tracking-wider">Puerto</label>
          <input
            type="number"
            value={config.port}
            onChange={(e) => setConfig((p) => ({ ...p, port: parseInt(e.target.value, 10) || 9100 }))}
            placeholder="9100"
            className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2.5 text-white text-sm
              placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 font-mono"
          />
        </div>
      </div>

      <p className="text-xs text-slate-500">
        Puerto estándar ESC/POS: <strong className="text-slate-400">9100</strong>.
        La impresora debe estar en la misma red y tener una IP fija.
      </p>

      <div className="grid grid-cols-3 gap-3">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="printer-paper-width" className="text-xs text-slate-400 uppercase tracking-wider">Ancho de papel</label>
          <select
            id="printer-paper-width"
            value={config.paperWidth}
            onChange={(e) => setConfig((p) => ({ ...p, paperWidth: parseInt(e.target.value, 10) || 42 }))}
            className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2.5 text-white text-sm focus:outline-none focus:ring-1 focus:ring-indigo-500"
          >
            <option value={42}>80 mm (42 cols)</option>
            <option value={32}>58 mm (32 cols)</option>
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="printer-encoding" className="text-xs text-slate-400 uppercase tracking-wider">Encoding</label>
          <select
            id="printer-encoding"
            value={config.encoding}
            onChange={(e) => setConfig((p) => ({ ...p, encoding: e.target.value }))}
            className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2.5 text-white text-sm focus:outline-none focus:ring-1 focus:ring-indigo-500"
          >
            <option value="CP850">CP850 (Español)</option>
            <option value="CP437">CP437 (Europa)</option>
            <option value="latin1">ISO-8859-1 (Latin-1)</option>
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="printer-cut-type" className="text-xs text-slate-400 uppercase tracking-wider">Tipo de corte</label>
          <select
            id="printer-cut-type"
            value={config.cutType}
            onChange={(e) => setConfig((p) => ({ ...p, cutType: e.target.value }))}
            className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2.5 text-white text-sm focus:outline-none focus:ring-1 focus:ring-indigo-500"
          >
            <option value="standard">Estándar</option>
            <option value="partial">Corte parcial</option>
            <option value="none">Sin corte</option>
          </select>
        </div>
      </div>

      <div className="flex gap-3">
        <button onClick={handleSave} disabled={isSaving}
          className="flex-1 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-sm transition-colors disabled:opacity-40">
          {isSaving ? 'Guardando...' : '💾 Guardar'}
        </button>
        <button onClick={handleTest} disabled={!config.ip.trim()}
          className="flex-1 py-2.5 rounded-lg border border-emerald-700/50 bg-emerald-950/30 text-emerald-400 hover:bg-emerald-950/50 transition-colors text-sm font-medium disabled:opacity-40">
          🖨️ Probar impresión
        </button>
      </div>

      {saveMsg && (
        <p className={`text-xs rounded-lg px-3 py-2 ${
          saveMsg.type === 'ok'
            ? 'bg-emerald-950/40 text-emerald-400 border border-emerald-800/40'
            : 'bg-red-950/40 text-red-400 border border-red-800/40'
        }`}>
          {saveMsg.text}
        </p>
      )}
      {testMsg && (
        <p className={`text-xs rounded-lg px-3 py-2 ${
          testMsg.type === 'ok'
            ? 'bg-emerald-950/40 text-emerald-400 border border-emerald-800/40'
            : testMsg.type === 'info'
            ? 'bg-blue-950/40 text-blue-400 border border-blue-800/40'
            : 'bg-red-950/40 text-red-400 border border-red-800/40'
        }`}>
          {testMsg.text}
        </p>
      )}
    </div>
  )
}

// ─── Pestaña Negocio ──────────────────────────────────────────────────────────

function BusinessTab() {
  const [info, setInfo]           = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving]   = useState(false)
  const [saveMsg, setSaveMsg]     = useState(null)

  useEffect(() => { loadInfo() }, [])

  async function loadInfo() {
    setIsLoading(true)
    const res = await window.api.getBusinessInfo()
    setIsLoading(false)
    if (res.success) setInfo(res.data)
  }

  function handleChange(field, value) {
    setInfo((p) => ({ ...p, [field]: value }))
    setSaveMsg(null)
  }

  async function handleSave(e) {
    e.preventDefault()
    if (!info?.business_name?.trim() || !info?.rif?.trim()) {
      setSaveMsg({ type: 'err', text: 'Razón Social y RIF son obligatorios.' })
      return
    }
    setIsSaving(true)
    setSaveMsg(null)
    const res = await window.api.updateBusinessInfo({
      business_name: info.business_name,
      rif: info.rif,
      business_address: info.business_address,
      business_phone: info.business_phone
    })
    setIsSaving(false)
    if (res.success) {
      setSaveMsg({ type: 'ok', text: 'Datos del negocio guardados.' })
    } else {
      setSaveMsg({ type: 'err', text: res.error || 'Error al guardar.' })
    }
  }

  if (isLoading) {
    return <div className="flex items-center justify-center py-16">
      <span className="w-7 h-7 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
    </div>
  }

  if (!info) {
    return <div className="text-center py-16 text-slate-500 text-sm">No se pudo cargar la configuración del negocio.</div>
  }

  const rifFormatted = info.rif
    ? `${info.rif.slice(0, 1)}-${info.rif.slice(1, 9)}-${info.rif.slice(9)}`
    : ''

  return (
    <form onSubmit={handleSave} className="flex flex-col gap-5">

      {/* Datos del Negocio */}
      <div className="bg-slate-800/50 border border-slate-700 rounded-xl p-5 flex flex-col gap-4">
        <h3 className="text-sm font-semibold text-slate-300 uppercase tracking-wider">Datos del Negocio</h3>

        <div className="flex flex-col gap-1.5">
          <label className="text-xs text-slate-400 uppercase tracking-wider">Razón Social *</label>
          <input
            type="text"
            value={info.business_name || ''}
            onChange={(e) => handleChange('business_name', e.target.value)}
            placeholder="Mi Negocio C.A."
            className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2.5 text-white text-sm
              placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-xs text-slate-400 uppercase tracking-wider">RIF *</label>
            <div className="relative">
              <input
                type="text"
                value={info.rif || ''}
                readOnly
                tabIndex={-1}
                className="w-full bg-slate-700/50 border border-slate-600 rounded-lg px-3 py-2.5
                  text-slate-400 text-sm font-mono cursor-not-allowed pr-10 select-all"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 text-sm">🔒</span>
            </div>
            <p className="text-amber-400/70 text-xs flex items-center gap-1">
              <span>⚠</span>
              <span>El RIF está vinculado a la licencia del sistema. No se puede modificar.</span>
            </p>
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-xs text-slate-400 uppercase tracking-wider">Teléfono</label>
            <input
              type="text"
              value={info.business_phone || ''}
              onChange={(e) => handleChange('business_phone', e.target.value)}
              placeholder="0212-5555555"
              className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2.5 text-white text-sm
                placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-xs text-slate-400 uppercase tracking-wider">Dirección</label>
          <textarea
            value={info.business_address || ''}
            onChange={(e) => handleChange('business_address', e.target.value)}
            placeholder="Av. Principal, Local 1, Ciudad"
            rows={2}
            className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2.5 text-white text-sm
              placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 resize-none"
          />
        </div>
      </div>

      {/* Tipo de Factura */}
      <div className="bg-slate-800/50 border border-slate-700 rounded-xl p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-300 uppercase tracking-wider">Tipo de Factura</h3>
            <p className="text-slate-500 text-xs mt-1">
              Actualmente solo está disponible el formato Simplificada (Consumidor Final).
              El formato Fiscal (SENIAT) estará disponible en una futura actualización.
            </p>
          </div>
          <span className="px-3 py-1 rounded-full bg-indigo-900/50 text-indigo-300 text-xs font-medium border border-indigo-800/40">
            Simplificada
          </span>
        </div>
      </div>

      {/* Numeración de Facturas */}
      <div className="bg-slate-800/50 border border-slate-700 rounded-xl p-5 flex flex-col gap-4">
        <h3 className="text-sm font-semibold text-slate-300 uppercase tracking-wider">Numeración de Facturas</h3>
        <p className="text-slate-500 text-xs">
          Las facturas se numeran automáticamente de forma secuencial.
          Próximo número a emitir:
        </p>
        <div className="bg-slate-900/50 rounded-lg px-4 py-3 border border-slate-700 flex items-center gap-3">
          <span className="text-slate-500 text-sm font-mono">FACT-</span>
          <span className="text-white font-mono font-bold text-xl">
            {String(info.next_invoice_number || 1).padStart(6, '0')}
          </span>
        </div>
      </div>

      {saveMsg && (
        <p className={`text-xs px-3 py-2 rounded-lg border ${saveMsg.type === 'ok'
          ? 'text-emerald-400 bg-emerald-950/40 border-emerald-800/40'
          : 'text-red-400 bg-red-950/40 border-red-800/40'}`}>
          {saveMsg.text}
        </p>
      )}

      <button type="submit" disabled={isSaving}
        className="w-full py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-sm transition-colors disabled:opacity-40 flex items-center justify-center gap-2">
        {isSaving ? <><span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> Guardando...</> : '💾 Guardar Datos del Negocio'}
      </button>
    </form>
  )
}

// ─── Pestaña Cloud / SaaS ─────────────────────────────────────────────────────

function CloudTab() {
  const [config, setConfig]         = useState({ enabled: false, endpointUrl: '', apiKey: '' })
  const [queueStats, setQueueStats] = useState({ pending: 0, failed: 0, synced: 0 })
  const [isLoading, setIsLoading]   = useState(true)
  const [isSaving, setIsSaving]     = useState(false)
  const [isSyncing, setIsSyncing]   = useState(false)
  const [saveMsg, setSaveMsg]       = useState(null)
  const [syncResult, setSyncResult] = useState(null)

  useEffect(() => {
    loadConfig()
  }, [])

  async function loadConfig() {
    setIsLoading(true)
    const [cfgRes, statsRes] = await Promise.all([
      window.api.getCloudConfig(),
      window.api.getCloudQueueStats()
    ])
    setIsLoading(false)
    if (cfgRes.success) {
      setConfig({
        enabled:     Boolean(cfgRes.data.cloud_sync_enabled),
        endpointUrl: cfgRes.data.cloud_endpoint_url ?? '',
        apiKey:      cfgRes.data.cloud_api_key ?? ''
      })
    }
    if (statsRes.success) setQueueStats(statsRes.data)
  }

  async function handleSave(e) {
    e.preventDefault()
    setIsSaving(true); setSaveMsg(null)
    const res = await window.api.setCloudConfig({
      enabled:     config.enabled,
      endpointUrl: config.endpointUrl,
      apiKey:      config.apiKey
    })
    setIsSaving(false)
    setSaveMsg(res.success ? { type: 'ok', text: 'Configuración guardada.' } : { type: 'err', text: res.error })
  }

  async function handleForceSync() {
    setIsSyncing(true); setSyncResult(null)
    const res = await window.api.forceCloudSync()
    setIsSyncing(false)
    if (res.success) {
      setSyncResult(`Sincronizados: ${res.data.synced} · Fallidos: ${res.data.failed}`)
      // Recarga las estadísticas de la cola
      const statsRes = await window.api.getCloudQueueStats()
      if (statsRes.success) setQueueStats(statsRes.data)
    } else {
      setSyncResult(`Error: ${res.error}`)
    }
  }

  if (isLoading) {
    return <div className="flex items-center justify-center py-16"><span className="w-7 h-7 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" /></div>
  }

  return (
    <div className="flex flex-col gap-5">

      {/* Tarjetas de estado de la cola */}
      <div className="grid grid-cols-3 gap-3">
        {[
          { label: 'Pendientes', value: queueStats.pending, color: queueStats.pending > 0 ? 'text-amber-400' : 'text-white' },
          { label: 'Fallidos',   value: queueStats.failed,  color: queueStats.failed > 0  ? 'text-red-400'   : 'text-white' },
          { label: 'Enviados',   value: queueStats.synced,  color: 'text-emerald-400' }
        ].map((s) => (
          <div key={s.label} className="bg-slate-800/50 border border-slate-700 rounded-xl p-4 text-center">
            <p className="text-slate-500 text-xs uppercase tracking-wider mb-1">{s.label}</p>
            <p className={`font-mono font-bold text-2xl ${s.color}`}>{s.value}</p>
          </div>
        ))}
      </div>

      {/* Formulario de configuración */}
      <form onSubmit={handleSave} className="bg-slate-800/50 border border-slate-700 rounded-xl p-5 flex flex-col gap-4">
        <h3 className="text-sm font-semibold text-slate-300 uppercase tracking-wider">Configuración Cloud</h3>

        {/* Toggle de activación */}
        <div className="flex items-center justify-between bg-slate-900/50 rounded-lg px-4 py-3 border border-slate-700">
          <div>
            <p className="text-white text-sm font-medium">Sincronización en la Nube</p>
            <p className="text-slate-500 text-xs mt-0.5">Envía reportes de cierre al servidor SaaS</p>
          </div>
          <button
            type="button"
            onClick={() => setConfig((p) => ({ ...p, enabled: !p.enabled }))}
            className={`relative w-11 h-6 rounded-full transition-colors ${config.enabled ? 'bg-indigo-500' : 'bg-slate-600'}`}
            role="switch" aria-checked={config.enabled}
          >
            <span className={`absolute top-1 left-1 w-4 h-4 bg-white rounded-full shadow transition-transform ${config.enabled ? 'translate-x-5' : 'translate-x-0'}`} />
          </button>
        </div>

        {/* URL del endpoint */}
        <div className="flex flex-col gap-1.5">
          <label className="text-xs text-slate-400 uppercase tracking-wider">URL del Endpoint</label>
          <input
            type="url"
            value={config.endpointUrl}
            onChange={(e) => setConfig((p) => ({ ...p, endpointUrl: e.target.value }))}
            placeholder="https://api.tuservidor.com/sync"
            className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2.5 text-white text-sm
              placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          />
        </div>

        {/* API Key */}
        <div className="flex flex-col gap-1.5">
          <label className="text-xs text-slate-400 uppercase tracking-wider">API Key</label>
          <input
            type="password"
            value={config.apiKey}
            onChange={(e) => setConfig((p) => ({ ...p, apiKey: e.target.value }))}
            placeholder="sk-••••••••••••••••"
            className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2.5 text-white text-sm
              placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 font-mono"
          />
          <p className="text-slate-600 text-xs">
            Se envía en el header <code className="text-slate-500">X-API-Key</code> de cada petición.
          </p>
        </div>

        {saveMsg && (
          <p className={`text-xs px-3 py-2 rounded-lg border ${saveMsg.type === 'ok'
            ? 'text-emerald-400 bg-emerald-950/40 border-emerald-800/40'
            : 'text-red-400 bg-red-950/40 border-red-800/40'}`}>
            {saveMsg.text}
          </p>
        )}

        <button type="submit" disabled={isSaving}
          className="w-full py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-sm transition-colors disabled:opacity-40">
          {isSaving ? 'Guardando...' : 'Guardar Configuración'}
        </button>
      </form>

      {/* Forzar sincronización */}
      <div className="bg-slate-800/50 border border-slate-700 rounded-xl p-5 flex flex-col gap-3">
        <h3 className="text-sm font-semibold text-slate-300 uppercase tracking-wider">Sincronización Manual</h3>
        <p className="text-slate-500 text-xs">
          Fuerza el envío inmediato de todos los registros pendientes sin esperar el ciclo automático (15 min).
        </p>
        {syncResult && (
          <p className="text-slate-300 text-xs bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 font-mono">
            {syncResult}
          </p>
        )}
        <button
          onClick={handleForceSync}
          disabled={isSyncing || !config.enabled}
          className="w-full py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white font-semibold text-sm transition-colors disabled:opacity-40 flex items-center justify-center gap-2"
        >
          {isSyncing ? (
            <><span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /><span>Sincronizando...</span></>
          ) : (
            <><span>☁️</span><span>Forzar Sincronización</span></>
          )}
        </button>
        {!config.enabled && (
          <p className="text-slate-600 text-xs text-center">Activa la sincronización para usar esta función.</p>
        )}
      </div>
    </div>
  )
}