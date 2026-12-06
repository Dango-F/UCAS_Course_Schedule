import vm from 'node:vm'
import { describe, expect, it, vi } from 'vitest'
import { createZfExtractionScript } from '../src/import/zf-extraction'

const INDEX_HTML = `
<html><body>
<input id="xnm_hide" value="2026">
<input id="xqm_hide" value="3">
<input id="zs_hide" value="15">
<input id="zccd" value="20">
<div>第15周 2026-12-07/2026-12-13</div>
</body></html>`

const LOGIN_HTML = '<html><body><input id="yhm" name="yhm"><input id="mm" type="password"></body></html>'

interface Packet {
  kind: string
  version: number
  status: string
  message?: string
  source?: string
  rows?: Array<Record<string, string>>
  term?: Record<string, string>
  warnings?: string[]
  failures?: string[]
}

function jsonResponse(value: unknown) {
  return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(JSON.stringify(value)) })
}

function runScript(fetchImpl: (url: string, options?: { body?: string }) => Promise<{ ok: boolean; status: number; text: () => Promise<string> }>) {
  const packets: Packet[] = []
  const context = {
    window: {
      plus: {
        storage: {
          setItem: (_key: string, value: string) => { packets.push(JSON.parse(value) as Packet) },
        },
      },
    },
    document: {
      addEventListener: () => {},
      getElementById: () => null,
    },
    location: { pathname: '/jwglxt/kbcx/xskbcx_cxXskbcxIndex.html' },
    fetch: vi.fn(fetchImpl),
    setTimeout,
    clearTimeout,
    Promise,
    console,
  }
  vm.runInNewContext(createZfExtractionScript(), context)
  return packets
}

function waitForPackets(packets: Packet[], count = 1, timeout = 500): Promise<void> {
  const started = Date.now()
  return new Promise((resolve, reject) => {
    const timer = setInterval(() => {
      if (packets.length >= count) { clearInterval(timer); resolve(); return }
      if (Date.now() - started > timeout) { clearInterval(timer); reject(new Error('timeout waiting for packets')) }
    }, 10)
  })
}

describe('正方页面内提取脚本（真实执行）', () => {
  it('整学期接口成功时直接返回 pc 结果，不再逐周请求', async () => {
    const calls: string[] = []
    const packets = runScript((url) => {
      calls.push(url)
      if (url.includes('cxTimeTableIndex')) return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(INDEX_HTML) })
      if (url.includes('cxXsgrkb.html')) return jsonResponse({
        kbList: [
          { kcmc: '计算机视觉', kch: 'CS01', xm: '教师A', xqj: '1', xqjmc: '星期一', jcs: '1-2', zcd: '1-16周', cdmc: '教5209', xqmc: '长乐校区' },
          { kcmc: '自然语言处理', kch: 'CS02', xm: '教师B', xqj: '3', xqjmc: '星期三', jcs: '5-6', zcd: '2-16周(双)', cdmc: '教5210', xqmc: '长乐校区' },
        ],
      })
      throw new Error('unexpected request ' + url)
    })
    await waitForPackets(packets, 3)
    const complete = packets.find(packet => packet.status === 'complete')!
    expect(complete.source).toBe('pc')
    expect(complete.rows).toHaveLength(2)
    expect(complete.term).toMatchObject({ xnm: '2026', xqm: '3', zs: '15', totalWeeks: '20', weekStart: '2026-12-07', weekEnd: '2026-12-13' })
    expect(calls.filter(url => url.includes('cxXsgrkb'))).toHaveLength(1)
  })

  it('整学期接口失败时按周回退，合并 20 周结果并给出说明', async () => {
    const calls: string[] = []
    const packets = runScript((url, options) => {
      calls.push(url)
      if (url.includes('cxTimeTableIndex')) return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(INDEX_HTML) })
      if (url.includes('xskbcx_cxXsgrkb.html')) return Promise.resolve({ ok: false, status: 500, text: () => Promise.resolve('') })
      if (url.includes('xskbcxMobile_cxXsgrkb.html')) {
        const week = Number(new URLSearchParams(options?.body || '').get('zs'))
        return jsonResponse({
          kbList: [{
            kcmc: '课程' + week, kch: 'K' + week, xm: '教师', xqj: '1', xqjmc: '星期一',
            jcs: '1-2', zcd: '第' + week + '周', cdmc: '教1-' + week, xqmc: '长乐校区',
          }],
        })
      }
      throw new Error('unexpected request ' + url)
    })
    await waitForPackets(packets, 4, 2000)
    const complete = packets.find(packet => packet.status === 'complete')!
    expect(complete.source).toBe('mobile-weeks')
    expect(complete.rows).toHaveLength(20)
    expect(complete.warnings?.[0]).toContain('逐周读取')
    expect(complete.failures).toEqual([])
    expect(calls.filter(url => url.includes('xskbcxMobile_cxXsgrkb.html'))).toHaveLength(20)
  })

  it('课表页被重定向到登录表单时返回可读错误', async () => {
    const packets = runScript((url) => {
      if (url.includes('cxTimeTableIndex')) return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(LOGIN_HTML) })
      throw new Error('should not request timetable data')
    })
    await waitForPackets(packets, 2)
    const error = packets.find(packet => packet.status === 'error')!
    expect(error.message).toContain('登录已失效')
  })
})
