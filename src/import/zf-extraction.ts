import source from '../static/zf-extraction.js?raw'
import {
  ZF_IMPORT_HANDOFF_KEY,
  ZF_IMPORT_KIND,
  ZF_IMPORT_VERSION,
  ZF_MOBILE_API_PATH,
  ZF_MOBILE_INDEX_PATH,
  ZF_PC_API_PATH,
} from './zf'

export function createZfExtractionScript(): string {
  return source
    .split('__LAKESIDE_ZF_HANDOFF_KEY__').join(ZF_IMPORT_HANDOFF_KEY)
    .split('__LAKESIDE_ZF_IMPORT_KIND__').join(ZF_IMPORT_KIND)
    .split('__LAKESIDE_ZF_IMPORT_VERSION__').join(String(ZF_IMPORT_VERSION))
    .split('__LAKESIDE_ZF_MOBILE_INDEX__').join(ZF_MOBILE_INDEX_PATH)
    .split('__LAKESIDE_ZF_MOBILE_API__').join(ZF_MOBILE_API_PATH)
    .split('__LAKESIDE_ZF_PC_API__').join(ZF_PC_API_PATH)
}

interface NativeStorage {
  getItem(key: string): string | null | undefined
  removeItem(key: string): void
}

function nativeStorage(): NativeStorage | undefined {
  return (globalThis as typeof globalThis & { plus?: { storage?: NativeStorage } }).plus?.storage
}

export function clearZfImportHandoff(): void {
  try { nativeStorage()?.removeItem(ZF_IMPORT_HANDOFF_KEY) } catch { /* bridge may not be ready */ }
}

export function readZfImportHandoff(): unknown {
  try {
    const raw = nativeStorage()?.getItem(ZF_IMPORT_HANDOFF_KEY)
    return raw ? JSON.parse(raw) : undefined
  } catch {
    return undefined
  }
}

export function zfImportHandoffAvailable(): boolean {
  return Boolean(nativeStorage())
}
