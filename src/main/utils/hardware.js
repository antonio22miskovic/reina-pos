import { createHash } from 'crypto'
import si from 'systeminformation'

/**
 * Valores de respaldo usados cuando el sistema operativo no expone
 * los datos de hardware reales (ej. máquinas virtuales sin acceso a WMI).
 * Se definen como constantes para facilitar su identificación en los logs.
 */
const FALLBACK_BASEBOARD = 'UNKNOWN_BASEBOARD'
const FALLBACK_CPU = 'UNKNOWN_CPU'

/**
 * Valida que un valor de hardware sea una cadena no vacía y sin caracteres
 * de control que pudieran contaminar el hash o indicar una lectura corrupta.
 * @param {unknown} value - Valor a validar.
 * @returns {boolean} true si el valor es una cadena limpia y no vacía.
 */
function isValidHardwareString(value) {
  // Rechaza cualquier cosa que no sea string o que esté vacía
  if (typeof value !== 'string' || value.trim().length === 0) return false

  // Rechaza cadenas con caracteres de control (ASCII 0-31)
  // eslint-disable-next-line no-control-regex
  if (/[\x00-\x1F]/.test(value)) return false

  return true
}

/**
 * Genera una huella de hardware única basada en el serial de la tarjeta madre
 * y el ID del procesador. Se usa como identificador inmutable de la máquina
 * para el sistema de licenciamiento.
 *
 * @returns {Promise<string>} Hash SHA-256 en formato hexadecimal (64 caracteres).
 * @throws {Error} Si la lectura del hardware falla completamente.
 */
export async function getHardwareFingerprint() {
  // Consulta en paralelo el baseboard y el CPU para reducir el tiempo de espera
  const [baseboard, cpu] = await Promise.all([si.baseboard(), si.cpu()])

  // Valida cada valor antes de usarlo; si no es válido aplica el fallback correspondiente
  const serial = isValidHardwareString(baseboard?.serial)
    ? baseboard.serial.trim()
    : FALLBACK_BASEBOARD

  const processorId = isValidHardwareString(cpu?.processorId)
    ? cpu.processorId.trim()
    : isValidHardwareString(cpu?.brand)
      ? cpu.brand.trim()
      : FALLBACK_CPU

  // Concatenamos ambos valores como fuente de entropía antes de hashear
  const raw = `${serial}::${processorId}`

  return createHash('sha256').update(raw).digest('hex')
}
