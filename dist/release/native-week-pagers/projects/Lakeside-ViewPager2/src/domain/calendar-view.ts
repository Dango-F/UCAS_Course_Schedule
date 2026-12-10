import { chinaDate, dateAt, layoutTiles, tilesForWeek, type Schedule, type Tile } from './schedule'
import { layoutWeekGrid } from './calendar-grid-layout'
export type WeekPanel = ReturnType<typeof layoutWeekGrid> & {
  week: number
  month: number
  days: { day: number; label: string; date: number; iso: string }[]
  tiles: Tile[]
  groupsByDay: ReturnType<typeof layoutTiles>[number][][]
}

export function daysForWeek(monday: string, week: number): WeekPanel['days'] {
  return ['一', '二', '三', '四', '五', '六', '日'].map((label, i) => {
    const iso = chinaDate(dateAt(monday, week, i + 1))
    return { day: i + 1, label, date: Number(iso.slice(8)), iso }
  })
}

const weeksBySchedule = new WeakMap<Schedule, Map<number, WeekPanel>>()
export function getWeekPanel(schedule: Schedule, week: number): WeekPanel {
  let weeks = weeksBySchedule.get(schedule)
  if (!weeks) {
    weeks = new Map()
    weeksBySchedule.set(schedule, weeks)
  }
  const cached = weeks.get(week)
  if (cached) return cached
  const tiles = tilesForWeek(schedule, week)
  const days = daysForWeek(schedule.semester.monday, week)
  const groupsByDay: WeekPanel['groupsByDay'] = Array.from({ length: 7 }, () => [])
  for (const group of layoutTiles(tiles, schedule.periods)) groupsByDay[group.day - 1].push(group)
  const panel = { week, month: Number(days[0].iso.slice(5, 7)), days, tiles, groupsByDay, ...layoutWeekGrid(groupsByDay, schedule.periods) }
  weeks.set(week, panel)
  return panel
}
