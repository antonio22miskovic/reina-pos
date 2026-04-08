import { useEffect, useState } from 'react'

function App() {
  const [hardwareId, setHardwareId] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    // Al montar el componente solicita la huella de hardware al proceso principal.
    // La respuesta es un objeto estructurado { success, data?, error? }
    window.api
      .getHardwareId()
      .then((response) => {
        if (response.success) {
          setHardwareId(response.data)
        } else {
          // El proceso principal reportó un error controlado
          setError(response.error ?? 'Error desconocido al leer el hardware.')
        }
      })
      .catch((err) => {
        // Error inesperado en el canal IPC (ej. preload no disponible)
        setError(err.message)
      })
  }, [])

  return (
    <div style={{ padding: '2rem', fontFamily: 'monospace' }}>
      <h2>Nexa POS — Hardware Fingerprint</h2>

      {/* Estado de carga mientras se calcula el hash */}
      {!hardwareId && !error && <p>Calculando huella de hardware...</p>}

      {/* Muestra el error si la lectura del hardware falla */}
      {error && <p style={{ color: 'red' }}>Error: {error}</p>}

      {/* Muestra el hash SHA-256 una vez obtenido */}
      {hardwareId && (
        <div>
          <p>Hardware ID (SHA-256):</p>
          <code
            style={{
              display: 'block',
              background: '#1e1e1e',
              color: '#4ec9b0',
              padding: '1rem',
              borderRadius: '6px',
              wordBreak: 'break-all'
            }}
          >
            {hardwareId}
          </code>
        </div>
      )}
    </div>
  )
}

export default App
