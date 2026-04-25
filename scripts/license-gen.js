#!/usr/bin/env node
/**
 * license-gen.js — Generador de licencias RSA para Nexa POS.
 *
 * Uso:
 *   node scripts/license-gen.js --businessId J-12345678 --machineId <hash> --days 365
 *   node scripts/license-gen.js --businessId J-12345678 --machineId <hash> --days 0  (vitalicia)
 *
 * La primera ejecución genera el par de llaves RSA en resources/keys/.
 * Las ejecuciones posteriores reutilizan las llaves existentes.
 */

import { createSign, generateKeyPairSync } from 'crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'

// Directorio raíz del proyecto
const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT_DIR  = join(__dirname, '..')
const KEYS_DIR  = join(ROOT_DIR, 'resources', 'keys')

// Rutas de las llaves RSA
const PRIVATE_KEY_PATH = join(KEYS_DIR, 'private.key')
const PUBLIC_KEY_PATH  = join(KEYS_DIR, 'public.key')

/**
 * Genera o carga el par de llaves RSA de 2048 bits.
 * Si las llaves ya existen, las reutiliza para mantener consistencia.
 * @returns {{ privateKey: string, publicKey: string }}
 */
function getOrCreateKeyPair() {
  // Crea el directorio de llaves si no existe
  if (!existsSync(KEYS_DIR)) {
    mkdirSync(KEYS_DIR, { recursive: true })
    console.log(`[license-gen] Directorio de llaves creado: ${KEYS_DIR}`)
  }

  // Si las llaves ya existen, las carga y reutiliza
  if (existsSync(PRIVATE_KEY_PATH) && existsSync(PUBLIC_KEY_PATH)) {
    console.log('[license-gen] Reutilizando par de llaves RSA existente.')
    return {
      privateKey: readFileSync(PRIVATE_KEY_PATH, 'utf8'),
      publicKey:  readFileSync(PUBLIC_KEY_PATH, 'utf8')
    }
  }

  // Genera un nuevo par de llaves RSA de 2048 bits
  console.log('[license-gen] Generando nuevo par de llaves RSA 2048-bit...')
  const { privateKey, publicKey } = generateKeyPairSync('rsa', {
    modulusLength:  2048,
    publicKeyEncoding:  { type: 'spki',  format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
  })

  // Persiste las llaves en disco
  writeFileSync(PRIVATE_KEY_PATH, privateKey,  { mode: 0o600 }) // Solo lectura para el propietario
  writeFileSync(PUBLIC_KEY_PATH,  publicKey,   { mode: 0o644 })

  console.log(`[license-gen] Llaves guardadas en: ${KEYS_DIR}`)
  console.log('[license-gen] ⚠️  NUNCA compartas private.key. Solo distribuye public.key con la app.')

  return { privateKey, publicKey }
}

/**
 * Construye el payload JWT y lo firma con la llave privada RSA.
 * @param {string} businessId  - RIF o ID del negocio
 * @param {string} machineId   - Hash de hardware de la máquina destino
 * @param {number} durationDays - Días de validez (0 = vitalicia)
 * @param {string} privateKey  - Llave privada RSA en formato PEM
 * @returns {string} JWT firmado con RS256
 */
function generateLicenseToken(businessId, machineId, durationDays, privateKey) {
  const now = Math.floor(Date.now() / 1000)

  // Payload base del JWT — siempre incluye estos campos
  const payload = {
    iss:        'nexa-pos-licensing',   // Emisor del token
    iat:        now,                    // Fecha de emisión (Unix timestamp)
    businessId,                         // Identificador del negocio
    machineId,                          // Hash de hardware de la máquina autorizada
    licenseType: durationDays === 0 ? 'lifetime' : 'trial'
  }

  // Solo agrega exp si la licencia tiene duración limitada
  if (durationDays > 0) {
    payload.exp = now + durationDays * 24 * 60 * 60
    console.log(`[license-gen] Licencia de prueba: expira en ${durationDays} días.`)
  } else {
    console.log('[license-gen] Licencia vitalicia: sin fecha de expiración.')
  }

  // Codifica el header y payload en Base64URL
  const header  = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url')
  const body    = Buffer.from(JSON.stringify(payload)).toString('base64url')
  const message = `${header}.${body}`

  // Firma el mensaje con la llave privada RSA usando SHA-256
  const signer = createSign('RSA-SHA256')
  signer.update(message)
  const signature = signer.sign(privateKey, 'base64url')

  return `${message}.${signature}`
}

// ─── CLI ─────────────────────────────────────────────────────────────────────

// Parsea los argumentos de la línea de comandos
const args = process.argv.slice(2)
const getArg = (name) => {
  const idx = args.indexOf(`--${name}`)
  return idx !== -1 ? args[idx + 1] : null
}

const businessId  = getArg('businessId')
const machineId   = getArg('machineId')
const daysStr     = getArg('days')

// Valida que todos los argumentos requeridos estén presentes
if (!businessId || !machineId || daysStr === null) {
  console.error('Uso: node scripts/license-gen.js --businessId <id> --machineId <hash> --days <n>')
  console.error('  --days 0   → Licencia vitalicia')
  console.error('  --days 365 → Licencia de 365 días')
  process.exit(1)
}

const durationDays = parseInt(daysStr, 10)
if (isNaN(durationDays) || durationDays < 0) {
  console.error('Error: --days debe ser un número entero >= 0')
  process.exit(1)
}

// Genera o carga el par de llaves y crea el token
const { privateKey } = getOrCreateKeyPair()
const token = generateLicenseToken(businessId, machineId, durationDays, privateKey)

console.log('\n─── LICENSE TOKEN ───────────────────────────────────────────')
console.log(token)
console.log('─────────────────────────────────────────────────────────────\n')
console.log(`Business ID : ${businessId}`)
console.log(`Machine ID  : ${machineId}`)
console.log(`Type        : ${durationDays === 0 ? 'Lifetime' : `Trial (${durationDays} days)`}`)
