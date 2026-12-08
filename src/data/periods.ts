import type { Period } from '../domain/schedule'

/** 福州外语外贸学院（长乐校区）教务处课表左侧显示的 11 节作息。 */
export const FZFU_CAMPUS = '长乐校区'
const FZFU_PERIOD_TIMES: ReadonlyArray<readonly [start: string, end: string]> = [
  ['08:25', '09:10'],
  ['09:15', '10:00'],
  ['10:15', '11:00'],
  ['11:05', '11:50'],
  ['13:55', '14:40'],
  ['14:45', '15:30'],
  ['15:45', '16:30'],
  ['16:35', '17:20'],
  ['18:30', '19:15'],
  ['19:20', '20:05'],
  ['20:10', '20:55'],
]

export const FZFU_PERIODS: Period[] = FZFU_PERIOD_TIMES.map(([start, end], index) => ({ section: index + 1, start, end }))

export function clonePeriods(periods: Period[]): Period[] {
  return periods.map(period => ({ section: period.section, start: period.start, end: period.end }))
}
