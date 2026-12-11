import { clockMinutes, numberRanges, validMeetingTime, type Course, type CourseColor, type Meeting, type Schedule } from './schedule'

export const courseColors: ReadonlyArray<{ value: CourseColor; label: string }> = [
  { value: 'blue', label: '湖蓝' }, { value: 'teal', label: '青绿' },
  { value: 'purple', label: '淡紫' }, { value: 'apricot', label: '杏色' },
]
export const courseDays = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'] as const
export type CourseEditScope = 'course' | 'week'
export type CourseDeleteScope = CourseEditScope | 'meeting'
export type MeetingRepeat = { mode: 'once' | 'daily' } | { mode: 'weekly'; days: readonly number[] }
export interface CourseEditTarget { courseId: string; meetingId: string; week: number }
export interface CourseDraft {
  name: string
  teacher: string
  exam: string
  credits: string
  color: CourseColor
  meetings: Meeting[]
}

function readTarget(schedule: Schedule, target: CourseEditTarget): { course: Course; meeting: Meeting } {
  const course = schedule.courses.find(item => item.id === target.courseId)
  const meeting = schedule.meetings.find(item => item.id === target.meetingId && item.courseId === target.courseId)
  if (!course || !meeting) throw new Error('这条上课安排已变更，请重新打开课程详情。')
  return { course, meeting }
}

function requireWeek(meeting: Meeting, week: number) {
  if (!meeting.weeks.includes(week)) throw new Error('这一周已没有这次上课安排。')
}

const sortedUnique = (values: number[]) => [...new Set(values)].sort((a, b) => a - b)

export function createCourseDraft(schedule: Schedule, target: CourseEditTarget, scope: CourseEditScope): CourseDraft {
  const { course, meeting } = readTarget(schedule, target)
  if (scope === 'week') requireWeek(meeting, target.week)
  const meetings = scope === 'course' ? schedule.meetings.filter(item => item.courseId === course.id) : [meeting]
  return {
    name: course.name, teacher: course.teacher, exam: course.exam ?? '', credits: course.credits === undefined ? '' : String(course.credits), color: course.color,
    meetings: meetings.map(item => ({ ...item, time: item.time && { ...item.time }, sections: sortedUnique(item.sections), weeks: scope === 'week' ? [target.week] : sortedUnique(item.weeks) })),
  }
}

export function nextCourseMeetingId(meetings: ReadonlyArray<Pick<Meeting, 'id'>>): string {
  const used = new Set(meetings.map(item => item.id))
  let number = 1
  while (used.has(`local-meeting-${number}`)) number += 1
  return `local-meeting-${number}`
}

function normalizeMeeting(draft: Meeting, schedule: Schedule, courseId: string, label: string, weeks = draft.weeks): Meeting {
  if (!Number.isInteger(draft.day) || draft.day < 1 || draft.day > 7) throw new Error(`${label}：请选择上课星期。`)
  if (draft.time) {
    if (clockMinutes(draft.time.start) === undefined || clockMinutes(draft.time.end) === undefined) throw new Error(`${label}：请选择有效的起止时间。`)
    if (!validMeetingTime(draft.time)) throw new Error(`${label}：结束时间必须晚于开始时间。`)
  } else if (!draft.sections.length || draft.sections.some(section => !schedule.periods.some(period => period.section === section))) {
    throw new Error(`${label}：请选择有效的上课节次。`)
  }
  if (!weeks.length || weeks.some(week => !Number.isInteger(week) || week < 1 || week > schedule.semester.weeks)) throw new Error(`${label}：请选择学期内的教学周。`)
  return { ...draft, time: draft.time && { ...draft.time }, courseId, weeks: sortedUnique(weeks), sections: draft.time ? [] : sortedUnique(draft.sections), location: draft.location.trim(), teacher: draft.teacher?.trim() || undefined, note: draft.note?.trim() || undefined }
}

function sameNumbers(before: number[], after: number[]) {
  return sortedUnique(before).join(',') === sortedUnique(after).join(',')
}

/** A stored meeting belongs to one weekday. Keep that contract for every view and widget. */
function repeatMeeting(meeting: Meeting, repeat: MeetingRepeat, lastWeek: number, used: Array<Pick<Meeting, 'id'>>): Meeting[] {
  const firstWeek = meeting.weeks[0]
  if (repeat.mode === 'once') return [{ ...meeting, weeks: [firstWeek] }]
  const days = repeat.mode === 'weekly' ? sortedUnique([...repeat.days]) : courseDays.map((_, index) => index + 1)
  if (!days.length) throw new Error('请至少选择一天重复。')
  if (days.some(day => !Number.isInteger(day) || day < 1 || day > 7)) throw new Error('请选择有效的重复星期。')

  const weeks = Array.from({ length: lastWeek - firstWeek + 1 }, (_, index) => firstWeek + index)
  const slots = days.map(day => ({ ...meeting, day, weeks: day < meeting.day ? weeks.slice(1) : [...weeks] }))
    .filter(slot => slot.weeks.length)
    .sort((a, b) => a.weeks[0] - b.weeks[0] || a.day - b.day)
  if (!slots.length) throw new Error('从开始日期到学期结束没有可重复的日期。')
  for (const slot of slots.slice(1)) {
    slot.id = nextCourseMeetingId(used)
    used.push(slot)
  }
  return slots
}

function checkCourseOverlaps(meetings: Meeting[], originals: Map<string, Meeting>, schedule: Schedule) {
  // Allow already imported overlaps to remain when the user is only changing
  // course information. A new or moved slot must have a distinct time.
  const unchanged = ({ id, day, weeks, sections, time }: Meeting) => {
    const original = originals.get(id)
    return original?.day === day && weeks.every(week => original.weeks.includes(week)) &&
      original.time?.start === time?.start && original.time?.end === time?.end && sameNumbers(original.sections, sections)
  }
  const ranges = (meeting: Meeting) => meeting.time ? [[clockMinutes(meeting.time.start), clockMinutes(meeting.time.end)]] :
    numberRanges(meeting.sections).map(([start, end]) => [
      clockMinutes(schedule.periods.find(period => period.section === start)?.start),
      clockMinutes(schedule.periods.find(period => period.section === end)?.end),
    ])
  const overlaps = (a: Meeting, b: Meeting) => {
    if (!a.time && !b.time) return a.sections.some(section => b.sections.includes(section))
    return ranges(a).some(([start, end]) => ranges(b).some(([otherStart, otherEnd]) =>
      start !== undefined && end !== undefined && otherStart !== undefined && otherEnd !== undefined &&
      start < otherEnd && otherStart < end))
  }
  for (const [index, meeting] of meetings.entries()) {
    for (let other = 0; other < index; other++) {
      const earlier = meetings[other]
      if (meeting.day === earlier.day && meeting.weeks.some(week => earlier.weeks.includes(week)) &&
          overlaps(meeting, earlier) && !(unchanged(meeting) && unchanged(earlier))) {
        throw new Error(`时段 ${other + 1} 和时段 ${index + 1} 有重复的上课时间，请调整周次、星期或时间。`)
      }
    }
  }
}

export function buildCourseEdit(schedule: Schedule, target: CourseEditTarget, scope: CourseEditScope, draft: CourseDraft,
  repeats?: ReadonlyMap<string, MeetingRepeat>): Schedule {
  const { course, meeting } = readTarget(schedule, target)
  const originals = new Map(schedule.meetings.filter(item => item.courseId === course.id).map(item => [item.id, item]))
  if (scope === 'week') {
    requireWeek(meeting, target.week)
    const source = draft.meetings[0]
    if (draft.meetings.length !== 1 || source.id !== meeting.id) throw new Error('请选择要修改的单周时段。')
    const edited = normalizeMeeting(source, schedule, course.id, `第 ${target.week} 周`, [target.week])
    const remaining = meeting.weeks.filter(week => week !== target.week)
    if (remaining.length) {
      edited.id = nextCourseMeetingId(schedule.meetings)
      originals.set(edited.id, meeting)
    }
    const replacement = remaining.length ? [{ ...meeting, weeks: remaining }, edited] : [edited]
    const meetings = schedule.meetings.flatMap(item => item === meeting ? replacement : [item])
    checkCourseOverlaps(meetings.filter(item => item.courseId === course.id), originals, schedule)
    return { ...schedule, meetings }
  }

  const name = draft.name.trim()
  if (!name) throw new Error('请填写课程名称。')
  const rawCredits = draft.credits.trim()
  const credits = rawCredits ? Number(rawCredits) : undefined
  if (credits !== undefined && (!/^\d+(?:\.\d{1,2})?$/.test(rawCredits) || credits > 100)) throw new Error('请输入 0–100 之间的学分，最多两位小数。')
  if (!draft.meetings.length) throw new Error('请为课程保留至少一个上课时段。')
  const usedIds = new Set(schedule.meetings.filter(item => item.courseId !== course.id).map(item => item.id))
  const normalized = draft.meetings.map((item, index) => {
    if (!item.id || usedIds.has(item.id)) throw new Error('上课时段已变更，请重新打开课程详情。')
    usedIds.add(item.id)
    return normalizeMeeting(item, schedule, course.id, `时段 ${index + 1}`)
  })
  const reserved = [...schedule.meetings, ...normalized]
  const replacement = normalized.flatMap(item => {
    const repeat = repeats?.get(item.id)
    return repeat ? repeatMeeting(item, repeat, schedule.semester.weeks, reserved) : [item]
  })
  checkCourseOverlaps(replacement, originals, schedule)
  // Keep the global relative order of unrelated slots, which can share cells.
  const meetings = schedule.meetings.flatMap(item => item === meeting ? replacement : item.courseId === course.id ? [] : [item])
  const courses = schedule.courses.map(item => item === course ? { ...course, name, teacher: draft.teacher.trim(), exam: draft.exam.trim() || undefined, credits, color: draft.color, edited: true } : item)
  return { ...schedule, courses, meetings }
}

export function deleteCourseSchedule(schedule: Schedule, target: CourseEditTarget, scope: CourseDeleteScope): Schedule {
  const { course, meeting } = readTarget(schedule, target)
  if (scope === 'week') requireWeek(meeting, target.week)
  const meetings = schedule.meetings.flatMap(item => {
    if (scope === 'course') return item.courseId === course.id ? [] : [item]
    if (item !== meeting) return [item]
    const weeks = scope === 'week' ? item.weeks.filter(week => week !== target.week) : []
    return weeks.length ? [{ ...item, weeks }] : []
  })
  const courses = meetings.some(item => item.courseId === course.id) ? schedule.courses : schedule.courses.filter(item => item !== course)
  return { ...schedule, courses, meetings }
}
