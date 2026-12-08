import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { FZFU_PERIODS } from '../src/data/periods'
import { isSchedule, meetingTimeLabel, type Period } from '../src/domain/schedule'
import { buildWidgetSnapshot } from '../src/domain/widget'
import {
  buildScheduleFromZfImport,
  defaultZfSemester,
  mergeZfCourses,
  mondayFromTerm,
  parseZfDay,
  parseZfSections,
  parseZfWeeks,
  semesterNameFromTerm,
  unknownSectionsFor,
  validateZfImportPayload,
  ZF_IMPORT_KIND,
  ZF_IMPORT_VERSION,
  type ZfImportPayload,
  type ZfRawRow,
} from '../src/import/zf'

const fixture = JSON.parse(readFileSync(new URL('./fixtures/zf-sample.sanitized.json', import.meta.url), 'utf8')) as {
  term: { xnm: string; xqm: string; zs: string; totalWeeks: string; weekStart: string; weekEnd: string; campus: string }
  rows: ZfRawRow[]
}

function payload(rows: ZfRawRow[], overrides: Partial<ZfImportPayload> = {}): ZfImportPayload {
  return {
    kind: ZF_IMPORT_KIND,
    version: ZF_IMPORT_VERSION,
    status: 'complete',
    term: fixture.term,
    rows,
    ...overrides,
  }
}

describe('zf row parsing', () => {
  it('parses weekday numbers and Chinese names', () => {
    expect(parseZfDay('1')).toBe(1)
    expect(parseZfDay('07')).toBe(7)
    expect(parseZfDay('星期一')).toBe(1)
    expect(parseZfDay('周四')).toBe(4)
    expect(parseZfDay('星期日')).toBe(7)
    expect(() => parseZfDay('周八')).toThrow('星期格式无法识别')
  })

  it('parses section strings used by jwglxt', () => {
    expect(parseZfSections('1-2节')).toEqual([1, 2])
    expect(parseZfSections('3-4')).toEqual([3, 4])
    expect(parseZfSections('01-02')).toEqual([1, 2])
    expect(parseZfSections('1-2,5-6节')).toEqual([1, 2, 5, 6])
    expect(parseZfSections('1-8')).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
  })

  it('parses every week expression in the real sample', () => {
    expect(parseZfWeeks('1-16周')).toEqual(Array.from({ length: 16 }, (_, i) => i + 1))
    expect(parseZfWeeks('2-16周(双)')).toEqual([2, 4, 6, 8, 10, 12, 14, 16])
    expect(parseZfWeeks('3周,7-11周(单),17周')).toEqual([3, 7, 9, 11, 17])
    expect(parseZfWeeks('2-4周(双),16周')).toEqual([2, 4, 16])
    expect(parseZfWeeks('第13周')).toEqual([13])
    expect(parseZfWeeks('10-15周')).toEqual([10, 11, 12, 13, 14, 15])
  })
})

describe('zf payload validation', () => {
  it('merges the real semester sample into 10 courses and 23 arrangements', () => {
    const result = validateZfImportPayload(payload(fixture.rows))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.courses).toHaveLength(10)
    expect(result.value.courses.reduce((total, course) => total + course.meetings.length, 0)).toBe(23)
    expect(result.value.failures).toEqual([])
    expect(result.value.term).toMatchObject({ xnm: '2026', xqm: '3', zs: '15', totalWeeks: '20' })
    const vision = result.value.courses.find(course => course.name === '计算机视觉')
    expect(vision?.code).toBe('N010300060')
    expect(vision?.teacher).toBe('教师A')
    expect(vision?.meetings.some(meeting => meeting.day === 1 && meeting.location === '实1301计算机网络与信息安全实验室')).toBe(true)
  })

  it('falls back to a placeholder teacher and location instead of inventing values', () => {
    const result = validateZfImportPayload(payload([
      { name: '无信息课程', day: '2', sections: '3-4', weeks: '1-8周' },
    ]))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.courses[0].teacher).toBe('教师待确认')
    expect(result.value.courses[0].meetings[0].location).toBe('地点待确认')
  })

  it('keeps one meeting when duplicate rows only differ by a missing location', () => {
    const courses = mergeZfCourses([
      { name: '重复课程', code: 'D1', teacher: '教师A', day: '1', sections: '1-2', weeks: '1-16周', location: '地点待确认' },
      { name: '重复课程', code: 'D1', teacher: '教师A', day: '1', sections: '1-2', weeks: '1-16周', location: '教101' },
    ])
    expect(courses.courses).toHaveLength(1)
    expect(courses.courses[0].meetings).toHaveLength(1)
    expect(courses.courses[0].meetings[0].location).toBe('教101')
  })

  it('reports incomplete rows without dropping valid courses', () => {
    const result = validateZfImportPayload(payload([
      { name: '有效课程', day: '1', sections: '1-2', weeks: '1-8周' },
      { name: '', day: '2', sections: '3-4', weeks: '1-8周' },
      { name: '缺周次课程', day: '3', sections: '5-6', weeks: '' },
    ]))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.courses).toHaveLength(1)
    expect(result.value.failures).toHaveLength(2)
  })

  it('rejects foreign kinds, progress packets and missing term parameters', () => {
    expect(validateZfImportPayload({ ...payload(fixture.rows), kind: 'other' }).ok).toBe(false)
    expect(validateZfImportPayload({ ...payload(fixture.rows), status: 'progress' }).ok).toBe(false)
    expect(validateZfImportPayload({ ...payload(fixture.rows), term: { xnm: '', xqm: '' } }).ok).toBe(false)
    expect(validateZfImportPayload({ ...payload(fixture.rows), rows: [] }).ok).toBe(false)
  })
})

describe('zf semester defaults', () => {
  it('turns 2026 / 3 into 2026-2027 第一学期', () => {
    expect(semesterNameFromTerm({ xnm: '2026', xqm: '3' })).toBe('2026-2027 第一学期')
    expect(semesterNameFromTerm({ xnm: '2026', xqm: '12' })).toBe('2026-2027 第二学期')
    expect(semesterNameFromTerm({ xnm: '2026', xqm: '1' })).toBe('2026-2027 第一学期')
    expect(semesterNameFromTerm({ xnm: '2026-2027', xqm: '2' })).toBe('2026-2027 第二学期')
  })

  it('derives the first Monday from week 15 and 2026-12-07', () => {
    expect(mondayFromTerm({ xnm: '2026', xqm: '3', zs: '15', weekStart: '2026-12-07' })).toBe('2026-08-31')
    expect(mondayFromTerm({ xnm: '2026', xqm: '3', zs: '15' }, new Date('2026-12-07T12:00:00+08:00'))).toBe('2026-08-31')
  })

  it('prefills the semester for the real sample', () => {
    const result = validateZfImportPayload(payload(fixture.rows))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(defaultZfSemester(result.value, new Date('2026-12-07T12:00:00+08:00'))).toEqual({
      name: '2026-2027 第一学期',
      monday: '2026-08-31',
      weeks: 20,
      campus: '长乐校区',
    })
  })
})

describe('zf schedule build', () => {
  it('builds an origin zf schedule with the 11-period preset', () => {
    const result = validateZfImportPayload(payload(fixture.rows))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const schedule = buildScheduleFromZfImport(result.value, {
      monday: '2026-08-31',
      semesterName: '2026-2027 第一学期',
      semesterWeeks: 20,
      campus: '长乐校区',
      now: new Date('2026-12-07T12:00:00+08:00'),
    })
    expect(isSchedule(schedule)).toBe(true)
    expect(schedule.courses).toHaveLength(10)
    expect(schedule.meetings).toHaveLength(23)
    expect(schedule.courses.every(course => course.origin === 'zf')).toBe(true)
    expect(schedule.courses[0].id).toBe('zf-course-1')
    expect(schedule.meetings[0].id).toBe('zf-meeting-1')
    expect(schedule.periods).toEqual(FZFU_PERIODS)
    expect(meetingTimeLabel(schedule.periods, [1, 2])).toBe('08:25–10:00')
    expect(meetingTimeLabel(schedule.periods, [11])).toBe('20:10–20:55')
  })

  it('uses a user-customized period table when supplied', () => {
    const result = validateZfImportPayload(payload(fixture.rows))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const periods: Period[] = FZFU_PERIODS.map(period => ({ ...period, start: period.section === 1 ? '08:00' : period.start }))
    const schedule = buildScheduleFromZfImport(result.value, { monday: '2026-08-31', semesterName: '2026-2027 第一学期', semesterWeeks: 20, campus: '长乐校区', periods })
    expect(meetingTimeLabel(schedule.periods, [1, 2])).toBe('08:00–10:00')
  })

  it('rejects a schedule whose weeks exceed the declared semester', () => {
    const result = validateZfImportPayload(payload(fixture.rows))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(() => buildScheduleFromZfImport(result.value, { monday: '2026-08-31', semesterName: '2026-2027 第一学期', semesterWeeks: 16, campus: '长乐校区' })).toThrow('请先把教学周数调整为足够的数值')
  })

  it('keeps a 12th-section course, warns, and never invents a time', () => {
    const result = validateZfImportPayload(payload([
      { name: '表外节次课程', code: 'X1', teacher: '教师X', day: '1', sections: '11-12', weeks: '1-16周', location: '教101' },
    ]))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(unknownSectionsFor(result.value.courses, FZFU_PERIODS)).toEqual([12])
    const schedule = buildScheduleFromZfImport(result.value, { monday: '2026-08-31', semesterName: '2026-2027 第一学期', semesterWeeks: 20, campus: '长乐校区' })
    expect(schedule.meetings[0].sections).toEqual([11, 12])
    expect(meetingTimeLabel(schedule.periods, [11, 12])).toBe('时间待确认')
    expect(() => buildWidgetSnapshot(schedule)).not.toThrow()
  })
})
