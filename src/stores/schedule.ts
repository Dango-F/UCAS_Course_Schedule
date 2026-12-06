import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { demoPeriods, makeDemo, type Scenario } from '../data/demo'
import { FZFU_PERIODS, clonePeriods } from '../data/periods'
import { clearPeriodSettings, readPeriodSettings, validatePeriods, writePeriodSettings } from '../services/period-settings'
import { isMonday, isSchedule, MAX_TEACHING_WEEKS, teachingWeek, tilesForWeek, type Period, type Schedule } from '../domain/schedule'
import { syncSavedWidgetSchedule } from '../services/widget-sync'

const STORAGE_KEY = 'lakeside:schedule:v1'
type StorageReadState = 'missing' | 'valid' | 'invalid'

let initialStorageState: StorageReadState = 'missing'

function readStoredSchedule(): Schedule | null {
  try {
    const raw = uni.getStorageSync(STORAGE_KEY)
    if (raw === null || raw === undefined || raw === '') {
      initialStorageState = 'missing'
      return null
    }
    const value = typeof raw === 'string' ? JSON.parse(raw) : raw
    if (!isSchedule(value)) {
      initialStorageState = 'invalid'
      return null
    }
    // A saved schedule keeps the period table it was imported with. A user
    // override lives in its own key so changing it never rewrites course data.
    const settings = readPeriodSettings()
    initialStorageState = 'valid'
    return { ...value, periods: settings ? clonePeriods(settings.periods) : value.periods.map(period => ({ ...period })) }
  } catch {
    initialStorageState = 'invalid'
    return null
  }
}

function writeStoredSchedule(schedule: Schedule): boolean {
  try {
    uni.setStorageSync(STORAGE_KEY, JSON.stringify(schedule))
    return true
  } catch {
    return false
  }
}

export const useScheduleStore = defineStore('schedule', () => {
  const storedSchedule = readStoredSchedule()
  const schedule = ref<Schedule>(storedSchedule || makeDemo('normal'))
  const scenario = ref<Scenario>('normal')
  const isDemo = ref(!storedSchedule)
  const storageIssue = ref(initialStorageState === 'invalid')
  const periodsCustomized = ref(Boolean(readPeriodSettings()))
  const week = ref(1)
  const reducedMotion = ref(false)
  // Controls whether the timetable cards include the teacher line. Keep it
  // enabled by default so existing imported schedules retain their current
  // presentation until the user changes the preference.
  const showTeachers = ref(true)
  // Match the existing session-scoped display preferences. Hiding this line
  // must not remove the assessment metadata from course details or storage.
  const showExams = ref(true)
  // Keep the timetable cards compact by default. Full section details remain
  // available in the course detail sheet.
  const showSections = ref(false)
  const currentWeek = computed(() => teachingWeek(schedule.value.semester.monday, new Date()))
  const tiles = computed(() => tilesForWeek(schedule.value, week.value))
  const saveStatus = computed(() => {
    if (storageIssue.value) return { tone: 'alert' as const, label: '保存异常', description: '课表最近一次本地保存失败，请打开设置后重新导入或保存。' }
    if (isDemo.value) return { tone: 'alert' as const, label: '未保存', description: '当前为示例课表，尚未保存真实教务课表。' }
    if (!schedule.value.semester.confirmed) return { tone: 'alert' as const, label: '待确认', description: '学期信息尚未确认，请打开设置核对学期起始日。' }
    if (Boolean(schedule.value.courses.length) !== Boolean(schedule.value.meetings.length)) return { tone: 'alert' as const, label: '数据异常', description: '课表缺少课程或上课安排，请重新从教务导入。' }
    if (!schedule.value.importedAt || Number.isNaN(Date.parse(schedule.value.importedAt))) return { tone: 'alert' as const, label: '数据异常', description: '课表导入时间无效，请重新从教务导入。' }
    if (schedule.value.meetings.some(meeting => !schedule.value.courses.some(course => course.id === meeting.courseId))) return { tone: 'alert' as const, label: '数据异常', description: '课表存在无对应课程的上课安排，请重新从教务导入。' }
    return { tone: 'healthy' as const, label: '已保存', description: '课表已正常保存到此设备。' }
  })
  function currentWeekFor(value: Schedule): number { return Math.min(value.semester.weeks, Math.max(1, teachingWeek(value.semester.monday, new Date()))) }
  week.value = currentWeekFor(schedule.value)
  function setWeek(value: number) { week.value = Math.min(schedule.value.semester.weeks, Math.max(1, value)) }
  function importPeriods(origin: string | undefined): Period[] {
    const settings = readPeriodSettings()
    if (settings) return clonePeriods(settings.periods)
    return clonePeriods(origin === 'ucas' ? demoPeriods : FZFU_PERIODS)
  }
  function updatePeriods(value: Period[]): boolean {
    const periods = validatePeriods(value)
    if (!periods) throw new Error('作息时间格式不正确：请按 HH:MM 填写，开始时间早于结束时间，节次从 1 开始连续排列。')
    const current = schedule.value
    const next = { ...current, periods }
    if (isDemo.value) {
      schedule.value = next
      return true
    }
    if (!writeStoredSchedule(next)) { storageIssue.value = true; return false }
    if (!writePeriodSettings(periods)) {
      writeStoredSchedule(current)
      storageIssue.value = true
      return false
    }
    schedule.value = next
    storageIssue.value = false
    periodsCustomized.value = true
    void syncSavedWidgetSchedule(next)
    return true
  }
  function resetPeriods(): boolean {
    const current = schedule.value
    const next = { ...current, periods: clonePeriods(FZFU_PERIODS) }
    if (isDemo.value) {
      schedule.value = next
      periodsCustomized.value = false
      return true
    }
    if (!writeStoredSchedule(next)) { storageIssue.value = true; return false }
    if (!clearPeriodSettings()) {
      writeStoredSchedule(current)
      storageIssue.value = true
      return false
    }
    schedule.value = next
    storageIssue.value = false
    periodsCustomized.value = false
    void syncSavedWidgetSchedule(next)
    return true
  }
  function resetScenario(value: Scenario) { scenario.value = value; isDemo.value = true; schedule.value = makeDemo(value); week.value = currentWeekFor(schedule.value) }
  function goCurrent() { setWeek(currentWeek.value) }
  function replaceSchedule(value: Schedule): boolean {
    if (!isSchedule(value)) { storageIssue.value = true; return false }
    if (!writeStoredSchedule(value)) { storageIssue.value = true; return false }
    schedule.value = value
    isDemo.value = false
    storageIssue.value = false
    scenario.value = 'normal'
    week.value = currentWeekFor(value)
    void syncSavedWidgetSchedule(value)
    return true
  }
  function persistCurrent(): boolean {
    if (isDemo.value) return false
    const ok = writeStoredSchedule(schedule.value)
    storageIssue.value = !ok
    if (ok) void syncSavedWidgetSchedule(schedule.value)
    return ok
  }
  function commitScheduleEdit(value: Schedule): boolean {
    if (!isSchedule(value)) return false
    if (!isDemo.value && !writeStoredSchedule(value)) { storageIssue.value = true; return false }
    schedule.value = value
    if (!isDemo.value) {
      storageIssue.value = false
      void syncSavedWidgetSchedule(value)
    }
    return true
  }
  function applyCourseEdit(value: Schedule): boolean {
    return value.semester === schedule.value.semester && commitScheduleEdit(value)
  }
  function updateSemesterTiming(monday: string, weeks: number): boolean {
    if (!isMonday(monday)) throw new Error('请选择第一教学周的周一。')
    if (!Number.isInteger(weeks) || weeks < 1 || weeks > MAX_TEACHING_WEEKS) {
      throw new Error(`教学周总数须为 1–${MAX_TEACHING_WEEKS} 之间的整数。`)
    }
    const current = schedule.value
    const lastScheduledWeek = current.meetings.reduce((last, meeting) => Math.max(last, ...meeting.weeks), 1)
    if (weeks < current.semester.weeks && weeks < lastScheduledWeek) {
      throw new Error(`课表已有第 ${lastScheduledWeek} 周的安排，请至少保留 ${lastScheduledWeek} 周。`)
    }
    const next = { ...current, semester: { ...current.semester, monday, weeks, confirmed: current.semester.confirmed || !isDemo.value } }
    if (!commitScheduleEdit(next)) return false
    if (monday !== current.semester.monday) week.value = currentWeekFor(next)
    else setWeek(week.value)
    return true
  }
  function reconcileWidgets(force = false): Promise<void> {
    const saved = readStoredSchedule()
    // A corrupt primary store must not silently overwrite a previously valid native cache.
    if (!saved && initialStorageState === 'invalid') return Promise.resolve()
    return syncSavedWidgetSchedule(saved, force)
  }
  return { schedule, scenario, isDemo, week, reducedMotion, showTeachers, showExams, showSections, currentWeek, tiles, saveStatus, periodsCustomized, setWeek, resetScenario, goCurrent, replaceSchedule, persistCurrent, applyCourseEdit, updateSemesterTiming, updatePeriods, resetPeriods, importPeriods, reconcileWidgets }
})
