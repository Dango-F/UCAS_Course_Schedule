import type { Period } from '../domain/schedule'

export const PERIOD_SETTINGS_KEY = 'lakeside:periods:v1'
export const PERIOD_SETTINGS_VERSION = 1
export const MAX_PERIOD_SECTIONS = 20

export interface PeriodSettings {
  version: 1
  customized: true
  periods: Period[]
}

const CLOCK_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/

export function isValidClock(value: string): boolean {
  return CLOCK_PATTERN.test(value)
}

/** Accepts only a contiguous 1..N table with HH:MM bounds, so the grid and
 *  section labels can never drift apart after an edit. */
export function validatePeriods(value: unknown): Period[] | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > MAX_PERIOD_SECTIONS) return null
  const periods: Period[] = []
  const seen = new Set<number>()
  for (const item of value) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return null
    const record = item as Record<string, unknown>
    const { section, start, end } = record
    if (typeof section !== 'number' || !Number.isInteger(section) || section < 1 || section > MAX_PERIOD_SECTIONS) return null
    if (seen.has(section)) return null
    if (typeof start !== 'string' || typeof end !== 'string') return null
    if (!CLOCK_PATTERN.test(start) || !CLOCK_PATTERN.test(end) || start >= end) return null
    seen.add(section)
    periods.push({ section, start, end })
  }
  periods.sort((a, b) => a.section - b.section)
  return periods.every((period, index) => period.section === index + 1) ? periods : null
}

export function readPeriodSettings(): PeriodSettings | null {
  try {
    const raw = uni.getStorageSync(PERIOD_SETTINGS_KEY)
    if (raw === null || raw === undefined || raw === '') return null
    const value = typeof raw === 'string' ? JSON.parse(raw) : raw
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null
    const record = value as Record<string, unknown>
    if (record.version !== PERIOD_SETTINGS_VERSION || record.customized !== true) return null
    const periods = validatePeriods(record.periods)
    return periods ? { version: PERIOD_SETTINGS_VERSION, customized: true, periods } : null
  } catch {
    return null
  }
}

export function writePeriodSettings(periods: Period[]): boolean {
  const validated = validatePeriods(periods)
  if (!validated) return false
  try {
    const settings: PeriodSettings = { version: PERIOD_SETTINGS_VERSION, customized: true, periods: validated }
    uni.setStorageSync(PERIOD_SETTINGS_KEY, JSON.stringify(settings))
    return true
  } catch {
    return false
  }
}

export function clearPeriodSettings(): boolean {
  try {
    const existing = uni.getStorageSync(PERIOD_SETTINGS_KEY)
    if (existing === null || existing === undefined || existing === '') return true
    uni.removeStorageSync(PERIOD_SETTINGS_KEY)
    return true
  } catch {
    return false
  }
}
