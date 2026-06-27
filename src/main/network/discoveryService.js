import dgram from 'dgram'
import { networkInterfaces } from 'os'

/**
 * Puerto UDP para el protocolo de descubrimiento P2P.
 * Todos los nodos escuchan en este puerto.
 */
const DISCOVERY_PORT = 4546

/**
 * Intervalo de broadcast del main en milisegundos.
 */
const BROADCAST_INTERVAL_MS = 5000

/**
 * Tipo de mensaje del protocolo de descubrimiento.
 */
const DISCOVERY_MSG_TYPE = 'reina_pos_DISCOVERY'

// â”€â”€â”€ Estado del servicio â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

let broadcastSocket = null   // Socket UDP del main para emitir broadcasts
let listenSocket    = null   // Socket UDP del nodo para escuchar broadcasts
let broadcastTimer  = null   // Intervalo de broadcast del main
let discoveredMainIp = null  // IP del main descubierta por el nodo
let onMainDiscovered = null  // Callback cuando el nodo encuentra al main

/**
 * Obtiene la IP local de la interfaz de red activa (no loopback).
 * @returns {string} IP local o '127.0.0.1' como fallback
 */
function getLocalIp() {
  const nets = networkInterfaces()
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      // Busca IPv4 no interna (no loopback)
      if (net.family === 'IPv4' && !net.internal) {
        return net.address
      }
    }
  }
  return '127.0.0.1'
}

/**
 * Inicia el servicio de descubrimiento en modo 'main'.
 * Emite un broadcast UDP cada 5 segundos con la IP y puerto del servidor de sync.
 *
 * @param {number} syncPort - Puerto del servidor Express de sincronizaciÃ³n
 */
export function startMainDiscovery(syncPort = 4545) {
  if (broadcastSocket) {
    console.log('[discovery] El broadcast ya estÃ¡ activo.')
    return
  }

  const localIp = getLocalIp()

  broadcastSocket = dgram.createSocket('udp4')

  broadcastSocket.bind(() => {
    broadcastSocket.setBroadcast(true)

    // FunciÃ³n que emite el mensaje de descubrimiento
    const sendBroadcast = () => {
      const message = Buffer.from(
        JSON.stringify({
          type: DISCOVERY_MSG_TYPE,
          ip: localIp,
          port: syncPort,
          timestamp: Date.now()
        })
      )

      broadcastSocket.send(
        message,
        0,
        message.length,
        DISCOVERY_PORT,
        '255.255.255.255',
        (err) => {
          if (err) console.error('[discovery] Error en broadcast:', err.message)
        }
      )
    }

    // Emite inmediatamente y luego cada BROADCAST_INTERVAL_MS
    sendBroadcast()
    broadcastTimer = setInterval(sendBroadcast, BROADCAST_INTERVAL_MS)
    console.log(`[discovery] Main broadcasting en ${localIp}:${syncPort} cada ${BROADCAST_INTERVAL_MS / 1000}s`)
  })

  broadcastSocket.on('error', (err) => {
    console.error('[discovery] Error en socket de broadcast:', err.message)
  })
}

/**
 * Inicia el servicio de descubrimiento en modo 'node'.
 * Escucha broadcasts UDP y llama al callback cuando encuentra al main.
 *
 * @param {Function} onDiscovered - Callback({ ip, port }) cuando se descubre el main
 */
export function startNodeDiscovery(onDiscovered) {
  if (listenSocket) {
    console.log('[discovery] El listener ya estÃ¡ activo.')
    return
  }

  onMainDiscovered = onDiscovered

  listenSocket = dgram.createSocket('udp4')

  listenSocket.on('message', (msg, rinfo) => {
    try {
      const data = JSON.parse(msg.toString())

      // Verifica que sea un mensaje de descubrimiento de Reina POS
      if (data.type !== DISCOVERY_MSG_TYPE) return

      const mainIp   = data.ip   ?? rinfo.address
      const mainPort = data.port ?? 4545

      // Solo notifica si la IP cambiÃ³ (evita spam de callbacks)
      if (mainIp !== discoveredMainIp) {
        discoveredMainIp = mainIp
        console.log(`[discovery] Main descubierto en ${mainIp}:${mainPort}`)
        if (typeof onMainDiscovered === 'function') {
          onMainDiscovered({ ip: mainIp, port: mainPort })
        }
      }
    } catch (err) {
      // Ignora mensajes malformados
    }
  })

  listenSocket.on('error', (err) => {
    console.error('[discovery] Error en socket de escucha:', err.message)
  })

  listenSocket.bind(DISCOVERY_PORT, () => {
    console.log(`[discovery] Nodo escuchando broadcasts en puerto ${DISCOVERY_PORT}`)
  })
}

/**
 * Detiene todos los sockets y timers del servicio de descubrimiento.
 * Debe llamarse en el evento 'before-quit' de Electron.
 */
export function stopDiscovery() {
  if (broadcastTimer) {
    clearInterval(broadcastTimer)
    broadcastTimer = null
  }
  if (broadcastSocket) {
    try { broadcastSocket.close() } catch (_) {}
    broadcastSocket = null
  }
  if (listenSocket) {
    try { listenSocket.close() } catch (_) {}
    listenSocket = null
  }
  discoveredMainIp = null
  console.log('[discovery] Servicio de descubrimiento detenido.')
}

/**
 * Retorna la IP del main descubierta por el nodo, o null si no se ha encontrado.
 * @returns {string|null}
 */
export function getDiscoveredMainIp() {
  return discoveredMainIp
}
