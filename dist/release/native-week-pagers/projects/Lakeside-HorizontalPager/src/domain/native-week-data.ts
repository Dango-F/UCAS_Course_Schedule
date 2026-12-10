import type { WeekPanel } from './calendar-view'
import { calendarListDays } from './calendar-list-view'
import { gridCardContent } from './grid-card-content'
import { tileTitle, type Schedule } from './schedule'

type Preferences = {
  showTeachers: boolean; showExams: boolean; showSections: boolean
  isDemo: boolean; scenario: string
}
export function nativeWeekData(panel: WeekPanel, schedule: Schedule, prefs: Preferences,
  mode: 'grid' | 'list', today: string, focus: string) {
  const groups = panel.groupsByDay.flat()
  const cards = panel.gridByDay.flat().map((card, index) => {
    const { group, tiles, top, height, lane, lanes } = card
    const first = tiles[0]
    return {
      action: 10 + groups.length + index, day: group.day, top, height, lane, lanes,
      start: Math.min(...tiles.map(tile => tile.start)), end: Math.max(...tiles.map(tile => tile.end)),
      color: first.course.color, degree: !!first.course.isDegreeCourse,
      ...gridCardContent(card, schedule.periods, prefs),
    }
  })
  const list = mode === 'list' ? calendarListDays(panel, schedule.periods).map(day => ({
    day: day.day, groups: day.groups.length,
    items: day.groups.flatMap(g => g.cards.map((c, i) => ({
      action: 10 + groups.indexOf(g.group), title: tileTitle(c.tile), color: c.tile.course.color,
      time: c.start + ' – ' + c.end, sections: c.sections ? '第 ' + c.sections + ' 节' : '', place: '@' + c.location,
      label: c.label, conflict: g.conflict, grouped: i > 0
    })))
  })) : []
  return {week: panel.week, month: panel.month, days: panel.days, periods: schedule.periods,
    gridLeading: panel.gridLeading, gridHeight: panel.gridHeight,
    gridEarlyTime: panel.gridEarlyTime, gridLateTime: panel.gridLateTime,
    today, focus, cards, list, grid: mode === 'grid', noMeetings: !schedule.meetings.length,
    demoButton: prefs.scenario === 'empty', demo: prefs.isDemo}
}
