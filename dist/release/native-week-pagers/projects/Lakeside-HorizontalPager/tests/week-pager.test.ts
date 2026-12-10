import { afterEach, expect, it, vi } from 'vitest'
import { bindWeekPager } from '../src/components/week-pager'

afterEach(() => vi.unstubAllGlobals())

// Deliver several real-time-stamped input samples before the next paint,
// as happens when the WebView delivers a burst or coalesces movement.
function fixture() {
  const strip = { children: Array(8), style: { transform: '' } }
  const viewport = Object.assign(new EventTarget(), {
    style: {}, scrollLeft: 0, querySelector: () => strip, setPointerCapture() {},
    getBoundingClientRect: () => ({ width: 400 })
  })
  const root = { dataset: {}, querySelector: (s: string) => s === '.week-pager' ? viewport : null }
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  vi.stubGlobal('requestAnimationFrame', () => 1)
  vi.stubGlobal('cancelAnimationFrame', () => {})
  vi.stubGlobal('getComputedStyle', () => ({ transform: strip.style.transform || 'none' }))
  vi.stubGlobal('DOMMatrixReadOnly', class {
    m41: number
    constructor(transform: string) { this.m41 = Number(transform.match(/\(([-.\d]+)px/)![1]) }
  })
  const notify = vi.fn()
  const pager = bindWeekPager(root, notify)
  pager.position({ week: 3, revision: 0, smooth: false, quiet: true })
  function touch(type: string, x: number, time: number, y = 100) {
    const e = Object.assign(new Event('pointer' + type), {
      pointerType: 'touch', isPrimary: true, pointerId: 1, clientX: x, clientY: y
    })
    Object.defineProperty(e, 'timeStamp', { value: time })
    viewport.dispatchEvent(e)
  }
  return { touch, strip, notify, pager }
}

it('tracks every delivered position on a rapid second drag, including a reversal before paint', () => {
  const { touch, strip, pager } = fixture()
  touch('down', 300, 0)
  touch('move', 70, 40)
  touch('up', 70, 42)
  touch('down', 100, 80)
  for (const [x, time] of [[130, 92], [200, 101], [170, 110]]) {
    touch('move', x, time)
    expect(strip.style.transform).toBe(`translate3d(${x - 100}px,0,0)`)
  }
  pager.destroy()
})

it('accepts a short flick with a duplicate final sample but returns after a hold or cancellation', () => {
  const { touch, notify, pager } = fixture()
  for (const [start, end, type, expected] of [
    [0, 43, 'up', 4], [100, 300, 'up', 4], [400, 443, 'cancel', 4]
  ] as const) {
    touch('down', 250, start)
    touch('move', 205, start + 30)
    touch('move', 205, start + 40)
    touch(type, 205, end)
    expect(notify.mock.lastCall?.[0].week).toBe(expected)
  }
  pager.destroy()
})

it('keeps a sparse flick when only its last coordinate falls inside the lift-off window', () => {
  const { touch, notify, pager } = fixture()
  touch('down', 245, 0)
  touch('move', 177, 60)
  touch('move', 108, 128)
  touch('up', 108, 175)
  expect(notify.mock.lastCall?.[0].week).toBe(4)
  pager.destroy()
})

it('recognizes horizontal travel delivered on up while ignoring taps, vertical pans and cancellation', () => {
  const { touch, notify, pager } = fixture()
  for (const [x, y, type] of [[247, 101, 'up'], [202, 220, 'up'], [180, 100, 'cancel']] as const) {
    touch('down', 250, 0)
    touch(type, x, 85, y)
    expect(notify.mock.lastCall?.[0].week).toBe(3)
  }
  touch('down', 250, 100)
  touch('up', 180, 185)
  expect(notify.mock.lastCall?.[0].week).toBe(4)
  pager.destroy()
})
