import { describe, expect, it } from 'vitest'
import { weekJumpPages } from '../src/components/native-week-jump'

describe('native programmatic week jumps', () => {
  it('prepares the exact short route in either direction', () => {
    expect(weekJumpPages(4, 5, false)).toEqual([4, 5])
    expect(weekJumpPages(4, 1, false)).toEqual([4, 1, 2, 3])
  })
  it('keeps a bounded approach for a distant target including dates before the semester', () => {
    expect(weekJumpPages(1, 20, false)).toEqual([1, 20, 19, 18, 17])
    expect(weekJumpPages(2000, -9, false)).toEqual([2000, -9, -8, -7, -6])
  })
  it('skips animation preparation for reduced motion and no movement', () => {
    expect(weekJumpPages(4, 18, true)).toEqual([])
    expect(weekJumpPages(6, 6, false)).toEqual([])
  })
})
