import type { UcasProgressOverlayState } from './ucas'
import { validateZfImportPayload, ZF_IMPORT_KIND, type ValidatedZfImport } from './zf'
import { createZfExtractionScript } from './zf-extraction'

export interface ZfImportWebview {
  getURL?: () => string
  evalJS?: (script: string) => void
  loadURL?: (url: string) => void
}

export interface ZfImportSessionHost {
  getWebview(): ZfImportWebview | null
  isZfPage(url: string): boolean
  setReading(reading: boolean): void
  setProgress(progress: UcasProgressOverlayState): void
  setStatus(status: string): void
  setError(message: string): void
  clearHandoff(): void
  readHandoff(): unknown
  handoffAvailable(): boolean
  onResult(result: ValidatedZfImport): void
}

function message(value: unknown, fallback: string): string {
  return typeof value === 'string'
    ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 180) || fallback
    : fallback
}

function urlOf(webview: ZfImportWebview | null): string {
  try { return String(webview?.getURL?.() || '') } catch { return '' }
}

function sourceHost(url: string): string {
  try { return new URL(url).host } catch { return '未获取到网页地址' }
}

/**
 * One authenticated read: the page fetches the mobile timetable parameters and
 * the full-term PC API, then returns a small typed packet. No multi-page detail
 * crawl is needed, so the session stays a simple poll-and-validate loop.
 */
export class ZfImportSession {
  private phase: 'zf' | null = null
  private active = false
  private generation = 0
  private pollTimer: ReturnType<typeof setInterval> | undefined
  private timeoutTimer: ReturnType<typeof setTimeout> | undefined
  private completionTimer: ReturnType<typeof setTimeout> | undefined
  private activeWebview: ZfImportWebview | null = null
  private progress: UcasProgressOverlayState = { value: 0, phase: 'starting', label: '准备开始读取' }

  constructor(private readonly host: ZfImportSessionHost) {}

  get currentPhase(): 'zf' | null { return this.phase }
  get isReading(): boolean { return this.active }
  get hasActiveDetail(): boolean { return false }

  private setProgress(value: number, phase: UcasProgressOverlayState['phase'], label: string, allowReset = false): void {
    const next = Math.max(0, Math.min(100, Math.round(value)))
    const resolved = allowReset ? next : Math.max(this.progress.value, next)
    this.progress = { value: resolved, phase, label }
    this.host.setProgress(this.progress)
  }

  start(): void {
    if (this.active) return
    if (!this.host.handoffAvailable()) return this.fail('原生读取桥尚未就绪。请关闭页面后重新打开；若仍出现，请用 HBuilderX 真机运行。')
    const webview = this.host.getWebview(), url = urlOf(webview)
    if (!webview || (!webview.evalJS && !webview.loadURL)) return this.fail('学校网页仍在启动，请稍候几秒后再试。')
    if (!this.host.isZfPage(url)) {
      return this.fail(`当前识别页面：${sourceHost(url)}。请先登录正方教务，并打开“个人课表查询”或移动端课表。`)
    }

    this.cancelTimers()
    this.activeWebview = webview
    this.host.clearHandoff()
    this.host.setError('')
    this.active = true
    this.generation += 1
    this.progress = { value: 0, phase: 'starting', label: '准备开始读取' }
    this.host.setReading(true)
    this.setProgress(6, 'starting', '正在连接正方教务', true)
    this.host.setStatus('正在读取学期参数…')
    this.bindPolling()
    this.inject(webview)
  }

  cancel(): void {
    this.active = false
    this.generation += 1
    this.cancelTimers()
    this.activeWebview = null
    this.phase = null
    this.host.setReading(false)
    this.host.setProgress({ value: 0, phase: 'starting', label: '准备开始读取' })
    this.host.clearHandoff()
  }

  handleLoaded(webview: ZfImportWebview): void {
    if (!this.active) return
    if (this.activeWebview && webview !== this.activeWebview) {
      if (!this.host.isZfPage(urlOf(webview))) return
      this.activeWebview = webview
    } else if (!this.activeWebview) {
      this.activeWebview = webview
    }
    this.inject(webview)
  }

  handleWebError(): void {
    if (this.active) this.fail('正方教务页面加载失败，请检查网络后重新打开。')
  }

  private inject(webview: ZfImportWebview | null): void {
    if (!webview || !this.active) return
    if (!webview.evalJS) return this.fail('学校网页读取接口尚未就绪，请稍候后重试。')
    try { webview.evalJS(createZfExtractionScript()) } catch { return this.fail('无法启动教务页面读取，请返回后重试。') }
    this.refreshTimeout()
  }

  private bindPolling(): void {
    this.phase = 'zf'
    this.pollTimer = setInterval(() => this.readPacket(), 280)
  }

  private refreshTimeout(): void {
    if (this.timeoutTimer) clearTimeout(this.timeoutTimer)
    const generation = this.generation
    this.timeoutTimer = setTimeout(() => {
      if (!this.active || generation !== this.generation) return
      this.fail('正方课表读取超时，请确认已登录且课表页可正常打开后重试。')
    }, 180000)
  }

  private readPacket(): void {
    const raw = this.host.readHandoff()
    if (!raw || typeof raw !== 'object') return
    const packet = raw as Record<string, unknown>
    if (packet.kind !== ZF_IMPORT_KIND) return
    this.host.clearHandoff()
    if (packet.status === 'progress') {
      const label = message(packet.message, '正在读取课表…')
      this.host.setStatus(label)
      this.refreshTimeout()
      this.setProgress(Math.min(78, this.progress.value + 12), this.progress.value < 30 ? 'metadata' : 'personal', label)
      return
    }
    if (packet.status === 'error') return this.fail(message(packet.message, '正方课表读取失败，请返回课表页后重试。'))
    if (packet.status !== 'complete') return
    const validation = validateZfImportPayload(packet)
    if (!validation.ok) return this.fail(validation.message)
    this.finish(validation.value)
  }

  private finish(result: ValidatedZfImport): void {
    this.active = false
    this.generation += 1
    this.cancelTimers()
    this.phase = null
    this.setProgress(100, 'complete', '课表读取完成', true)
    this.host.setStatus('读取完成')
    this.host.clearHandoff()
    const generation = this.generation
    this.completionTimer = setTimeout(() => {
      this.completionTimer = undefined
      if (generation !== this.generation) return
      this.host.setReading(false)
      this.host.onResult(result)
      this.activeWebview = null
    }, 700)
  }

  private fail(error: string): void {
    this.active = false
    this.generation += 1
    this.cancelTimers()
    this.activeWebview = null
    this.phase = null
    this.host.setReading(false)
    this.host.setProgress({ value: 0, phase: 'starting', label: '读取未完成' })
    this.host.clearHandoff()
    this.host.setError(error)
  }

  private cancelTimers(): void {
    if (this.pollTimer) clearInterval(this.pollTimer)
    if (this.timeoutTimer) clearTimeout(this.timeoutTimer)
    if (this.completionTimer) clearTimeout(this.completionTimer)
    this.pollTimer = undefined
    this.timeoutTimer = undefined
    this.completionTimer = undefined
  }
}

export function createZfImportSession(host: ZfImportSessionHost): ZfImportSession {
  return new ZfImportSession(host)
}
