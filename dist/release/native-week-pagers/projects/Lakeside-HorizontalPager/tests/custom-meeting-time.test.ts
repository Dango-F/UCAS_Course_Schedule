import { expect, it } from 'vitest'
import { CALENDAR_ROW_HEIGHT, calendarRowTop } from '../src/components/calendar-geometry.js'
import { makeDemo } from '../src/data/demo'
import { buildCourseEdit, createCourseDraft } from '../src/domain/course-edit'
import { getWeekPanel } from '../src/domain/calendar-view'
import { prepareGridEdit } from '../src/domain/grid-edit'
import { isSchedule } from '../src/domain/schedule'
import { calendarListDays } from '../src/domain/calendar-list-view'
import { currentTileOnDate, nextUpcomingTile } from '../src/domain/today'
import { buildWidgetSnapshot, parseWidgetAction, resolveWidgetCourse } from '../src/domain/widget'

function addMeeting(day: number, start: string, end: string) {
  const source = makeDemo('normal')
  const edit = prepareGridEdit(source, { week: 1, day, start: 1, end: 1 }, 'meeting')
  const draft = createCourseDraft(edit.schedule, edit.target, 'course')
  draft.name = '临时会议'
  draft.meetings[0].time = { start, end }
  return buildCourseEdit(edit.schedule, edit.target, 'course', draft)
}

it('stores exact times, preserves legacy sections, and rejects reversed times', () => {
  const schedule = addMeeting(1, '08:42', '09:00')
  expect(isSchedule(JSON.parse(JSON.stringify(schedule)))).toBe(true)
  expect(schedule.meetings[0].sections).toEqual([1, 2])
  expect(schedule.meetings[schedule.meetings.length - 1]).toMatchObject({ sections: [], time: { start: '08:42', end: '09:00' } })
  expect(() => addMeeting(1, '14:20', '14:15')).toThrow('结束时间必须晚于开始时间')
})

it('leaves a slim inset inside the grid for both single and multi-period classes', () => {
  const schedule = makeDemo('normal')
  schedule.meetings.find(meeting => meeting.id === 'm6')!.sections = [5]
  const cards = getWeekPanel(schedule, 1).gridByDay[0]
  const multi = cards.find(card => card.tiles[0].meeting.id === 'm1')!
  const single = cards.find(card => card.tiles[0].meeting.id === 'm6')!
  expect(multi.top - calendarRowTop(1)).toBe(1)
  expect(calendarRowTop(2) + CALENDAR_ROW_HEIGHT - (multi.top + multi.height)).toBe(1)
  expect(single.top - calendarRowTop(5)).toBe(1)
  expect(single.height).toBe(CALENDAR_ROW_HEIGHT - 2)
})

it('draws an overlapping appointment at its own minute range alongside the regular class', () => {
  const schedule = addMeeting(1, '08:42', '09:00')
  const panel = getWeekPanel(schedule, 1)
  const cards = panel.gridByDay[0]
  const regular = cards.find(card => card.tiles[0].meeting.id === 'm1')!
  const custom = cards.find(card => card.tiles[0].course.name === '临时会议')!
  expect(custom.top).toBeGreaterThan(regular.top)
  expect(custom.top + custom.height).toBeLessThan(regular.top + regular.height)
  expect(custom.lane).not.toBe(regular.lane)
  expect(custom.lanes).toBe(2)
  expect(custom.group.tiles).toHaveLength(2)
})

it('uses the break and extends the visible grid when appointments fall outside teaching hours', () => {
  const lunch = getWeekPanel(addMeeting(4, '12:15', '13:00'), 1).gridByDay[3].find(card => card.tiles[0].course.name === '临时会议')!
  expect(lunch.top).toBeGreaterThan(240)
  expect(lunch.top + lunch.height).toBeLessThan(272)
  const early = getWeekPanel(addMeeting(4, '07:30', '08:10'), 1)
  expect(early.gridLeading).toBeGreaterThan(0)
  const evening = getWeekPanel(addMeeting(4, '22:10', '23:00'), 1)
  expect(evening.gridHeight).toBeGreaterThan(844)
})

it('draws 09:10–11:45 as one card from inside period 1 to inside period 4', () => {
  const panel = getWeekPanel(addMeeting(4, '09:10', '11:45'), 1)
  const cards = panel.gridByDay[3].filter(card => card.tiles[0].course.name === '临时会议')
  expect(cards).toHaveLength(1)
  expect(cards[0].top).toBeCloseTo(50.67)
  expect(cards[0].top + cards[0].height).toBeCloseTo(220)
  expect(cards[0].lanes).toBe(1)
})

it('keeps a Monday 11:35–14:25 card continuous through lunch beside its afternoon conflict', () => {
  const panel = getWeekPanel(addMeeting(1, '11:35', '14:25'), 1)
  const cards = panel.gridByDay[0]
  const timed = cards.filter(card => card.tiles[0].course.name === '临时会议')
  const afternoon = cards.find(card => card.tiles[0].meeting.id === 'm6')!
  expect(timed).toHaveLength(1)
  expect(timed[0].top).toBeCloseTo(206.67)
  expect(timed[0].top + timed[0].height).toBeCloseTo(338.33)
  expect(timed[0].group).toBe(afternoon.group)
  expect(timed[0].lane).not.toBe(afternoon.lane)
})

it('keeps the original clock time on other weeks when re-editing a timed card by long press', () => {
  const schedule = addMeeting(4, '12:15', '13:00')
  const original = schedule.meetings.find(m => m.time)!
  original.weeks = [1, 2]
  const tile = getWeekPanel(schedule, 1).tiles.find(t => t.meeting === original)!
  const edit = prepareGridEdit(schedule, { week: 1, day: 4, start: 0, end: 0, tileId: tile.id })
  const draft = createCourseDraft(edit.schedule, edit.target, 'week')
  draft.meetings[0].time!.start = '12:20'
  expect(original.time!.start).toBe('12:15')
  const saved = buildCourseEdit(schedule, edit.target, 'week', draft)
  expect(saved.meetings.find(m => m.time && m.weeks.includes(1))?.time?.start).toBe('12:20')
  expect(saved.meetings.find(m => m.time && m.weeks.includes(2))?.time?.start).toBe('12:15')
})

it('uses minute boundaries when validating one course with both timing modes', () => {
  const schedule = makeDemo('normal')
  const target = { week: 1, courseId: 'math', meetingId: 'm1' }
  const draft = createCourseDraft(schedule, target, 'course')
  const timed = { ...draft.meetings[0], id: 'separate', sections: [], time: { start: '10:05', end: '10:18' } }
  draft.meetings.push(timed)
  expect(() => buildCourseEdit(schedule, target, 'course', draft)).not.toThrow()
  timed.time.start = '10:04'
  expect(() => buildCourseEdit(schedule, target, 'course', draft)).toThrow('重复的上课时间')
})

it('shows the same exact time in the list, Today, and widget data', () => {
  const schedule = addMeeting(4, '12:15', '13:00')
  const day = calendarListDays(getWeekPanel(schedule, 1), schedule.periods).find(d => d.day === 4)!
  expect(day.groups.flatMap(g => g.cards).find(c => c.tile.course.name === '临时会议')).toMatchObject({ start: '12:15', end: '13:00', sections: '' })
  expect(currentTileOnDate(schedule, '2026-09-03', new Date('2026-09-03T12:19:00+08:00'))?.course.name).toBe('临时会议')
  expect(nextUpcomingTile(schedule, new Date('2026-09-03T12:14:00+08:00'))?.course.name).toBe('临时会议')
  const row = buildWidgetSnapshot(schedule).occurrences.find(o => o.name.startsWith('临时会议'))!
  expect(row).toMatchObject({ startSection: 0, endSection: 0, startTime: '12:15', endTime: '13:00' })
  const action = parseWidgetAction(JSON.stringify({ ...row, eventId: 'x', widgetId: 3, target: 'course', semesterId: schedule.semester.id }))
  expect(action && resolveWidgetCourse(schedule, action)?.tile.meeting.time).toEqual({ start: '12:15', end: '13:00' })
})
