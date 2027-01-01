// #ifdef APP-PLUS
import * as plugin from '@/uni_modules/lakeside-widget'
// #endif

export const MAX_REMINDER_MINUTES = 60
export const DEFAULT_LIVE_MINUTES = 10
export const LIVE_FULL_CLASS = -1
export interface ReminderOptions {
  before: boolean
  live: boolean
  minutes: number
  countdownMinutes: number
  liveStartMinutes: number
  liveEndMinutes: number
  pinBefore: boolean
  lockDetails: boolean
}
export interface ReminderState extends ReminderOptions {
  android: number
  honor?: boolean
  brand?: string
  manufacturer?: string
  focusAvailable?: boolean
  beforeLockBlocked?: boolean
  liveLockBlocked?: boolean
  beforeToken?: string
  liveToken?: string
  allowed: boolean
  canRequest: boolean
  beforeBlocked: boolean
  liveBlocked: boolean
  promotion?: boolean
  needsExact: boolean
  next: string
  background: string
  failed: boolean
}
export type NotificationPage = 'notifications' | 'before' | 'live' | 'promotion'

export function isReminderPlatform(): boolean {
  // #ifdef APP-PLUS
  return uni.getSystemInfoSync().platform === 'android'
  // #endif
  // #ifndef APP-PLUS
  return false
  // #endif
}

// Labels are navigation hints. Notification support is checked independently on the device.
export function liveNotificationName(state: Pick<ReminderState, 'brand' | 'manufacturer' | 'honor'>): string {
  if (state.honor) return '灵动胶囊'
  for (const field of [state.brand, state.manufacturer]) {
    switch (field?.trim().toLowerCase()) {
      case 'honor': return '灵动胶囊'
      case 'huawei': return '实况窗'
      case 'xiaomi': case 'redmi': case 'poco': return '超级岛 / 焦点通知'
      case 'oppo': case 'oneplus': return '流体云'
      case 'realme': return '实时提醒'
      case 'vivo': case 'iqoo': return '原子岛'
      case 'samsung': return 'Now Bar'
    }
  }
  return '实时更新'
}

export function parseReminderState(raw: string): ReminderState | null {
  try {
    const state = JSON.parse(raw) as ReminderState
    if (typeof state.before === 'boolean' && typeof state.live === 'boolean' && typeof state.allowed === 'boolean'
      && Number.isInteger(state.minutes) && state.minutes >= 1 && state.minutes <= MAX_REMINDER_MINUTES) {
      const countdown = state.countdownMinutes ?? 10
      const liveStartMinutes = state.liveStartMinutes ?? DEFAULT_LIVE_MINUTES
      const liveEndMinutes = state.liveEndMinutes ?? DEFAULT_LIVE_MINUTES
      if (![countdown, liveStartMinutes, liveEndMinutes].every(n => Number.isInteger(n) && n <= MAX_REMINDER_MINUTES)
        || countdown < 0 || liveStartMinutes < LIVE_FULL_CLASS || liveEndMinutes < 0) return null
      return { ...state, countdownMinutes: Math.min(countdown, state.minutes), liveStartMinutes, liveEndMinutes,
        pinBefore: state.pinBefore ?? true, lockDetails: state.lockDetails ?? true }
    }
  } catch { /* A standard or older base may not include this API. */ }
  return null
}

export function readReminders(): ReminderState | null {
  // #ifdef APP-PLUS
  try { return parseReminderState(plugin.getCourseReminders()) } catch { return null }
  // #endif
  // #ifndef APP-PLUS
  return null
  // #endif
}

export function writeReminders(options: ReminderOptions): Promise<ReminderState> {
  const { before, live, minutes, countdownMinutes, liveStartMinutes, liveEndMinutes, pinBefore, lockDetails } = options
  return sendSettings({ before, live, minutes, countdownMinutes: Math.min(minutes, countdownMinutes),
    liveStartMinutes, liveEndMinutes, pinBefore, lockDetails })
}
export function dismissReminder(before: boolean, dismissToken: string): Promise<ReminderState> {
  return sendSettings({ before, dismissToken })
}
function sendSettings(settings: ReminderOptions | { before: boolean; dismissToken: string }): Promise<ReminderState> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('保存提醒设置超时')), 12_000)
    try {
      // #ifdef APP-PLUS
      plugin.setCourseReminders({
        settingsJson: JSON.stringify(settings),
        complete: raw => {
          clearTimeout(timer)
          const result = parseReminderState(raw)
          if (result) resolve(result)
          else reject(new Error('保存提醒设置失败'))
        },
      })
      // #endif
      // #ifndef APP-PLUS
      clearTimeout(timer)
      reject(new Error('此设备暂不支持课程提醒'))
      // #endif
    } catch (error) { clearTimeout(timer); reject(error) }
  })
}

export function requestNotificationPermission(): Promise<void> {
  return new Promise(resolve => {
    // #ifdef APP-PLUS
    try {
      plus.android.requestPermissions(['android.permission.POST_NOTIFICATIONS'], () => resolve(), () => resolve())
    } catch { resolve() }
    // #endif
    // #ifndef APP-PLUS
    resolve()
    // #endif
  })
}

export function openNotificationPage(page: NotificationPage): boolean {
  // #ifdef APP-PLUS
  try { return plugin.openReminderSettings(page) } catch { return false }
  // #endif
  // #ifndef APP-PLUS
  return false
  // #endif
}
