import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createZfExtractionScript,
  clearZfImportHandoff,
  readZfImportHandoff,
  zfImportHandoffAvailable,
} from '../src/import/zf-extraction'
import { createZfImportSession, type ZfImportSessionHost } from '../src/import/zf-import-session'
import { ZF_IMPORT_HANDOFF_KEY, ZF_IMPORT_KIND, ZF_IMPORT_VERSION } from '../src/import/zf'

const fixture = JSON.parse(readFileSync(new URL('./fixtures/zf-sample.sanitized.json', import.meta.url), 'utf8')) as {
  term: { xnm: string; xqm: string; zs: string; totalWeeks: string; weekStart: string; weekEnd: string; campus: string }
  rows: unknown[]
}

const PC_URL = 'http://jw.fzfu.edu.cn/jwglxt/kbcx/xskbcx_cxXskbcxIndex.html?gnmkdm=N253508&layout=default'
const LOGIN_URL = 'http://jw.fzfu.edu.cn/jwglxt/xtgl/login_slogin.html'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
  vi.clearAllMocks()
})

describe('正方页面提取脚本', () => {
  it('替换全部占位符并保持合法 JavaScript', () => {
    const script = createZfExtractionScript()
    expect(script).toContain(ZF_IMPORT_HANDOFF_KEY)
    expect(script).toContain(ZF_IMPORT_KIND)
    expect(script).toContain('/jwglxt/kbcx/xskbcxMobile_cxTimeTableIndex.html?gnmkdm=Y253511&layout=default')
    expect(script).toContain('/jwglxt/kbcx/xskbcx_cxXsgrkb.html?gnmkdm=N253508&layout=default')
    expect(script).not.toContain('__LAKESIDE_ZF_')
    expect(() => new Function(script)).not.toThrow()
  })

  it('只通过独立 handoff 键读写，不碰 UCAS 键', () => {
    const data = new Map<string, string>()
    vi.stubGlobal('plus', {
      storage: {
        getItem: (key: string) => data.get(key) ?? null,
        removeItem: (key: string) => { data.delete(key) },
      },
    })
    expect(zfImportHandoffAvailable()).toBe(true)
    data.set(ZF_IMPORT_HANDOFF_KEY, JSON.stringify({ status: 'progress' }))
    expect(readZfImportHandoff()).toEqual({ status: 'progress' })
    clearZfImportHandoff()
    expect(data.has(ZF_IMPORT_HANDOFF_KEY)).toBe(false)
    expect(data.has('__lakeside_ucas_import_v1__')).toBe(false)
  })
})

function host(overrides: Partial<ZfImportSessionHost> = {}) {
  let packet: unknown
  const webview = { getURL: () => PC_URL, evalJS: vi.fn() }
  const hostValue: ZfImportSessionHost & { setPacket: (value: unknown) => void } = {
    getWebview: () => webview,
    isZfPage: () => true,
    setReading: vi.fn(),
    setProgress: vi.fn(),
    setStatus: vi.fn(),
    setError: vi.fn(),
    clearHandoff: vi.fn(),
    readHandoff: () => packet,
    handoffAvailable: () => true,
    onResult: vi.fn(),
    setPacket: value => { packet = value },
    ...overrides,
  }
  return hostValue
}

describe('正方导入会话', () => {
  it('拒绝登录页，不注入脚本', () => {
    const evalJS = vi.fn()
    const h = host({
      getWebview: () => ({ getURL: () => LOGIN_URL, evalJS }),
      isZfPage: url => !/login_slogin/.test(url),
    })
    createZfImportSession(h).start()
    expect(evalJS).not.toHaveBeenCalled()
    expect(h.setError).toHaveBeenCalledWith(expect.stringContaining('请先登录'))
  })

  it('读取完成包后校验并回调课表', () => {
    vi.useFakeTimers()
    const h = host()
    const webview = h.getWebview() as { evalJS: ReturnType<typeof vi.fn> }
    const session = createZfImportSession(h)
    session.start()
    expect(h.setReading).toHaveBeenCalledWith(true)
    expect(webview.evalJS).toHaveBeenCalledWith(expect.stringContaining('__lakeside_zf_reader__'))
    expect(h.setStatus).toHaveBeenCalledWith('正在读取学期参数…')

    h.setPacket({ kind: ZF_IMPORT_KIND, version: ZF_IMPORT_VERSION, status: 'complete', term: fixture.term, rows: fixture.rows })
    vi.advanceTimersByTime(300)
    expect(h.clearHandoff).toHaveBeenCalled()
    expect(h.onResult).not.toHaveBeenCalled()
    vi.advanceTimersByTime(700)
    expect(h.onResult).toHaveBeenCalledTimes(1)
    const result = (h.onResult as ReturnType<typeof vi.fn>).mock.calls[0][0]
    expect(result.courses).toHaveLength(10)
    expect(result.courses[0].meetings.length).toBeGreaterThan(0)
    expect(h.setReading).toHaveBeenLastCalledWith(false)
  })

  it('透传进度并从错误包恢复', () => {
    vi.useFakeTimers()
    const h = host()
    const session = createZfImportSession(h)
    session.start()
    h.setPacket({ kind: ZF_IMPORT_KIND, version: ZF_IMPORT_VERSION, status: 'progress', message: '正在读取整学期课表…' })
    vi.advanceTimersByTime(300)
    expect(h.setStatus).toHaveBeenLastCalledWith('正在读取整学期课表…')

    h.setPacket({ kind: ZF_IMPORT_KIND, version: ZF_IMPORT_VERSION, status: 'error', message: '登录已失效，请先在教务页面完成登录。' })
    vi.advanceTimersByTime(300)
    expect(h.setError).toHaveBeenCalledWith('登录已失效，请先在教务页面完成登录。')
    expect(h.setReading).toHaveBeenLastCalledWith(false)
  })

  it('忽略其他来源的 handoff 包', () => {
    vi.useFakeTimers()
    const h = host()
    createZfImportSession(h).start()
    h.setPacket({ kind: 'lakeside-ucas-import', version: 1, status: 'complete', courses: [] })
    vi.advanceTimersByTime(300)
    expect(h.clearHandoff).toHaveBeenCalledTimes(1)
    expect(h.onResult).not.toHaveBeenCalled()
  })

  it('页面重新加载后再次注入，但取消后不再响应', () => {
    vi.useFakeTimers()
    const first = { getURL: () => PC_URL, evalJS: vi.fn() }
    const second = { getURL: () => PC_URL, evalJS: vi.fn() }
    let current = first
    const h = host({ getWebview: () => current })
    const session = createZfImportSession(h)
    session.start()
    current = second
    session.handleLoaded(second)
    expect(second.evalJS).toHaveBeenCalled()
    session.cancel()
    h.setPacket({ kind: ZF_IMPORT_KIND, version: ZF_IMPORT_VERSION, status: 'complete', term: fixture.term, rows: fixture.rows })
    vi.advanceTimersByTime(1000)
    expect(h.onResult).not.toHaveBeenCalled()
  })

  it('180 秒没有完整包时超时并恢复界面', () => {
    vi.useFakeTimers()
    const h = host()
    createZfImportSession(h).start()
    vi.advanceTimersByTime(180000)
    expect(h.setError).toHaveBeenCalledWith('正方课表读取超时，请确认已登录且课表页可正常打开后重试。')
    expect(h.setReading).toHaveBeenLastCalledWith(false)
  })
})
