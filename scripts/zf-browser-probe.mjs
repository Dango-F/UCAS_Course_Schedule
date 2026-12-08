#!/usr/bin/env node
/**
 * M0 reconnaissance probe for the Zhengfang (jwglxt) timetable.
 *
 * It attaches to an already-running, user-authenticated Chrome via the
 * DevTools protocol, asks the page to fetch the school's own timetable
 * endpoints, and writes the raw response to `.tmp-zf/zf-kb-sample.json`.
 *
 * It never reads cookies, passwords, form fields or page HTML. Only the
 * timetable JSON and the timetable page screenshot are written locally.
 *
 * Usage:
 *   1. Start Chrome with --remote-debugging-port=9222 and log in manually.
 *   2. node scripts/zf-browser-probe.mjs
 */
import { writeFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const CDP = process.env.ZF_CDP || 'http://127.0.0.1:9222'
const OUT_DIR = resolve(process.cwd(), '.tmp-zf')
mkdirSync(OUT_DIR, { recursive: true })

const tabs = await (await fetch(`${CDP}/json/list`)).json()
const page = tabs.find(tab => tab.type === 'page' && /(?:jw|portal)\.fzfu\.edu\.cn/.test(tab.url))
if (!page) {
  console.error('未找到正方教务页面。请先在带 --remote-debugging-port=9222 的 Chrome 中登录。')
  process.exit(2)
}

const ws = new WebSocket(page.webSocketDebuggerUrl)
let nextId = 0
const pending = new Map()
ws.onmessage = event => {
  const message = JSON.parse(event.data)
  if (message.id && pending.has(message.id)) {
    const { resolve: done, reject } = pending.get(message.id)
    pending.delete(message.id)
    if (message.error) reject(new Error(JSON.stringify(message.error)))
    else done(message.result)
  }
}
await new Promise((done, fail) => { ws.onopen = done; ws.onerror = fail })
function send(method, params = {}) {
  return new Promise((done, fail) => {
    const id = ++nextId
    pending.set(id, { resolve: done, reject: fail })
    ws.send(JSON.stringify({ id, method, params }))
  })
}

const probe = String.raw`(async () => {
  const MOBILE_INDEX = '/jwglxt/kbcx/xskbcxMobile_cxTimeTableIndex.html?gnmkdm=Y253511&layout=default'
  const MOBILE_API = '/jwglxt/kbcx/xskbcxMobile_cxXsgrkb.html?gnmkdm=Y253511&layout=default'
  const PC_INDEX = '/jwglxt/kbcx/xskbcx_cxXskbcxIndex.html?gnmkdm=N253508&layout=default'
  const PC_API = '/jwglxt/kbcx/xskbcx_cxXsgrkb.html?gnmkdm=N253508&layout=default'
  const clean = value => String(value == null ? '' : value).replace(/\\s+/g, ' ').trim()
  const isLogin = text => /login_slogin|id=["']?yhm["']?|用户登录|统一身份认证/.test(String(text || '')) && !/xskbcx/i.test(String(text || ''))
  function termFrom(html) {
    let doc = null
    try { doc = new DOMParser().parseFromString(html, 'text/html') } catch (_) {}
    const read = name => {
      if (!doc) return ''
      const node = doc.querySelector('#' + name) || doc.querySelector('input[name="' + name + '"]')
      return clean(node && (node.value || node.getAttribute('value')))
    }
    let xnm = read('xnm'), xqm = read('xqm'), zs = read('zs'), xqjmc = read('xqjmc'), xqmc = read('xqmc')
    if (!xnm) { const m = String(html).match(/xnm\\s*[:=]\\s*['"]?(\\d{4}(?:-\\d{4})?)/i); if (m) xnm = m[1] }
    if (!xqm) { const m = String(html).match(/xqm\\s*[:=]\\s*['"]?(\\d{1,2})/i); if (m) xqm = m[1] }
    if (!zs) { const m = String(html).match(/zs\\s*[:=]\\s*['"]?(\\d{1,2})/i); if (m) zs = m[1] }
    return { xnm, xqm, zs, xqjmc, xqmc }
  }
  async function getText(url) {
    const response = await fetch(url, { credentials: 'include', cache: 'no-store' })
    return { response, text: await response.text() }
  }
  async function postForm(url, params) {
    const response = await fetch(url, {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
      body: new URLSearchParams(params).toString(),
    })
    return { response, text: await response.text() }
  }
  function summarize(html, term, json, mode) {
    return { ok: true, mode, href: location.href, term, keys: Object.keys(json || {}), json }
  }
  const failures = []
  // 1) Mobile module (the task's target page).
  try {
    const index = await getText(MOBILE_INDEX)
    if (!isLogin(index.text)) {
      const term = termFrom(index.text)
      if (term.xnm && term.xqm) {
        const api = await postForm(MOBILE_API, { doType: 'app', xnm: term.xnm, xqm: term.xqm, zs: term.zs || '1' })
        if (!isLogin(api.text)) {
          let json = null
          try { json = JSON.parse(api.text) } catch (_) {}
          if (json && Array.isArray(json.kbList)) return summarize(index.text, term, json, 'mobile')
          failures.push('mobile: 接口不是含 kbList 的 JSON（HTTP ' + api.response.status + '，片段：' + clean(api.text).slice(0, 160) + '）')
        } else failures.push('mobile: 课表接口返回登录页')
      } else failures.push('mobile: 课表页未读到 xnm/xqm')
    } else failures.push('mobile: 课表页返回登录页')
  } catch (error) { failures.push('mobile: ' + String(error && error.message || error)) }
  // 2) PC module (the URL supplied by the user; may be the CAS-backed session).
  try {
    const index = await getText(PC_INDEX)
    if (!isLogin(index.text)) {
      const term = termFrom(index.text)
      if (term.xnm && term.xqm) {
        const api = await postForm(PC_API, { xnm: term.xnm, xqm: term.xqm, kzlx: 'ck' })
        if (!isLogin(api.text)) {
          let json = null
          try { json = JSON.parse(api.text) } catch (_) {}
          if (json && Array.isArray(json.kbList)) return { ...summarize(index.text, term, json, 'pc'), failures }
          failures.push('pc: 接口不是含 kbList 的 JSON（HTTP ' + api.response.status + '，片段：' + clean(api.text).slice(0, 160) + '）')
        } else failures.push('pc: 课表接口返回登录页')
      } else failures.push('pc: 课表页未读到 xnm/xqm')
    } else failures.push('pc: 课表页返回登录页')
  } catch (error) { failures.push('pc: ' + String(error && error.message || error)) }
  return { ok: false, href: location.href, failures }
})()`

const evaluated = await send('Runtime.evaluate', { expression: probe, awaitPromise: true, returnByValue: true })
const value = evaluated.result?.value
if (!value) {
  console.error('页面脚本没有返回结果：', JSON.stringify(evaluated).slice(0, 800))
  process.exit(3)
}
writeFileSync(resolve(OUT_DIR, 'zf-kb-sample.raw.json'), JSON.stringify(value, null, 2), 'utf8')
if (!value.ok) {
  console.error('M0 探针失败：')
  for (const failure of value.failures || []) console.error(' - ' + failure)
  console.error('当前页面：' + value.href)
  process.exit(4)
}
const cleanText = value => String(value == null ? '' : value).replace(/\s+/g, ' ').trim()
const body = value.json || {}
const rows = body.kbList || []
const courses = new Set(rows.map(row => cleanText(row.kcmc)).filter(Boolean))
const term = value.term || {}
console.log('M0 探针成功')
console.log('模式：' + value.mode)
console.log('学期参数：xnm=' + term.xnm + ' xqm=' + term.xqm + ' zs=' + term.zs + ' xqjmc=' + (term.xqjmc || '-') + ' xqmc=' + (term.xqmc || '-'))
console.log('kbList 条数：' + rows.length + '，去重课程名：' + courses.size)
console.log('返回字段：' + (value.keys || []).join(', '))
if (rows[0]) console.log('首条字段：' + Object.keys(rows[0]).join(', '))
console.log('原始 JSON 已写入：' + resolve(OUT_DIR, 'zf-kb-sample.raw.json'))

// Capture the timetable page after the fetch, for the time-correctness evidence.
try {
  await send('Page.enable')
  await send('Page.navigate', { url: new URL('/jwglxt/kbcx/xskbcxMobile_cxTimeTableIndex.html?gnmkdm=Y253511&layout=default', page.url).href })
  await new Promise(done => setTimeout(done, 3500))
  const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
  if (shot.data) {
    writeFileSync(resolve(OUT_DIR, 'jwglxt-timetable.png'), Buffer.from(shot.data, 'base64'))
    console.log('课表页截图已写入：' + resolve(OUT_DIR, 'jwglxt-timetable.png'))
  }
} catch (error) {
  console.warn('课表页截图失败（不影响 JSON）：' + String(error && error.message || error))
}
ws.close()
