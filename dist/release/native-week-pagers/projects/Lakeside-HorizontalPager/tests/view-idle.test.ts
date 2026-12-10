import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { whenViewIdle } from '../src/components/view-idle'

describe('preparing hidden views', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())
  function fixture() {
    const doc = Object.assign(new EventTarget(), {
      defaultView: { setTimeout, clearTimeout, performance: { now: Date.now } },
      querySelector: vi.fn().mockReturnValue(null), hidden: false
    })
    const work = vi.fn()
    const cancel = whenViewIdle({ ownerDocument: doc, isConnected: true }, 100, work)
    const touch = (type: string, count: number) =>
      doc.dispatchEvent(Object.assign(new Event(type), { touches: Array(count) }))
    return { doc, work, cancel, touch }
  }
  it('yields through a held finger and the compositor release that follows it', () => {
    const { doc, work, touch } = fixture()
    touch('touchstart', 1)
    vi.advanceTimersByTime(600)
    expect(work).not.toHaveBeenCalled()
    touch('touchend', 0)
    doc.querySelector.mockReturnValue({})
    vi.advanceTimersByTime(200)
    expect(work).not.toHaveBeenCalled()
    doc.querySelector.mockReturnValue(null)
    vi.advanceTimersByTime(40)
    expect(work).toHaveBeenCalledTimes(1)
  })
  it('drops a pending request when the route changes', () => {
    const { cancel, work } = fixture()
    cancel()
    vi.advanceTimersByTime(1000)
    expect(work).not.toHaveBeenCalled()
  })
})
