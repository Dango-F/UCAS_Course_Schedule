import { describe, expect, it, vi } from 'vitest'
import { liveNotificationName, parseReminderState } from '../src/services/course-reminders'

vi.mock('@/uni_modules/lakeside-widget', () => ({}))

const status = { before: true, live: true, allowed: true, minutes: 30 }
const parse = (fields: object) => parseReminderState(JSON.stringify({ ...status, ...fields }))

describe('课程提醒设置', () => {
  it('旧设置沿用提前时间，锁屏详情默认开启并保留明确的关闭选择', () => {
    expect(parse({})).toMatchObject({ countdownMinutes: 10, pinBefore: true, lockDetails: true,
      liveStartMinutes: 10, liveEndMinutes: 10 })
    expect(parse({ lockDetails: false })?.lockDetails).toBe(false)
    expect(parse({ minutes: 5 })).toMatchObject({ minutes: 5, countdownMinutes: 5 })
  })
  it('上课后与下课前各自设置，支持全程和关闭，且不受课前通知时间限制', () => {
    for (const [liveStartMinutes, liveEndMinutes] of [[10, 5], [0, 60], [60, 0], [-1, 5], [0, 0]]) {
      expect(parse({ minutes: 1, liveStartMinutes, liveEndMinutes })).toMatchObject({ liveStartMinutes, liveEndMinutes })
    }
    for (const bad of [-2, 1.5, 61, '5']) {
      expect(parse({ liveStartMinutes: bad })).toBeNull()
      expect(parse({ liveEndMinutes: bad })).toBeNull()
    }
    expect(parse({ liveEndMinutes: -1 })).toBeNull()
  })
  it('允许逐分钟调整和单独关闭倒计时', () => {
    for (let minutes = 1; minutes <= 60; minutes++) {
      expect(parse({ minutes, countdownMinutes: 20 })?.countdownMinutes).toBe(Math.min(minutes, 20))
    }
    expect(parse({ countdownMinutes: 0, pinBefore: false, lockDetails: true }))
      .toMatchObject({ countdownMinutes: 0, live: true, pinBefore: false, lockDetails: true })
    for (const minutes of [-1, 0, 1.5, 61]) expect(parse({ minutes })).toBeNull()
    for (const countdownMinutes of [-1, 1.5, 61]) expect(parse({ countdownMinutes })).toBeNull()
  })
  it('系统设置名称按品牌提示，未知品牌使用通用名称', () => {
    const names = { HONOR: '灵动胶囊', Huawei: '实况窗', Redmi: '超级岛 / 焦点通知',
      OPPO: '流体云', OnePlus: '流体云', iQOO: '原子岛', Samsung: 'Now Bar', Pixel: '实时更新' }
    for (const [brand, name] of Object.entries(names)) expect(liveNotificationName({ brand })).toBe(name)
    expect(liveNotificationName({ brand: 'unknown', manufacturer: ' VIVO ' })).toBe('原子岛')
    expect(liveNotificationName({ honor: true })).toBe('灵动胶囊')
  })
})
