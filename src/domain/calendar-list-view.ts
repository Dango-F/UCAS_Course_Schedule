import type { WeekPanel } from './calendar-view'
import { compactNumbers, hasTileConflict, tileTime, type Period } from './schedule'

export function calendarListDays(panel: WeekPanel, periods: Period[]) {
  return panel.days.map((day, index) => ({
    ...day,
    groups: panel.groupsByDay[index].map(group => {
      const conflict = hasTileConflict(group.tiles)
      return {
        group, conflict,
        cards: group.tiles.map(tile => {
          const { start = '待确认', end = '待确认' } = tileTime(periods, tile)
          const sections = tile.meeting.time ? '' : compactNumbers(Array.from({ length: tile.end - tile.start + 1 }, (_, i) => tile.start + i))
          const location = tile.meeting.location.trim() || '地点待确认'
          const label = ['周' + day.label, tile.course.name, start + ' 至 ' + end, location]
          if (sections) label.splice(3, 0, '第' + sections + '节')
          if (conflict) label.push('有课程冲突')
          return { tile, start, end, sections, location, label: label.join('，') }
        })
      }
    })
  })).filter(day => day.groups.length > 0)
}
