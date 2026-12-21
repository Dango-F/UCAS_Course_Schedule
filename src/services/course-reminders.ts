// #ifdef APP-PLUS
import * as plugin from '@/uni_modules/lakeside-widget'
// #endif

export interface ReminderOptions { before: boolean; live: boolean; minutes: number }
export interface ReminderState extends ReminderOptions {
  android: number
  honor?: boolean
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

function parseState(raw: string): ReminderState | null {
  try {
    const state = JSON.parse(raw) as ReminderState
    if (typeof state.before === 'boolean' && typeof state.live === 'boolean' && typeof state.allowed === 'boolean'
      && [5, 10, 15, 30].includes(state.minutes)) return state
  } catch { /* A standard or older base may not include this API. */ }
  return null
}

export function readReminders(): ReminderState | null {
  // #ifdef APP-PLUS
  try { return parseState(plugin.getCourseReminders()) } catch { return null }
  // #endif
  // #ifndef APP-PLUS
  return null
  // #endif
}

export function writeReminders({ before, live, minutes }: ReminderOptions): Promise<ReminderState> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('保存提醒设置超时')), 12_000)
    try {
      // #ifdef APP-PLUS
      plugin.setCourseReminders({
        settingsJson: JSON.stringify({ before, live, minutes }),
        complete: raw => {
          clearTimeout(timer)
          const result = parseState(raw)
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
