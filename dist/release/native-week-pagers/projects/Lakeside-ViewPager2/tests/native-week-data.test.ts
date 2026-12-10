import { describe, expect, it } from 'vitest'
import { makeDemo } from '../src/data/demo'
import { getWeekPanel } from '../src/domain/calendar-view'
import { nativeWeekData } from '../src/domain/native-week-data'

const prefs = { showTeachers: true, showExams: true, showSections: true, isDemo: true, scenario: 'normal' }

describe('course data delivered to native pages', () => {
  it('delivers the complete source string so wrap and ellipsis follow native constraints', () => {
    const schedule = makeDemo('normal')
    const panel = getWeekPanel(schedule, 1)
    const first = panel.groupsByDay.flat()[0]
    first.tiles[0].course.teacher = '较长的教师名字'
    const grid = nativeWeekData(panel, schedule, prefs, 'grid', '', '')
    expect(grid.cards[0].label).toContain('较长的教师名字')
    expect(grid.cards[0].blocks[0].rows.some(row => row.text === '较长的教师名字')).toBe(false)
    expect(grid.cards[0].blocks[0].title).toBe(first.tiles[0].course.name)
    expect(grid.periods).toEqual(schedule.periods)
    expect(nativeWeekData(panel, schedule, { ...prefs, showTeachers: false }, 'grid', '', '').cards[0].label).not.toContain('较长的教师名字')
  })
  it('resolves taps on all list cards back to their original course groups', () => {
    const schedule = makeDemo('normal')
    const panel = getWeekPanel(schedule, 1)
    const days = nativeWeekData(panel, schedule, prefs, 'list', '', '').list
    const groups = panel.groupsByDay.flat()
    expect(days.flatMap(day => day.items)).toHaveLength(panel.tiles.length)
    for (const day of days) for (const card of day.items) {
      const group = groups[card.action - 10]
      expect(group.day).toBe(day.day)
      expect(group.tiles.some(tile => card.label.includes(tile.course.name))).toBe(true)
    }
  })

  it('sends both distinct names for a merged conflict card', () => {
    const schedule = makeDemo('normal')
    const anchor = schedule.meetings.find(item => item.day === 1 && item.weeks.includes(1))!
    const first = schedule.courses.find(course => course.id === anchor.courseId)!
    const second = { ...first, id: 'conflict-course', name: '矩阵分析与优化' }
    schedule.courses.push(second)
    schedule.meetings.push({ ...anchor, id: 'conflict-slot', courseId: second.id })
    const panel = getWeekPanel(schedule, 1)
    const grid = nativeWeekData(panel, schedule, prefs, 'grid', '', '')
    expect(grid.cards.find(card => card.blocks[0].title === first.name && card.conflictCount === 2))
      .toMatchObject({ blocks: [{ title: first.name }, { title: second.name }] })
  })

  it('sends one continuous native card across the Monday lunch divider', () => {
    const schedule = makeDemo('normal')
    schedule.courses.push({ id: 'meeting', name: '午间讨论', teacher: '', color: 'purple', origin: 'manual' })
    schedule.meetings.push({
      id: 'timed', courseId: 'meeting', day: 1, weeks: [1], sections: [], location: '',
      kind: 'meeting', time: { start: '11:35', end: '14:25' },
    })
    const panel = getWeekPanel(schedule, 1)
    const grid = nativeWeekData(panel, schedule, prefs, 'grid', '', '')
    const meetings = grid.cards.filter(card => card.blocks[0].title === '午间讨论')
    const afternoon = grid.cards.find(card => card.blocks[0].title === '科学计算')!
    expect(meetings).toHaveLength(1)
    expect(meetings[0]).toMatchObject({ lanes: 2, conflictCount: 2 })
    expect(meetings[0].label).toContain('11:35–14:25')
    expect(meetings[0].top).toBeLessThan(240)
    expect(meetings[0].top + meetings[0].height).toBeGreaterThan(332)
    expect(meetings[0].lane).not.toBe(afternoon.lane)
  })
})
