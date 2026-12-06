import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { FZFU_PERIODS } from '../src/data/periods'
import { demoPeriods } from '../src/data/demo'
import {
  buildScheduleFromZfImport,
  validateZfImportPayload,
  ZF_IMPORT_KIND,
  ZF_IMPORT_VERSION,
  type ZfRawRow,
} from '../src/import/zf'
import {
  PERIOD_SETTINGS_KEY,
  clearPeriodSettings,
  readPeriodSettings,
  validatePeriods,
  writePeriodSettings,
} from '../src/services/period-settings'
import { syncSavedWidgetSchedule } from '../src/services/widget-sync'
import { useScheduleStore } from '../src/stores/schedule'

vi.mock('../src/services/widget-sync', () => ({ syncSavedWidgetSchedule: vi.fn(() => Promise.resolve()) }))

const fixture = JSON.parse(readFileSync(new URL('./fixtures/zf-sample.sanitized.json', import.meta.url), 'utf8')) as {
  term: { xnm: string; xqm: string; zs: string; totalWeeks: string; weekStart: string; weekEnd: string; campus: string }
  rows: ZfRawRow[]
}

function zfSchedule() {
  const result = validateZfImportPayload({
    kind: ZF_IMPORT_KIND,
    version: ZF_IMPORT_VERSION,
    status: 'complete',
    term: fixture.term,
    rows: fixture.rows,
  })
  if (!result.ok) throw new Error(result.message)
  return buildScheduleFromZfImport(result.value, {
    monday: '2026-08-31',
    semesterName: '2026-2027 第一学期',
    semesterWeeks: 20,
    campus: '长乐校区',
    now: new Date('2026-12-07T12:00:00+08:00'),
  })
}

function storageHarness(schedule = zfSchedule()) {
  const data = new Map<string, string>()
  data.set('lakeside:schedule:v1', JSON.stringify(schedule))
  const write = vi.fn((key: string, value: string) => { data.set(key, value) })
  const remove = vi.fn((key: string) => { data.delete(key) })
  vi.stubGlobal('uni', {
    getStorageSync: (key: string) => data.get(key) ?? '',
    setStorageSync: write,
    removeStorageSync: remove,
  })
  setActivePinia(createPinia())
  return { store: useScheduleStore(), data, write, remove, schedule }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('作息表校验', () => {
  it('接受本校 11 节预设', () => {
    expect(validatePeriods(FZFU_PERIODS)).toEqual(FZFU_PERIODS)
  })

  it('拒绝不连续、重复、倒置和非法时间', () => {
    expect(validatePeriods([{ section: 1, start: '08:00', end: '08:45' }, { section: 3, start: '09:00', end: '09:45' }])).toBeNull()
    expect(validatePeriods([{ section: 1, start: '08:00', end: '08:45' }, { section: 1, start: '09:00', end: '09:45' }])).toBeNull()
    expect(validatePeriods([{ section: 1, start: '09:00', end: '08:45' }])).toBeNull()
    expect(validatePeriods([{ section: 1, start: '8:00', end: '08:45' }])).toBeNull()
    expect(validatePeriods([{ section: 1, start: '08:00', end: '24:00' }])).toBeNull()
    expect(validatePeriods([])).toBeNull()
  })

  it('按节次排序并往返存储', () => {
    const data = new Map<string, string>()
    vi.stubGlobal('uni', {
      getStorageSync: (key: string) => data.get(key) ?? '',
      setStorageSync: (key: string, value: string) => { data.set(key, value) },
      removeStorageSync: (key: string) => { data.delete(key) },
    })
    const reversed = [...FZFU_PERIODS].reverse()
    expect(writePeriodSettings(reversed)).toBe(true)
    expect(readPeriodSettings()?.periods).toEqual(FZFU_PERIODS)
    expect(clearPeriodSettings()).toBe(true)
    expect(readPeriodSettings()).toBeNull()
  })

  it('存储内容损坏时按无自定义处理', () => {
    const data = new Map<string, string>([[PERIOD_SETTINGS_KEY, '{"version":1,"customized":true,"periods":[{"section":1}]}']])
    vi.stubGlobal('uni', { getStorageSync: (key: string) => data.get(key) ?? '', setStorageSync: vi.fn(), removeStorageSync: vi.fn() })
    expect(readPeriodSettings()).toBeNull()
  })
})

describe('作息设置与课表存储', () => {
  it('导入的正方课表保留 11 节，不再被国科大 13 节覆盖', () => {
    const { store } = storageHarness()
    expect(store.isDemo).toBe(false)
    expect(store.schedule.periods).toEqual(FZFU_PERIODS)
    expect(store.periodsCustomized).toBe(false)
  })

  it('保存自定义作息时同时写入课表和独立作息键，重启后仍生效', () => {
    const { store, data } = storageHarness()
    const edited = FZFU_PERIODS.map((period, index) => index === 0 ? { ...period, start: '08:00' } : { ...period })
    expect(store.updatePeriods(edited)).toBe(true)
    expect(store.schedule.periods[0].start).toBe('08:00')
    expect(store.periodsCustomized).toBe(true)
    expect(JSON.parse(data.get('lakeside:schedule:v1')!).periods[0].start).toBe('08:00')
    expect(JSON.parse(data.get(PERIOD_SETTINGS_KEY)!).periods[0].start).toBe('08:00')
    expect(syncSavedWidgetSchedule).toHaveBeenCalledWith(store.schedule)

    setActivePinia(createPinia())
    const restarted = useScheduleStore()
    expect(restarted.schedule.periods[0].start).toBe('08:00')
    expect(restarted.periodsCustomized).toBe(true)
  })

  it('恢复本校预设会清掉覆盖并回到 08:25', () => {
    const { store, data, remove } = storageHarness()
    expect(store.updatePeriods(FZFU_PERIODS.map(period => ({ ...period, start: '08:00' })))).toBe(true)
    expect(store.resetPeriods()).toBe(true)
    expect(store.schedule.periods).toEqual(FZFU_PERIODS)
    expect(store.periodsCustomized).toBe(false)
    expect(data.has(PERIOD_SETTINGS_KEY)).toBe(false)
    expect(remove).toHaveBeenCalledWith(PERIOD_SETTINGS_KEY)
    setActivePinia(createPinia())
    expect(useScheduleStore().schedule.periods).toEqual(FZFU_PERIODS)
  })

  it('非法作息直接抛错，不写入任何键', () => {
    const { store, write } = storageHarness()
    write.mockClear()
    expect(() => store.updatePeriods([{ section: 1, start: '09:00', end: '08:00' }])).toThrow('作息时间格式不正确')
    expect(write).not.toHaveBeenCalled()
  })

  it('作息键写入失败时回滚课表并报告保存异常', () => {
    const { store, write, data } = storageHarness()
    const previous = store.schedule
    write.mockImplementation((key: string, value: string) => {
      if (key === PERIOD_SETTINGS_KEY) throw new Error('disk full')
      data.set(key, value)
    })
    expect(store.updatePeriods(FZFU_PERIODS.map(period => ({ ...period, start: '08:00' })))).toBe(false)
    expect(store.schedule).toBe(previous)
    expect(store.saveStatus.tone).toBe('alert')
    expect(JSON.parse(data.get('lakeside:schedule:v1')!).periods[0].start).toBe('08:25')
  })

  it('新导入按来源选择预设：正方 11 节、国科大 13 节，自定义优先', () => {
    const { store } = storageHarness()
    expect(store.importPeriods('zf')).toEqual(FZFU_PERIODS)
    expect(store.importPeriods('ucas')).toEqual(demoPeriods)
    store.updatePeriods(FZFU_PERIODS.map(period => ({ ...period, start: '08:00' })))
    expect(store.importPeriods('ucas')[0].start).toBe('08:00')
  })
})
