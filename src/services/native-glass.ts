import { ref } from 'vue'
// #ifdef APP-PLUS
import { supportsNativeGlass, updateNativeGlass } from '@/uni_modules/lakeside-native-glass'
// #endif

export const nativeGlassAvailable = ref(false)
export const nativeGlassFailed = ref(false)
export const nativeGlassPresented = ref(false)
let checked = false

export function failNativeGlass(): void {
  nativeGlassPresented.value = false
  nativeGlassFailed.value = true
}

export function checkNativeGlass(): void {
  if (checked) return
  checked = true
  // #ifdef APP-PLUS
  try { nativeGlassAvailable.value = supportsNativeGlass() } catch { nativeGlassAvailable.value = false }
  // #endif
}

export function sendNativeGlassState(state: string): void {
  // #ifdef APP-PLUS
  try { updateNativeGlass(state) } catch { failNativeGlass() }
  // #endif
}
