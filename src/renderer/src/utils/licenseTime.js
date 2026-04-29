/**
 * licenseTime.js — Utility for calculating remaining trial time.
 * 
 * Code in ENGLISH, Comments in SPANISH.
 */

/**
 * Calculates the remaining time for a trial license.
 * 
 * @param {number|null} expTimestamp - Unix timestamp (seconds) from the JWT payload
 * @returns {{ days: number, hours: number, totalHours: number, isExpired: boolean }|null}
 *   - Returns null if expTimestamp is null/undefined (lifetime license)
 *   - Returns { days, hours, totalHours, isExpired } for trial licenses
 */
export function calculateRemainingTime(expTimestamp) {
  // Si no hay timestamp de expiración, es una licencia vitalicia
  if (expTimestamp === null || expTimestamp === undefined) {
    return null
  }

  const nowSeconds = Math.floor(Date.now() / 1000)
  const diffSeconds = expTimestamp - nowSeconds

  // Si ya expiró
  if (diffSeconds <= 0) {
    return {
      days: 0,
      hours: 0,
      totalHours: 0,
      isExpired: true
    }
  }

  const totalHours = Math.floor(diffSeconds / 3600)
  const days = Math.floor(totalHours / 24)
  const hours = totalHours % 24

  return {
    days,
    hours,
    totalHours,
    isExpired: false
  }
}

/**
 * Formats the remaining time for display in the UI.
 * 
 * @param {number|null} expTimestamp - Unix timestamp from JWT
 * @returns {string|null} Formatted string or null for lifetime
 * @example "5 días" | "Expira hoy" | null
 */
export function formatRemainingTime(expTimestamp) {
  const remaining = calculateRemainingTime(expTimestamp)

  // Licencia vitalicia
  if (remaining === null) {
    return null
  }

  // Ya expiró
  if (remaining.isExpired) {
    return 'Expirado'
  }

  // Menos de 24 horas
  if (remaining.totalHours < 24) {
    return 'Expira hoy'
  }

  // Más de un día
  if (remaining.days > 0) {
    return `${remaining.days} día${remaining.days > 1 ? 's' : ''} restante${remaining.days > 1 ? 's' : ''}`
  }

  // Menos de un día pero más de 0 horas
  return `${remaining.hours} hora${remaining.hours > 1 ? 's' : ''} restante${remaining.hours > 1 ? 's' : ''}`
}

/**
 * Determines if the license is a trial (non-lifetime) license.
 * 
 * @param {number|null} expTimestamp - Unix timestamp from JWT
 * @returns {boolean} true if it's a trial license
 */
export function isTrialLicense(expTimestamp) {
  return expTimestamp !== null && expTimestamp !== undefined
}

/**
 * Determines if the trial is expiring soon (less than 24 hours).
 * 
 * @param {number|null} expTimestamp - Unix timestamp from JWT
 * @returns {boolean} true if expiring within 24 hours
 */
export function isExpiringSoon(expTimestamp) {
  const remaining = calculateRemainingTime(expTimestamp)
  
  if (remaining === null || remaining.isExpired) {
    return false
  }

  return remaining.totalHours < 24
}