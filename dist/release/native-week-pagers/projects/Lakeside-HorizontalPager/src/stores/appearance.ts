import { defineStore } from 'pinia'
import { ref } from 'vue'
import { DEFAULT_GLASS_CLARITY, DEFAULT_NATIVE_MATERIAL, normalizeGlassClarity } from '../domain/glass-material'
import { DEFAULT_HOP_PEAK, normalizeHopPeak } from '../domain/navigation-hop'

const LEGACY_CLARITY_KEY = 'lakeside:glass-clarity:v1'
const CSS_CLARITY_KEY = 'lakeside:css-glass-clarity:v1'
const MOTION_KEY = 'lakeside:nav-motion:v1'
const Q_ELASTIC_KEY = 'lakeside:nav-q-elastic:v1'
const TOUCH_LIGHT_KEY = 'lakeside:glass-touch-light:v1'
const HOP_PEAK_KEY = 'lakeside:nav-hop-peak:v1'
const VISIBILITY_KEY = 'lakeside:nav-visibility:v1'
const GLASS_ENGINE_KEY = 'lakeside:glass-engine:v1'
export type NavigationMotion = 'flow' | 'hop'
export type NavigationVisibility = 'fixed' | 'auto'
export type GlassEngine = 'web' | 'native'
function readGlassEngine(): GlassEngine {
  try { return uni.getStorageSync(GLASS_ENGINE_KEY) === 'web' ? 'web' : 'native' } catch { return 'native' }
}
function readVisibility(): NavigationVisibility {
  try { return uni.getStorageSync(VISIBILITY_KEY) === 'auto' ? 'auto' : 'fixed' } catch { return 'fixed' }
}
function readMotion(): NavigationMotion {
  try { return uni.getStorageSync(MOTION_KEY) === 'hop' ? 'hop' : 'flow' } catch { return 'flow' }
}
function readFlag(key: string): boolean {
  try { return uni.getStorageSync(key) === true } catch { return false }
}
function readHopPeak(): number {
  try { return normalizeHopPeak(uni.getStorageSync(HOP_PEAK_KEY)) } catch { return DEFAULT_HOP_PEAK }
}
function readClarity(key: string, fallback = DEFAULT_GLASS_CLARITY): number {
  try {
    const raw = uni.getStorageSync(key)
    if (raw == null || raw === '') return fallback
    return normalizeGlassClarity(typeof raw === 'string' ? JSON.parse(raw) : raw)
  } catch { return fallback }
}

export const useAppearanceStore = defineStore('appearance', () => {
  // The stored flag is inverted: only an explicit true disables liquid glass.
  const disabledKey = 'lakeside:disable-glass:v1'
  const glassEnabled = ref(!readFlag(disabledKey))
  const glassEnabledSaveError = ref(false)
  function setGlassEnabled(value: boolean) {
    glassEnabled.value = value
    try { uni.setStorageSync(disabledKey, !value); glassEnabledSaveError.value = false }
    catch { glassEnabledSaveError.value = true }
  }
  const glassEngine = ref<GlassEngine>(readGlassEngine())
  const glassEngineSaveError = ref(false)
  function setGlassEngine(engine: GlassEngine) {
    glassEngine.value = engine
    try { uni.setStorageSync(GLASS_ENGINE_KEY, engine); glassEngineSaveError.value = false }
    catch { glassEngineSaveError.value = true }
  }
  const glassTouchLight = ref(readFlag(TOUCH_LIGHT_KEY))
  const touchLightSaveError = ref(false)
  function setGlassTouchLight(value: boolean) {
    glassTouchLight.value = Boolean(value)
    try { uni.setStorageSync(TOUCH_LIGHT_KEY, glassTouchLight.value); touchLightSaveError.value = false }
    catch { touchLightSaveError.value = true }
  }
  const navVisibility = ref<NavigationVisibility>(readVisibility())
  const visibilitySaveError = ref(false)
  function setNavVisibility(value: NavigationVisibility) {
    navVisibility.value = value === 'auto' ? 'auto' : 'fixed'
    try { uni.setStorageSync(VISIBILITY_KEY, navVisibility.value); visibilitySaveError.value = false }
    catch { visibilitySaveError.value = true }
  }
  const navMotion = ref<NavigationMotion>(readMotion())
  const motionSaveError = ref(false)
  function setNavMotion(value: NavigationMotion) {
    navMotion.value = value === 'hop' ? 'hop' : 'flow'
    try { uni.setStorageSync(MOTION_KEY, navMotion.value); motionSaveError.value = false }
    catch { motionSaveError.value = true }
  }
  const navHopPeak = ref(readHopPeak())
  const qElastic = ref(readFlag(Q_ELASTIC_KEY))
  const qElasticSaveError = ref(false)
  function setQElastic(value: boolean) {
    qElastic.value = Boolean(value)
    try { uni.setStorageSync(Q_ELASTIC_KEY, qElastic.value); qElasticSaveError.value = false }
    catch { qElasticSaveError.value = true }
  }
  const hopPeakSaveError = ref(false)
  let savedHopPeak = navHopPeak.value
  function previewHopPeak(value: unknown) { navHopPeak.value = normalizeHopPeak(value) }
  function saveHopPeak(value: unknown = navHopPeak.value): boolean {
    previewHopPeak(value)
    if (savedHopPeak === navHopPeak.value && !hopPeakSaveError.value) return true
    try {
      uni.setStorageSync(HOP_PEAK_KEY, navHopPeak.value)
      savedHopPeak = navHopPeak.value
      hopPeakSaveError.value = false
      return true
    } catch {
      hopPeakSaveError.value = true
      return false
    }
  }
  const legacyClarity = readClarity(LEGACY_CLARITY_KEY)
  const glassClarity = ref(readClarity(CSS_CLARITY_KEY, legacyClarity))
  // Older releases used the inverse clarity value for both native controls.
  const nativeKey = 'lakeside:native-material:v1'
  function readNativeMaterial() {
    const strength = 100 - legacyClarity
    const initial = legacyClarity === DEFAULT_GLASS_CLARITY
      ? { ...DEFAULT_NATIVE_MATERIAL }
      : { blur: strength, tint: strength }
    try {
      const stored = uni.getStorageSync(nativeKey)
      if (stored) {
        const data = typeof stored === 'string' ? JSON.parse(stored) : stored
        if (typeof data?.blur === 'number' && typeof data.tint === 'number') {
          return { blur: normalizeGlassClarity(data.blur), tint: normalizeGlassClarity(data.tint) }
        }
      }
    } catch { /* The controls remain usable when storage is unavailable. */ }
    return initial
  }
  const nativeMaterial = ref(readNativeMaterial())
  const nativeSaveError = ref(false)
  function setNativeControl(key: 'blur' | 'tint', value: number, commit: boolean) {
    if (key !== 'blur' && key !== 'tint') return
    nativeMaterial.value[key] = normalizeGlassClarity(value)
    if (commit) {
      try {
        uni.setStorageSync(nativeKey, JSON.stringify(nativeMaterial.value))
        nativeSaveError.value = false
      } catch { nativeSaveError.value = true }
    }
  }
  const saveError = ref(false)
  let savedClarity = glassClarity.value

  // No storage writes while the user's finger is moving.
  function previewClarity(value: unknown) { glassClarity.value = normalizeGlassClarity(value) }
  function saveClarity(value: unknown = glassClarity.value): boolean {
    previewClarity(value)
    if (savedClarity === glassClarity.value && !saveError.value) return true
    try {
      uni.setStorageSync(CSS_CLARITY_KEY, glassClarity.value)
      savedClarity = glassClarity.value
      saveError.value = false
      return true
    } catch {
      saveError.value = true
      return false
    }
  }
  return { nativeMaterial, setNativeControl, nativeSaveError, glassEnabled, glassEnabledSaveError, setGlassEnabled, glassEngine, glassEngineSaveError, setGlassEngine, glassTouchLight, touchLightSaveError, setGlassTouchLight, glassClarity, saveError, previewClarity, saveClarity, navMotion, motionSaveError, setNavMotion, qElastic, qElasticSaveError, setQElastic, navHopPeak, hopPeakSaveError, previewHopPeak, saveHopPeak, navVisibility, visibilitySaveError, setNavVisibility }
})
