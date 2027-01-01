import { computed, ref } from 'vue'
import { versionName as buildVersion } from '../manifest.json'

const repository = 'Dango-F/UCAS_Course_Schedule'
const mirror = 'yukidangofan/ucas-course-schedule'
const priority = ['Gitee', 'GitHub'] as const
type Source = typeof priority[number]
const sources = {
  Gitee: {
    base: 'https://gitee.com/' + mirror,
    latest: 'https://gitee.com/api/v5/repos/' + mirror + '/releases/latest',
    cooldown: 'giteeLimitUntil'
  },
  GitHub: {
    base: 'https://github.com/' + repository,
    latest: 'https://api.github.com/repos/' + repository + '/releases/latest',
    cooldown: 'rateLimitUntil'
  }
} as const
const storageKey = 'lakeside.android.updates.v1'
const hour = 3_600_000
const day = 24 * hour
const invalidRelease = '这个发布版本的更新信息不完整，请稍后再试。'
const limited = '检查次数过多，请稍后再试。'

export interface AppRelease {
  tag: string
  versionCode: number
  versionName: string
  notes: string
  size: number
  apk: string
  sha256: string
}
interface UpdateCache {
  attemptDay: number
  checkedFor: number
  rateLimitUntil: number
  giteeLimitUntil: number
  ignored: number
  snoozed: number
  snoozedUntil: number
  release: AppRelease | null
}
type CheckResult =
  | { kind: 'available'; release: AppRelease }
  | { kind: 'current' | 'skipped' }
  | { kind: 'error'; message: string }

const cache = ref<UpdateCache>({
  attemptDay: 0, checkedFor: 0, rateLimitUntil: 0, giteeLimitUntil: 0, ignored: 0, snoozed: 0, snoozedUntil: 0, release: null
})
export const installedVersion = ref(buildVersion)
const installedCode = ref(0)
export const androidUpdates = ref(false)
export const updateForeground = ref(0)
export const checkingUpdate = ref(false)
export const availableUpdate = computed(() => {
  const release = cache.value.release
  return installedCode.value > 0 && release && release.versionCode > installedCode.value ? release : null
})
let hydrated = false
let foregroundCount = 0
let inFlight: Promise<CheckResult> | undefined

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}
function positiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}
function localDay(date = new Date()): number {
  return date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate()
}
function stableTag(tag: unknown): tag is string {
  return typeof tag === 'string' && /^v?\d+\.\d+\.\d+$/.test(tag)
}
function restoreCache() {
  if (hydrated) return
  hydrated = true
  try {
    const saved: unknown = uni.getStorageSync(storageKey)
    if (!isRecord(saved)) return
    for (const key of ['attemptDay', 'checkedFor', 'rateLimitUntil', 'giteeLimitUntil', 'ignored', 'snoozed', 'snoozedUntil'] as const) {
      const value = saved[key]
      if (positiveInteger(value)) cache.value[key] = value
    }
    // Previous builds stored the last success or a one-hour failure cooldown.
    if (!cache.value.attemptDay) {
      if (positiveInteger(saved.retryAt)) {
        cache.value.attemptDay = localDay(new Date(saved.retryAt - hour))
        cache.value.checkedFor = 0
      } else if (positiveInteger(saved.checkedAt)) {
        cache.value.attemptDay = localDay(new Date(saved.checkedAt))
      }
    }
    const r = saved.release
    // Old cached offers lack the digest needed to download safely. Recheck an
    // outstanding offer, but preserve the day of a successful "current" check.
    if (isRecord(r) && positiveInteger(r.versionCode) && r.versionCode > cache.value.checkedFor &&
        cache.value.checkedFor > 0 && !validPackage(r)) cache.value.attemptDay = 0
    if (isRecord(r) && stableTag(r.tag) && r.versionName === r.tag.replace(/^v/, '') &&
        positiveInteger(r.versionCode) && positiveInteger(r.size) && validPackage(r) &&
        typeof r.notes === 'string') {
      cache.value.release = { tag: r.tag, versionName: r.versionName, versionCode: r.versionCode, size: r.size, notes: r.notes, apk: r.apk, sha256: r.sha256 }
    }
  } catch { /* An unavailable cache only affects this device's reminder interval. */ }
}
function persist() {
  try { uni.setStorageSync(storageKey, cache.value) } catch { /* In-memory state remains usable. */ }
}

export function enterUpdateForeground() {
  // #ifdef APP-PLUS
  if (typeof plus === 'undefined' || plus.os.name !== 'Android') return
  androidUpdates.value = true
  restoreCache()
  let name = plus.runtime.version
  let code = plus.runtime.versionCode
  if (!name || !code) {
    try {
      const info = uni.getAppBaseInfo()
      name ||= info.appVersion
      code ||= info.appVersionCode
    } catch { /* An older runtime may not expose package information. */ }
  }
  installedVersion.value = name || buildVersion
  installedCode.value = positiveInteger(Number(code)) ? Number(code) : 0
  updateForeground.value = ++foregroundCount
  // #endif
}

export function mayRemind(release: AppRelease) {
  const state = cache.value
  return release.versionCode === availableUpdate.value?.versionCode && state.ignored !== release.versionCode &&
    (state.snoozed !== release.versionCode || state.snoozedUntil <= Date.now())
}
export function dismissUpdate(release: AppRelease, ignore: boolean) {
  if (ignore) cache.value.ignored = release.versionCode
  else {
    cache.value.snoozed = release.versionCode
    cache.value.snoozedUntil = Date.now() + day
  }
  persist()
}
export type TransferResult = 'ok' | 'storage' | 'failed'
type Transfer = (url: string, size: number, sha256: string) => Promise<TransferResult>

function downloadPrefix(source: Source, tag: string) {
  return sources[source].base + '/releases/download/' + tag + '/'
}

function validPackage(meta: Record<string, unknown>): meta is Record<string, unknown> & { apk: string; sha256: string } {
  return typeof meta.apk === 'string' && /^[A-Za-z0-9_-][A-Za-z0-9._-]*\.apk$/.test(meta.apk) &&
    typeof meta.sha256 === 'string' && /^[a-f0-9]{64}$/i.test(meta.sha256)
}

export async function downloadUpdate(release: AppRelease, transfer: Transfer,
  progress: (source: Source) => void): Promise<TransferResult> {
  if (!stableTag(release.tag) || !validPackage({ ...release }) || !positiveInteger(release.size)) return 'failed'
  for (const source of priority) {
    progress(source)
    const url = downloadPrefix(source, release.tag) + release.apk
    try {
      const result = await transfer(url, release.size, release.sha256.toLowerCase())
      if (result === 'storage' || result === 'ok') return result
    } catch { /* Try the same verified artifact on the other host. */ }
  }
  return 'failed'
}

async function requestJson(source: Source, url: string): Promise<unknown> {
  const response = await uni.request({
    url, timeout: source === 'Gitee' ? 6000 : 12000, dataType: 'text', responseType: 'text',
    header: { Accept: url === sources.GitHub.latest ? 'application/vnd.github+json' : '*/*', 'User-Agent': 'Lakeside-Schedule-Android' }
  }).catch(() => { throw new Error('暂时无法连接更新服务，请稍后重试。') })
  if (response.statusCode === 403 || response.statusCode === 429) {
    const headers: Record<string, string> = {}
    for (const [key, value] of Object.entries(response.header || {})) headers[key.toLowerCase()] = String(value)
    if (response.statusCode === 429 || headers['retry-after'] || headers['x-ratelimit-remaining'] === '0' ||
        /rate limit/i.test(String(response.data))) {
      const seconds = Number(headers['retry-after'])
      const retryAfter = Number.isFinite(seconds) ? Date.now() + seconds * 1000 : Date.parse(headers['retry-after'])
      const reset = headers['x-ratelimit-remaining'] === '0' ? Number(headers['x-ratelimit-reset']) * 1000 : 0
      cache.value[sources[source].cooldown] = Math.max(Date.now() + 60_000, retryAfter || 0, reset || 0)
      throw new Error(limited)
    }
  }
  if (response.statusCode !== 200) throw new Error('暂时无法连接更新服务，请稍后重试。')
  try {
    return typeof response.data === 'string' ? JSON.parse(response.data.replace(/^\uFEFF/, '')) : response.data
  } catch { throw new Error(invalidRelease) }
}

async function readRelease(source: Source): Promise<AppRelease> {
  const release = await requestJson(source, sources[source].latest)
  const mirror = source === 'Gitee'
  if (!isRecord(release) || !(release.draft === false || (mirror && release.draft === undefined)) ||
      release.prerelease !== false || !stableTag(release.tag_name) || !Array.isArray(release.assets)) throw new Error(invalidRelease)
  const tag = release.tag_name
  const prefix = downloadPrefix(source, tag)
  const assets = release.assets.filter(isRecord)
  // Gitee omits the asset size, state and digest. Its manifest supplies the size.
  const uploaded = (name: string) => assets.find(asset => asset.name === name &&
    (asset.state === 'uploaded' || (mirror && asset.state === undefined)) &&
    asset.browser_download_url === prefix + name && (positiveInteger(asset.size) || (mirror && asset.size === undefined)))
  if (!uploaded('update.json')) throw new Error(invalidRelease)
  const meta = await requestJson(source, prefix + 'update.json')
  if (!isRecord(meta) || !positiveInteger(meta.versionCode) || meta.versionName !== tag.replace(/^v/, '') ||
      !validPackage(meta)) throw new Error(invalidRelease)
  const apk = uploaded(meta.apk)
  const size = apk?.size ?? meta.size
  if (!apk || !positiveInteger(size) || size > 268435456 || (meta.size !== undefined && size !== meta.size) ||
      (apk.digest && apk.digest !== 'sha256:' + meta.sha256.toLowerCase())) throw new Error(invalidRelease)
  return { tag, versionCode: meta.versionCode, versionName: meta.versionName, size, apk: meta.apk, sha256: meta.sha256,
    notes: typeof release.body === 'string' ? release.body.slice(0, 4000) : '' }
}

async function fetchRelease(): Promise<AppRelease> {
  let failure = new Error(limited)
  for (const source of priority) {
    const key = sources[source].cooldown
    if (cache.value[key] > Date.now()) continue
    try {
      const release = await readRelease(source)
      if (source === 'Gitee' && release.versionCode < Math.max(installedCode.value, cache.value.release?.versionCode || 0)) {
        throw new Error(invalidRelease)
      }
      cache.value[key] = 0
      return release
    } catch (error) {
      if (error instanceof Error) failure = error
    }
  }
  throw failure
}

function knownResult(): CheckResult {
  return availableUpdate.value ? { kind: 'available', release: availableUpdate.value } : { kind: 'current' }
}
async function refresh(manual: boolean): Promise<CheckResult> {
  try {
    const network = await uni.getNetworkType().catch(() => null)
    if (network?.networkType === 'none') return { kind: 'error', message: '当前没有网络，连接后再试。' }
    const online = !!network?.networkType && network.networkType !== 'unknown'
    if (!online && !manual) return { kind: 'error', message: '暂时无法确认网络状态，请稍后再试。' }
    const startedDay = localDay()
    if (online) {
      // Reserve the day before the request so a timeout or an app restart cannot repeat it.
      cache.value.attemptDay = startedDay
      cache.value.checkedFor = 0
      persist()
    }
    cache.value.release = await fetchRelease()
    cache.value.attemptDay = startedDay
    cache.value.checkedFor = installedCode.value
    persist()
    return knownResult()
  } catch (error) {
    persist()
    return { kind: 'error', message: error instanceof Error ? error.message : '无法连接更新服务，请检查网络后重试。' }
  }
}
export function checkUpdate(manual: boolean): Promise<CheckResult> {
  if (inFlight) return inFlight
  if (!androidUpdates.value || !installedCode.value) return Promise.resolve({ kind: 'error', message: '无法读取已安装版本，请重新打开应用。' })
  const now = Date.now()
  const state = cache.value
  if (state.rateLimitUntil > now && state.giteeLimitUntil > now) return Promise.resolve({ kind: 'error', message: limited })
  if (!manual && state.attemptDay === localDay(new Date(now))) {
    return Promise.resolve(state.checkedFor === installedCode.value ? knownResult() : { kind: 'skipped' })
  }
  checkingUpdate.value = true
  inFlight = refresh(manual).finally(() => { inFlight = undefined; checkingUpdate.value = false })
  return inFlight
}
