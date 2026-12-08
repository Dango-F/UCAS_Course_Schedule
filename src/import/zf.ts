import { clonePeriods, FZFU_CAMPUS, FZFU_PERIODS } from '../data/periods'
import { chinaDate, isMonday, MAX_TEACHING_WEEKS, parseNumbers, type Course, type CourseColor, type Meeting, type Period, type Schedule } from '../domain/schedule'

/** 正方 jwglxt 的学校入口与接口。PC 课表页会先跳学校统一身份认证。 */
export const ZF_ORIGIN = 'http://jw.fzfu.edu.cn'
export const ZF_AUTH_ORIGIN = 'http://portal.fzfu.edu.cn'
export const ZF_LOGIN_URL = `${ZF_ORIGIN}/jwglxt/kbcx/xskbcx_cxXskbcxIndex.html?gnmkdm=N253508&layout=default`
export const ZF_LOGIN_PAGE_URL = `${ZF_ORIGIN}/jwglxt/xtgl/login_slogin.html`
export const ZF_MOBILE_INDEX_PATH = '/jwglxt/kbcx/xskbcxMobile_cxTimeTableIndex.html?gnmkdm=Y253511&layout=default'
export const ZF_MOBILE_INDEX_URL = `${ZF_ORIGIN}${ZF_MOBILE_INDEX_PATH}`
export const ZF_MOBILE_API_PATH = '/jwglxt/kbcx/xskbcxMobile_cxXsgrkb.html?gnmkdm=Y253511&layout=default'
export const ZF_PC_API_PATH = '/jwglxt/kbcx/xskbcx_cxXsgrkb.html?gnmkdm=N253508&layout=default'

export const ZF_IMPORT_KIND = 'lakeside-zf-import'
export const ZF_IMPORT_VERSION = 1
export const ZF_IMPORT_HANDOFF_KEY = '__lakeside_zf_import_v1__'
export const ZF_MAX_SECTIONS = 20

const courseColors: CourseColor[] = ['blue', 'teal', 'purple', 'apricot']

export interface ZfTerm {
  xnm: string
  xqm: string
  zs?: string
  totalWeeks?: string
  weekStart?: string
  weekEnd?: string
  campus?: string
}

/** The page extracts only these fields; no HTML, cookie or student identity. */
export interface ZfRawRow {
  name: string
  code?: string
  teacher?: string
  day: string
  weekdayName?: string
  sections: string
  weeks: string
  location?: string
  campus?: string
}

export interface ZfImportPayload {
  kind: typeof ZF_IMPORT_KIND
  version: typeof ZF_IMPORT_VERSION
  status: 'progress' | 'complete' | 'error'
  message?: string
  term?: ZfTerm
  rows?: ZfRawRow[]
  failures?: string[]
  warnings?: string[]
}

export interface ZfImportedMeeting {
  day: number
  sections: number[]
  weeks: number[]
  location: string
}

export interface ZfImportedCourse {
  name: string
  code?: string
  teacher: string
  meetings: ZfImportedMeeting[]
}

export interface ValidatedZfImport {
  courses: ZfImportedCourse[]
  failures: string[]
  warnings?: string[]
  term: ZfTerm
}

export type ZfImportValidation =
  | { ok: true; value: ValidatedZfImport }
  | { ok: false; message: string }

export interface ZfSemesterDefaults {
  name: string
  monday: string
  weeks: number
  campus: string
}

export interface BuildZfScheduleOptions {
  monday: string
  semesterName: string
  semesterWeeks: number
  campus: string
  periods?: Period[]
  now?: Date
}

type UnknownRecord = Record<string, unknown>

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function cleanText(value: unknown, fallback = '', max = 120): string {
  if (typeof value !== 'string') return fallback
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) || fallback
}

function cleanFailures(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return [...new Set(value.map(item => cleanText(item, '', 180)).filter(Boolean))].slice(0, 100)
}

function hostMatches(value: string, host: string): boolean {
  try {
    const url = new URL(value)
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname.toLowerCase() === host
  } catch {
    return new RegExp(`^https?://${host.replace(/\./g, '\\.')}(?:[/?#]|$)`, 'i').test(value)
  }
}

/** Any jwglxt page on the school host can run the same-origin read. */
export function isZfUrl(value: string): boolean {
  return hostMatches(value, 'jw.fzfu.edu.cn')
}

/** The WebView also has to host the school's CAS page during login. */
export function isZfAuthUrl(value: string): boolean {
  return isZfUrl(value) || hostMatches(value, 'portal.fzfu.edu.cn')
}

export function isZfTimetablePage(value: string): boolean {
  try {
    const url = new URL(value)
    return isZfUrl(value) && /^\/jwglxt\/kbcx\/(?:xskbcx_cxXskbcxIndex|xskbcxMobile_cxTimeTableIndex)\.html$/i.test(url.pathname)
  } catch {
    return /^https?:\/\/jw\.fzfu\.edu\.cn\/jwglxt\/kbcx\/(?:xskbcx_cxXskbcxIndex|xskbcxMobile_cxTimeTableIndex)\.html(?:[/?#]|$)/i.test(value)
  }
}

export function isZfLoginPage(value: string): boolean {
  try {
    const url = new URL(value)
    return isZfUrl(value) && /^\/jwglxt\/xtgl\/login_slogin\.html$/i.test(url.pathname)
  } catch {
    return /^https?:\/\/jw\.fzfu\.edu\.cn\/jwglxt\/xtgl\/login_slogin\.html(?:[/?#]|$)/i.test(value)
  }
}

const DAY_MAP: Record<string, number> = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 7, 天: 7 }

export function parseZfDay(value: string): number {
  const text = cleanText(value, '', 20).replace(/\s+/g, '')
  const digit = text.match(/^0?([1-7])$/)
  if (digit) return Number(digit[1])
  const chinese = text.match(/^(?:星期|周|礼拜)?([一二三四五六日天])$/)
  if (chinese) return DAY_MAP[chinese[1]]
  throw new Error('星期格式无法识别')
}

export function parseZfSections(value: string): number[] {
  return parseNumbers(cleanText(value, '', 40), ZF_MAX_SECTIONS)
}

export function parseZfWeeks(value: string): number[] {
  return parseNumbers(cleanText(value, '', 120), MAX_TEACHING_WEEKS)
}

function meetingKey(value: Pick<ZfImportedMeeting, 'day' | 'sections' | 'weeks'>): string {
  return `${value.day}|${value.sections.join(',')}|${value.weeks.join(',')}`
}

function locationKey(value: string): string {
  return cleanText(value, '', 120).replace(/[\s\u00a0·,，、;；:：()（）[\]{}]/g, '').toLocaleLowerCase()
}

function unknownLocation(value: string): boolean {
  const key = locationKey(value)
  return !key || ['地点待确认', '待确认', '暂无', '未安排', '待定', '-'].includes(key)
}

function teacherPlaceholder(value: string): boolean {
  const normalized = value.replace(/\s+/g, '').toLocaleLowerCase()
  return !normalized || /^(?:教师待确认|待确认|暂无|未知|未安排|待定|请选择|主讲教师|授课教师|任课教师|教师|无|-|—|——)$/.test(normalized)
}

function courseNameKey(value: string): string {
  return cleanText(value, '', 100).replace(/\s+/g, '').toLocaleLowerCase()
}

function courseCodeKey(value: string | undefined): string {
  return cleanText(value, '', 80).replace(/[\s-]/g, '').toLocaleLowerCase()
}

function cloneMeeting(value: ZfImportedMeeting): ZfImportedMeeting {
  return { day: value.day, sections: [...value.sections], weeks: [...value.weeks], location: value.location }
}

function cloneCourse(value: ZfImportedCourse): ZfImportedCourse {
  return {
    name: value.name,
    ...(value.code ? { code: value.code } : {}),
    teacher: value.teacher,
    meetings: value.meetings.map(cloneMeeting),
  }
}

function meetingFromRow(row: ZfRawRow): ZfImportedMeeting | null {
  try {
    return {
      day: parseZfDay(row.day || row.weekdayName || ''),
      sections: parseZfSections(row.sections),
      weeks: parseZfWeeks(row.weeks),
      location: cleanText(row.location, '地点待确认', 120),
    }
  } catch {
    return null
  }
}

export function mergeZfCourses(rows: ZfRawRow[]): { courses: ZfImportedCourse[]; failures: string[] } {
  const courses: ZfImportedCourse[] = []
  const failures: string[] = []
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index]
    const name = cleanText(row?.name, '', 100)
    const code = cleanText(row?.code, '', 80)
    const teacher = cleanText(row?.teacher, '', 100)
    if (!name) { failures.push(`第 ${index + 1} 条课程安排缺少课程名称`); continue }
    const meeting = meetingFromRow(row)
    if (!meeting) { failures.push(`“${name}”的星期、节次或周次格式无法识别`); continue }
    const key = code
      ? `code:${courseCodeKey(code)}`
      : `name:${courseNameKey(name)}|teacher:${teacherPlaceholder(teacher) ? '*' : teacher}`
    let course = courses.find(item => {
      if (item.code && code) return courseCodeKey(item.code) === courseCodeKey(code)
      return !item.code && !code && `name:${courseNameKey(item.name)}|teacher:${teacherPlaceholder(item.teacher) ? '*' : item.teacher}` === key
    })
    if (!course) {
      course = { name, ...(code ? { code } : {}), teacher: teacherPlaceholder(teacher) ? '教师待确认' : teacher, meetings: [] }
      courses.push(course)
    }
    if (course.teacher === '教师待确认' && !teacherPlaceholder(teacher)) course.teacher = teacher
    const existing = course.meetings.find(item => meetingKey(item) === meetingKey(meeting))
    if (!existing) course.meetings.push(cloneMeeting(meeting))
    else if (unknownLocation(existing.location) && !unknownLocation(meeting.location)) existing.location = meeting.location
  }
  return { courses, failures }
}

function normalizeTerm(value: unknown): ZfTerm | null {
  if (!isRecord(value)) return null
  const xnm = cleanText(value.xnm, '', 20)
  const xqm = cleanText(value.xqm, '', 8)
  if (!xnm || !xqm) return null
  const zs = cleanText(value.zs, '', 4)
  const totalWeeks = cleanText(value.totalWeeks, '', 4)
  const weekStart = cleanText(value.weekStart, '', 10)
  const weekEnd = cleanText(value.weekEnd, '', 10)
  const campus = cleanText(value.campus, '', 60)
  return {
    xnm,
    xqm,
    ...(zs ? { zs } : {}),
    ...(totalWeeks ? { totalWeeks } : {}),
    ...(weekStart ? { weekStart } : {}),
    ...(weekEnd ? { weekEnd } : {}),
    ...(campus ? { campus } : {}),
  }
}

/** Validate the native payload before anything reaches storage. */
export function validateZfImportPayload(value: unknown): ZfImportValidation {
  if (!isRecord(value) || value.kind !== ZF_IMPORT_KIND || value.version !== ZF_IMPORT_VERSION || value.status !== 'complete') {
    return { ok: false, message: '读取结果来源不正确，请重新打开正方教务页面后再试。' }
  }
  const term = normalizeTerm(value.term)
  if (!term) return { ok: false, message: '没有读到学期参数（xnm/xqm），请确认已登录并打开课表页。' }
  if (!Array.isArray(value.rows)) return { ok: false, message: '教务页面没有返回课程安排。' }
  const rows: ZfRawRow[] = []
  const skipped: string[] = []
  for (let index = 0; index < Math.min(value.rows.length, 2000); index += 1) {
    const raw = value.rows[index]
    if (!isRecord(raw)) { skipped.push(`第 ${index + 1} 条课程安排格式不完整`); continue }
    const name = cleanText(raw.name, '', 100)
    const day = cleanText(raw.day, '', 20) || cleanText(raw.weekdayName, '', 20)
    const sections = cleanText(raw.sections, '', 40)
    const weeks = cleanText(raw.weeks, '', 120)
    if (!name || !day || !sections || !weeks) { skipped.push(`第 ${index + 1} 条课程安排缺少课程名、星期、节次或周次`); continue }
    rows.push({
      name,
      ...(cleanText(raw.code, '', 80) ? { code: cleanText(raw.code, '', 80) } : {}),
      ...(cleanText(raw.teacher, '', 100) ? { teacher: cleanText(raw.teacher, '', 100) } : {}),
      day,
      ...(cleanText(raw.weekdayName, '', 20) ? { weekdayName: cleanText(raw.weekdayName, '', 20) } : {}),
      sections,
      weeks,
      ...(cleanText(raw.location, '', 120) ? { location: cleanText(raw.location, '', 120) } : {}),
      ...(cleanText(raw.campus, '', 60) ? { campus: cleanText(raw.campus, '', 60) } : {}),
    })
  }
  const { courses, failures } = mergeZfCourses(rows)
  if (!courses.length) return { ok: false, message: '没有读到可保存的课程。请确认本学期已选课，且当前账号能打开课表页。' }
  const warnings = cleanFailures(value.warnings)
  return {
    ok: true,
    value: {
      courses,
      failures: [...new Set([...cleanFailures(value.failures), ...skipped, ...failures])].slice(0, 100),
      ...(warnings.length ? { warnings } : {}),
      term,
    },
  }
}

export function semesterNameFromTerm(term: ZfTerm): string {
  const raw = cleanText(term.xnm, '', 20)
  const year = /^\d{4}$/.test(raw) ? `${raw}-${Number(raw) + 1}` : raw
  const label = term.xqm === '3' || term.xqm === '1' ? '第一学期' : term.xqm === '12' || term.xqm === '2' ? '第二学期' : term.xqm === '16' ? '第三学期' : ''
  return [year, label].filter(Boolean).join(' ') || '当前学期'
}

function addDays(date: string, days: number): string {
  const base = new Date(`${date}T12:00:00+08:00`)
  return new Date(base.getTime() + days * 86400000).toISOString().slice(0, 10)
}

function mondayOf(date: string): string {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay() || 7
  return addDays(date, -(day - 1))
}

/** Derive the first teaching-week Monday from the page's current week and week start. */
export function mondayFromTerm(term: ZfTerm, now = new Date()): string {
  const zs = Number(term.zs)
  const weekStart = cleanText(term.weekStart, '', 10)
  if (/^\d{4}-\d{2}-\d{2}$/.test(weekStart)) {
    const monday = mondayOf(weekStart)
    return Number.isInteger(zs) && zs >= 1 ? addDays(monday, -(zs - 1) * 7) : monday
  }
  const todayMonday = mondayOf(chinaDate(now))
  return Number.isInteger(zs) && zs >= 1 ? addDays(todayMonday, -(zs - 1) * 7) : todayMonday
}

export function maxImportedWeek(courses: ZfImportedCourse[]): number {
  let max = 0
  for (const course of courses) for (const meeting of course.meetings) for (const week of meeting.weeks) max = Math.max(max, week)
  return max
}

export function defaultZfSemester(imported: ValidatedZfImport, now = new Date()): ZfSemesterDefaults {
  const declared = Number(imported.term.totalWeeks)
  const zs = Number(imported.term.zs)
  const weeks = Math.max(
    Number.isInteger(declared) && declared > 0 ? declared : 0,
    Number.isInteger(zs) && zs > 0 ? zs : 0,
    maxImportedWeek(imported.courses),
    1,
  )
  return {
    name: semesterNameFromTerm(imported.term),
    monday: mondayFromTerm(imported.term, now),
    weeks: Math.min(MAX_TEACHING_WEEKS, weeks),
    campus: cleanText(imported.term.campus, '', 60) || FZFU_CAMPUS,
  }
}

export function unknownSectionsFor(courses: ZfImportedCourse[], periods: Period[]): number[] {
  const known = new Set(periods.map(period => period.section))
  const unknown = new Set<number>()
  for (const course of courses) for (const meeting of course.meetings) for (const section of meeting.sections) if (!known.has(section)) unknown.add(section)
  return [...unknown].sort((a, b) => a - b)
}

function normalizePeriods(value: Period[] | undefined): Period[] {
  const source = value && value.length ? value : FZFU_PERIODS
  const sections = new Set<number>()
  const periods = source.map(period => ({ section: period.section, start: period.start, end: period.end }))
  for (const period of periods) {
    if (!Number.isInteger(period.section) || period.section < 1 || period.section > ZF_MAX_SECTIONS || sections.has(period.section)) throw new Error('作息时间存在重复或非法节次。')
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(period.start) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(period.end) || period.start >= period.end) throw new Error('作息时间格式应为 HH:MM，且开始时间早于结束时间。')
    sections.add(period.section)
  }
  return periods.sort((a, b) => a.section - b.section)
}

export function buildScheduleFromZfImport(imported: ValidatedZfImport, options: BuildZfScheduleOptions): Schedule {
  const monday = cleanText(options.monday, '', 10), name = cleanText(options.semesterName, '', 60), campus = cleanText(options.campus, '', 60), weeks = options.semesterWeeks
  if (!isMonday(monday)) throw new Error('第一教学周起始日应填写为周一，例如 2026-08-31。')
  if (!name) throw new Error('请填写学期名称。')
  if (!campus) throw new Error('请填写校区。')
  if (!Number.isInteger(weeks) || weeks < 1 || weeks > MAX_TEACHING_WEEKS) throw new Error(`教学周数应在 1–${MAX_TEACHING_WEEKS} 之间。`)
  const periods = normalizePeriods(options.periods)
  const courses: Course[] = [], meetings: Meeting[] = []
  let meetingIndex = 0
  imported.courses.forEach((course, courseIndex) => {
    const courseId = `zf-course-${courseIndex + 1}`
    courses.push({
      id: courseId,
      name: course.name,
      ...(course.code ? { code: course.code } : {}),
      teacher: course.teacher,
      color: courseColors[courseIndex % courseColors.length],
      origin: 'zf',
    })
    for (const meeting of course.meetings) {
      if (meeting.weeks.some(week => week > weeks)) throw new Error(`“${course.name}”包含第 ${Math.max(...meeting.weeks)} 周，请先把教学周数调整为足够的数值。`)
      meetingIndex += 1
      meetings.push({ id: `zf-meeting-${meetingIndex}`, courseId, day: meeting.day, sections: [...meeting.sections], weeks: [...meeting.weeks], location: meeting.location })
    }
  })
  const now = options.now || new Date()
  return {
    version: 1,
    semester: { id: `zf-${monday}-${now.getTime()}`, name, monday, weeks, campus, confirmed: true },
    courses,
    meetings,
    periods,
    importedAt: now.toISOString(),
  }
}

export function cloneZfCourses(courses: ZfImportedCourse[]): ZfImportedCourse[] {
  return courses.map(cloneCourse)
}

export function cloneZfPeriods(periods: Period[]): Period[] {
  return clonePeriods(periods)
}
