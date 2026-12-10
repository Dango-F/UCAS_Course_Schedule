import { describe, expect, it } from 'vitest'
import { makeDemo } from '../src/data/demo'
import { getWeekPanel } from '../src/domain/calendar-view'
import { gridCardContent } from '../src/domain/grid-card-content'

const prefs = { showTeachers: true, showExams: true, showSections: true }

describe('grid card reading priorities', () => {
  it('puts long venue names in the footer even when they do not match a teaching building', () => {
    const schedule = makeDemo('normal')
    const card = getWeekPanel(schedule, 1).gridByDay[0][0]
    card.tiles[0].meeting.location = '怀北国际滑雪场'
    const tall = gridCardContent({ ...card, height: 120 }, schedule.periods, prefs).blocks[0]
    expect(tall.rows.slice(tall.footerStart).map(row => row.text)).toEqual(['怀北国际', '滑雪场'])
    const short = gridCardContent({ ...card, height: 54 }, schedule.periods, prefs).blocks[0]
    expect(short.rows.slice(short.footerStart).map(row => row.text)).toEqual(['怀北国…'])
    expect(short.label).toContain('怀北国际滑雪场')
  })

  it('puts the activity location and type below the time and optional details', () => {
    const schedule = makeDemo('normal')
    const card = getWeekPanel(schedule, 1).gridByDay[0][0]
    const tile = card.tiles[0]
    const activity = {
      ...tile,
      course: { ...tile.course, teacher: '王老师', exam: '笔试' },
      meeting: { ...tile.meeting, location: '教一\n107', kind: 'meeting' as const, time: { start: '09:00', end: '11:00' } },
    }
    const block = gridCardContent({ ...card, height: 130, tiles: [activity] }, schedule.periods, prefs).blocks[0]
    expect(block.rows.slice(0, block.footerStart).map(row => row.text)).toEqual(['09:00', '–', '11:00', '王老师', '笔试'])
    expect(block.rows.slice(block.footerStart).map(row => row.text)).toEqual(['教一楼', '107', '会议'])
  })

  it('keeps the room and time on a short card, then adds optional rows when they fit', () => {
    const schedule = makeDemo('normal')
    const card = getWeekPanel(schedule, 1).gridByDay[0][0]
    card.tiles[0].course.teacher = '王老师'
    card.tiles[0].course.exam = '笔试'
    const short = gridCardContent({ ...card, height: 54 }, schedule.periods, prefs).blocks[0]
    expect(short.rows.map(row => row.kind)).toEqual(['clock', 'clock', 'place'])
    expect(short.rows.slice(short.footerStart).map(row => row.text)).toEqual(['教一201'])
    const tall = gridCardContent({ ...card, height: 174 }, schedule.periods, prefs).blocks[0]
    expect(tall.rows.filter(row => row.kind === 'clock').map(row => row.height)).toEqual([9, 6, 9])
    expect(tall.rows.filter(row => row.kind === 'extra').map(row => row.text)).toContain('王老师')
    expect(tall.rows.filter(row => row.kind === 'extra').map(row => row.text)).toContain('笔试')
    expect(tall.rows.slice(tall.footerStart).map(row => row.text)).toEqual(['教一楼', '201'])
  })

  it('reserves one block per conflicting name and shows each room on a single-period card', () => {
    const schedule = makeDemo('normal')
    const card = getWeekPanel(schedule, 1).gridByDay[0][0]
    const tile = card.tiles[0]
    const a = { ...tile, course: { ...tile.course, name: '人工智能原理与算法及其应用' } }
    const b = { ...tile, meeting: { ...tile.meeting, id: 'overlap', location: '教二楼 207' },
      course: { ...tile.course, name: '矩阵分析与应用' } }
    const tiles = [a, b]
    const content = gridCardContent({ ...card, height: 54, tiles, group: { ...card.group, tiles } }, schedule.periods, prefs)
    expect(content.blocks.map(block => block.title)).toEqual([a.course.name, b.course.name])
    expect(content.blocks.map(block => block.titleLines)).toEqual([1, 1])
    expect(content.blocks.map(block => block.rows[0]?.text)).toEqual(['教一201', '教二207'])
    for (const block of content.blocks) {
      expect(block.titleLines * content.titlePitch + block.detailHeight).toBeLessThanOrEqual(content.blockHeight)
    }
  })
})
