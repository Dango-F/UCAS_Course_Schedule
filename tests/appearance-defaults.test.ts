import { afterEach, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useAppearanceStore } from '../src/stores/appearance'

afterEach(() => vi.unstubAllGlobals())

function loadAppearance() {
  setActivePinia(createPinia())
  return useAppearanceStore()
}

it.each([() => '', () => undefined, () => { throw Error('unavailable') }])(
  'starts with native liquid glass and flowing navigation and clarity 75 when preferences are missing',
  getStorageSync => {
    vi.stubGlobal('uni', { getStorageSync })
    expect(loadAppearance()).toMatchObject({
      glassEnabled: true, glassEngine: 'native', glassTouchLight: false, qElastic: false, navMotion: 'flow', glassClarity: 75,
    })
  },
)

it('restores explicit choices and keeps native material independent of CSS clarity', () => {
  const data = new Map<string, unknown>([['lakeside:disable-glass:v1', false]])
  vi.stubGlobal('uni', {
    getStorageSync: (key: string) => data.get(key),
    setStorageSync: (key: string, value: unknown) => data.set(key, value),
  })
  const store = loadAppearance()
  expect(store.glassEnabled).toBe(true)
  expect(store.glassClarity).toBe(75)
  store.setGlassTouchLight(true)
  store.setGlassEngine('web')
  store.setQElastic(true)
  store.setNavMotion('hop')
  store.saveClarity(0)
  store.setGlassEnabled(false)
  const restored = loadAppearance()
  expect(restored).toMatchObject({
    glassEnabled: false, glassEngine: 'web', glassTouchLight: true, qElastic: true, navMotion: 'hop', glassClarity: 0,
  })
  expect(restored.nativeMaterial).toEqual({ blur: 1, tint: 7 })
  restored.setGlassEnabled(true)
  expect(loadAppearance()).toMatchObject({ glassEnabled: true, glassClarity: 0 })
})

it('migrates native controls once, then stores blur and tint independently of CSS clarity', () => {
  const data = new Map<string, unknown>([['lakeside:glass-clarity:v1', 80]])
  vi.stubGlobal('uni', {
    getStorageSync: (key: string) => data.get(key),
    setStorageSync: (key: string, value: unknown) => data.set(key, value),
  })
  const store = loadAppearance()
  expect(store.nativeMaterial).toEqual({blur:20, tint:20})
  store.saveClarity(5)
  expect(loadAppearance().nativeMaterial).toEqual({blur:20, tint:20})
  store.setNativeControl('blur', 64, true)
  store.setNativeControl('tint', 0, true)
  expect(loadAppearance()).toMatchObject({glassClarity:5, nativeMaterial:{blur:64, tint:0}})
})
