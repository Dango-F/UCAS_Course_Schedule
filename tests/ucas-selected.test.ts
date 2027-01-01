import { runInNewContext } from 'node:vm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { UcasImportSession, type UcasImportSessionHost } from '../src/import/ucas-import-session'
import {
  buildScheduleFromUcasImport, currentUcasTerm, isUcasCourseSiteUrl, isUcasCourseUrl, isUcasSelectedCourseUrl,
  mergeUcasImportedCourses, validateUcasImportPayload, UCAS_IMPORT_KIND, UCAS_IMPORT_VERSION,
  UCAS_SELECTED_COURSE_URL as selected, validateUcasDetailLinks, type ValidatedUcasImport,
} from '../src/import/ucas'

const main = 'https://xkgodj.ucas.ac.cn/courseManage/main'
const grid = 'https://xkgodj.ucas.ac.cn/course/personSchedule'
const time = (id: number) => 'https://jwxk.ucas.ac.cn/course/coursetime/' + id
const outline = (id: number) => 'https://jwcg.ucas.ac.cn/public/courseOutlines?courseId=' + id
const autumn = '2026—2027学年(秋)第一学期'
const spring = '2026—2027学年（春）第二学期'

function anchor(textContent: string, href: string) {
  return { textContent, getAttribute: (key: string) => key === 'href' ? href : null }
}
function row(values: string[], links: Record<number, string> = {}) {
  const cells = values.map((innerText, i) => ({
    innerText, querySelectorAll: () => links[i] ? [anchor(innerText, links[i])] : [],
  }))
  return { querySelectorAll: (key: string) => key === 'th, td' ? cells : [] }
}
type MenuItem = ReturnType<typeof anchor> & { click?(): void }
function page(innerText: string, rows: ReturnType<typeof row>[] = [], menu: string | (() => MenuItem[]) = '') {
  const table = { querySelectorAll: (key: string) => key === 'tr' ? rows : [] }
  return {
    body: { innerText, appendChild() {} },
    addEventListener() {}, getElementById: () => null, createElement: () => ({ style: {} }),
    querySelector: () => null,
    querySelectorAll: (key: string) => key === 'table' ? [table] : key === 'tr' ? rows :
      key.startsWith('a, button') && menu ? typeof menu === 'function' ? menu() : [anchor('已选课程', menu)] : [],
  }
}
function course(id: number, code = 'COURSE-01', term = autumn) {
  return row(['1', code, '计算方法', '0.50', '否', term, '查看'], {
    1: outline(id), 2: '/course/coursetime/' + id, 6: '/course/coursetime/999999',
  })
}
function roster(...entries: ReturnType<typeof row>[]) {
  return page('已选择的课程', [
    row(['序号', '课程编码', '课程名称', '学分', '学位课', '学期', '考试时间']), ...entries,
  ])
}
function timetable(term = autumn) {
  return page('课程时间地点信息\n课程名称：计算方法\n' + term + '：', [
    row(['上课时间', '星期三：第10、11、12节。']), row(['上课地点', '教三楼204']), row(['上课周次', '2、3、4、5、8、9、10、11、12、13、14、15']),
    row(['上课时间', '星期三：第10、11、12节。']), row(['上课地点', '教三楼204']), row(['上课周次', '17']),
    row(['上课时间', '星期六：第10、11、12节。']), row(['上课地点', '教二楼103']), row(['上课周次', '6']),
  ])
}
function syllabus(code: string, teacher: string) {
  return page('课程大纲\n计算方法\n课程编码： ' + code + ' 英文名称： Methods 课时： 10 学分： 0.5 课程属性： 选修课 主讲教师： ' + teacher + '\n教学目的与要求\n第1节 2.0学时')
}

// Run the actual injected scripts and handoff poller across document changes.
function start(pages: Record<string, ReturnType<typeof page>>, first = main, target = '2026秋') {
  let url = first, handoff: unknown
  const visits: string[] = []
  const onResult = vi.fn<[ValidatedUcasImport], void>()
  const setError = vi.fn()
  const popup = vi.fn()
  const pageHide = new Set<() => void>()
  const newWindow = () => ({
    addEventListener(type: string, listener: () => void) { if (type === 'pagehide') pageHide.add(listener) },
    removeEventListener(type: string, listener: () => void) { if (type === 'pagehide') pageHide.delete(listener) },
    open: popup, plus: { storage: { setItem: (_key: string, value: string) => { handoff = JSON.parse(value) } } },
  })
  let window = newWindow()
  const webview = {
    getURL: () => url,
    loadURL(next: string) {
      pageHide.forEach(listener => listener())
      pageHide.clear()
      visits.push(next)
      url = next
      window = newWindow()
      setTimeout(() => pages[next] ? session.handleLoaded(webview) : session.handleWebError(), 1)
    },
    evalJS(script: string) {
      const location = new URL(url)
      runInNewContext(script, {
        location: Object.assign(location, { assign: webview.loadURL }), document: pages[url],
        window,
        URL, Promise, setTimeout, clearTimeout,
      })
    },
  }
  const host: UcasImportSessionHost = {
    getWebview: () => webview, targetTerm: () => target,
    isCourseUrl: url => isUcasCourseSiteUrl(url) || isUcasCourseUrl(url),
    isPersonalSchedulePage: url => url === grid, isSelectedCoursePage: isUcasSelectedCourseUrl,
    isCourseEntryPage: isUcasCourseSiteUrl, isSepPage: url => url.startsWith('https://sep.ucas.ac.cn/'),
    isSepPortalPage: url => url.startsWith('https://sep.ucas.ac.cn/portal/site/'),
    installPortalDocumentStartScript() {}, removePortalDocumentStartScript() {},
    readHandoff: () => handoff, clearHandoff() { handoff = undefined }, handoffAvailable: () => true,
    setReading() {}, setProgress() {}, setStatus() {}, setError, onResult,
  }
  const session = new UcasImportSession(host)
  session.start()
  return { visits, onResult, setError, session, webview, popup, currentWindow: () => window }
}

describe('从已选课程读取在读学期', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('跨年时沿用秋季，优先使用仍在教学周内的校历', () => {
    const saved = { id: 's1', name: '秋季学期', monday: '2026-08-31', weeks: 24, confirmed: true, campus: '校区' }
    expect(currentUcasTerm(undefined, new Date('2027-01-01T00:05:00+08:00')).key).toBe('2026秋')
    expect(currentUcasTerm(saved, new Date('2027-02-01T04:00:00Z'))).toMatchObject({ key: '2026秋', monday: saved.monday, weeks: 24 })
    expect(currentUcasTerm(saved, new Date('2027-03-15T04:00:00Z')).key).toBe('2027春')
  })
  it.each([main, grid])('从 %s 自动进入已选课程，跳过预选、重复行、其他学期及考试时间', async first => {
    const data = {
      [first]: page('2027年春季学期的个人课表\n提示：秋季学期学习时间为2026年9月起'),
      [selected]: roster(course(101), course(101), course(102, 'COURSE-01', spring)),
      [time(101)]: timetable(), [outline(101)]: page(''),
    }
    const result = start(data, first)
    setTimeout(() => { data[outline(101)].body.innerText = syllabus('COURSE-01', '李老师').body.innerText }, 900)
    await vi.advanceTimersByTimeAsync(12000)
    expect(result.visits).toEqual([selected, time(101), outline(101)])
    expect(result.onResult).toHaveBeenCalledOnce()
    const { courses, failures } = result.onResult.mock.calls[0][0]
    expect(failures).toEqual([])
    expect(courses).toHaveLength(1)
    expect(courses[0]).toMatchObject({ name: '计算方法', code: 'COURSE-01', credits: 0.5, isDegreeCourse: false, teacher: '李老师' })
    expect(courses[0].exam).toBeUndefined()
    expect(courses[0].meetings).toEqual([
      { day: 3, sections: [10, 11, 12], weeks: [2, 3, 4, 5, 8, 9, 10, 11, 12, 13, 14, 15], location: '教三楼204' },
      { day: 3, sections: [10, 11, 12], weeks: [17], location: '教三楼204' },
      { day: 6, sections: [10, 11, 12], weeks: [6], location: '教二楼103' },
    ])
  })
  it.each([
    ['硕士学位英语（慕课学习）', true],
    ['硕士学位英语 ( 慕课学习 )', false],
    ['硕士英语慕课学习', true],
  ] as const)('没有固定时段的 %s 保留课程和学分，不提示未完整读取', async (name, hasLink) => {
    const mooc = row(['2', 'EN-201', name, '3.00', '是', autumn, '查看'], hasLink ? { 2: time(202) } : {})
    const result = start({
      [selected]: roster(course(101), mooc),
      [time(101)]: timetable(), [outline(101)]: syllabus('COURSE-01', '李老师'),
      [time(202)]: page('课程时间地点信息\n课程名称：' + name + '\n' + autumn),
    }, selected)
    await vi.advanceTimersByTimeAsync(12000)
    const [preview] = result.onResult.mock.calls[0]
    expect(preview.failures).toEqual([])
    expect(preview.courses).toHaveLength(2)
    expect(preview.courses[1]).toMatchObject({ name, code: 'EN-201', isDegreeCourse: true, credits: 3, teacher: '', meetings: [] })
    const saved = buildScheduleFromUcasImport(preview, { monday: '2026-08-31', semesterName: '秋季学期', semesterWeeks: 20, campus: '雁栖湖' })
    expect(saved.courses[1]).toMatchObject({ name, credits: 3 })
    expect(saved.meetings.every(item => item.courseId === saved.courses[0].id)).toBe(true)
  })
  it('普通硕士英语和其他慕课缺少安排时仍有提示', async () => {
    const result = start({
      [selected]: roster(course(101),
        row(['2', 'EN-201', '硕士学位英语（慕课学习）', '3', '是', autumn, '查看']),
        row(['3', 'EN-101', '硕士学位英语', '2', '是', autumn, '查看'], { 2: time(303) }),
        row(['4', 'ETH-01', '工程伦理（慕课学习）', '1', '否', autumn, '查看'])),
      [time(101)]: timetable(), [outline(101)]: syllabus('COURSE-01', '李老师'),
      [time(303)]: page('未排课'),
    }, selected)
    await vi.advanceTimersByTimeAsync(12000)
    expect(result.onResult.mock.calls[0][0].failures).toEqual([
      expect.stringContaining('硕士学位英语：'), expect.stringContaining('工程伦理（慕课学习）：'),
    ])
  })
  it('个人课表校验和合并保留英语慕课，也保留明确给出的时段', () => {
    const mooc = { name: '硕士学位英语（慕课学习）', code: 'EN-201', credits: 3, meetings: [] }
    const meeting = { day: 5, sections: [1], weeks: [7], location: '教一楼101' }
    const result = validateUcasImportPayload({
      kind: UCAS_IMPORT_KIND, version: UCAS_IMPORT_VERSION, status: 'complete',
      courses: [mooc, { name: '计算方法', meetings: [meeting] }],
    })
    if (!result.ok) throw new Error(result.message)
    expect(result.value.failures).toEqual([])
    expect(mergeUcasImportedCourses(result.value.courses)[0]).toMatchObject(mooc)
    const merged = mergeUcasImportedCourses([...result.value.courses, { ...mooc, teacher: '李老师', meetings: [meeting] }])
    expect(merged[0]).toMatchObject({ teacher: '李老师', meetings: [meeting] })
  })
  it('已在名单页时直接读取，同名不同班按编码核对大纲，缺失教师不影响时段', async () => {
    const result = start({
      [selected]: roster(course(101), course(102, 'COURSE-02'), course(103, 'COURSE-03')),
      [time(101)]: timetable(), [outline(101)]: syllabus('COURSE-02', '其他班教师'),
      [time(102)]: timetable(), [outline(102)]: syllabus('COURSE-02', '张老师'),
      [time(103)]: timetable(),
    }, selected)
    await vi.advanceTimersByTimeAsync(12000)
    expect(result.visits[0]).toBe(time(101))
    const { courses } = result.onResult.mock.calls[0][0]
    expect(courses.map(item => [item.code, item.teacher, item.meetings.length])).toEqual([
      ['COURSE-01', '教师待确认', 3], ['COURSE-02', '张老师', 3], ['COURSE-03', '教师待确认', 3],
    ])
  })
  it.each([
    'http://sep.ucas.ac.cn/portal/site/226/course',
    'https://sep.ucas.ac.cn//portal/site/226/course',
    'https://sep.ucas.ac.cn/portal/site/226/course',
  ])('首次从真实侧栏的 SEP 入口进入，保留站内路径并强制 HTTPS（%s）', async href => {
    const suffix = '?source=sidebar#selection'
    const portal = 'https://sep.ucas.ac.cn/portal/site/226/course' + suffix
    const click = vi.fn()
    const result = start({
      [main]: page('选修课程\n已选课程\n已选择的课程', [], () => [
        { ...anchor('已选课程', href + suffix), click },
      ]),
      [portal]: page('正在进入选课系统'), [grid]: page('2027年春季学期的个人课表'),
      [selected]: roster(course(101)), [time(101)]: timetable(), [outline(101)]: syllabus('COURSE-01', '李老师'),
    })
    await vi.advanceTimersByTimeAsync(2000)
    expect(result.visits).toEqual([portal])
    expect(click).not.toHaveBeenCalled()
    result.webview.loadURL(selected)
    await vi.advanceTimersByTimeAsync(10000)
    expect(result.visits).toEqual([portal, selected, time(101), outline(101)])
    expect(result.onResult).toHaveBeenCalledOnce()
  })
  it.each(['#', 'javascript:void(0);', selected])('首次登录通过菜单事件进入，原链接为 %s', async href => {
    const handoff = 'https://sep.ucas.ac.cn/portal/site/course'
    const click = vi.fn(() => {
      setTimeout(() => result.currentWindow().open(handoff, '_blank'), 90)
    })
    let ready = false
    const pages: Record<string, ReturnType<typeof page>> = {
      [main]: page('2027年春季学期', [], () => ready ? [{ ...anchor(' 已选\n课程 ', href), click }] : []),
      [grid]: page('2027年春季学期的个人课表'), [handoff]: page('正在跳转'),
      [selected]: page('请重新登录'), [time(101)]: timetable(), [outline(101)]: syllabus('COURSE-01', '李老师'),
    }
    const result = start(pages)
    setTimeout(() => { ready = true }, 550)
    await vi.advanceTimersByTimeAsync(1000)
    expect(click).toHaveBeenCalledOnce()
    expect(result.visits).toEqual([handoff])
    expect(result.popup).not.toHaveBeenCalled()
    pages[selected] = roster(course(101))
    result.webview.loadURL(selected)
    await vi.advanceTimersByTimeAsync(20000)
    expect(result.visits).toEqual([handoff, selected, time(101), outline(101)])
    expect(result.onResult).toHaveBeenCalledOnce()
    expect(result.setError.mock.calls).toEqual([['']])
  })
  it('刚进入系统就点读取，等新首页加载并展开侧栏一次，慢跳转仍能完成', async () => {
    const login = 'https://jwxk.ucas.ac.cn/redirect'
    let expanded = false
    const expand = vi.fn(() => { expanded = true })
    const open = vi.fn((): void => { result.webview.loadURL(login) })
    const pages = {
      [main]: page('载入中'), [login]: page('正在跳转'), [selected]: roster(course(101)),
      [time(101)]: timetable(), [outline(101)]: syllabus('COURSE-01', '李老师'),
    }
    const result = start(pages)
    pages[main] = page('选课系统', [], () => expanded
      ? [{ ...anchor('已选课程', login), click: open }]
      : [{ ...anchor('选修课程', '#'), click: expand }])
    await vi.advanceTimersByTimeAsync(500)
    result.webview.loadURL(main)
    await vi.advanceTimersByTimeAsync(10)
    result.session.handleLoaded(result.webview)
    await vi.advanceTimersByTimeAsync(8600)
    expect(expand).toHaveBeenCalledOnce()
    expect(open).toHaveBeenCalledOnce()
    expect(result.visits).toEqual([main, login])
    result.webview.loadURL(selected)
    await vi.advanceTimersByTimeAsync(20000)
    expect(result.visits).toEqual([main, login, selected, time(101), outline(101)])
    expect(result.onResult).toHaveBeenCalledOnce()
  })
  it('相同名单网址完成登录并重新加载后重新读取，不回退到下一学期', async () => {
    const pages = { [selected]: page('正在验证'), [time(101)]: timetable(), [outline(101)]: syllabus('COURSE-01', '李老师') }
    const result = start(pages, selected)
    await vi.advanceTimersByTimeAsync(2400)
    expect(result.visits).toEqual([])
    pages[selected] = roster(course(101))
    result.webview.loadURL(selected)
    await vi.advanceTimersByTimeAsync(15000)
    expect(result.visits).toEqual([selected, time(101), outline(101)])
    expect(result.onResult).toHaveBeenCalledOnce()
  })
  it('首页无入口且直达未登录，改走春季个人课表侧栏后取得秋季名单', async () => {
    const viaMenu = selected + '?source=sidebar'
    const click = vi.fn((): void => { result.webview.loadURL(viaMenu) })
    const result = start({
      [main]: page('选课系统'), [selected]: page('请登录'),
      [grid]: page('已选课程\n2027年春季学期的个人课表', [], () => [{ ...anchor('已选课程', '#'), click }]),
      [viaMenu]: roster(course(101)), [time(101)]: timetable(), [outline(101)]: syllabus('COURSE-01', '李老师'),
    })
    await vi.advanceTimersByTimeAsync(30000)
    expect(click).toHaveBeenCalledOnce()
    expect(result.visits.slice(-3)).toEqual([viaMenu, time(101), outline(101)])
    expect(result.onResult.mock.calls[0][0].courses[0].code).toBe('COURSE-01')
  })
  it('等待菜单或等待站内新窗口时取消，不再打开名单', async () => {
    for (const menu of [() => [], () => [{ ...anchor('已选课程', '#'), click() {} }]]) {
      const result = start({ [main]: page('选课系统', [], menu) })
      result.session.cancel()
      await vi.advanceTimersByTimeAsync(30000)
      expect(result.currentWindow().open).toBe(result.popup)
      expect(result.visits).toEqual([])
      expect(result.onResult).not.toHaveBeenCalled()
    }
  })
  it('从校方菜单进入，学年中的春季用第二个年份', async () => {
    const menu = selected + '?source=menu'
    const result = start({
      [main]: page('', [], menu), [menu]: roster(course(101), course(202, 'COURSE-02', spring)),
      [time(202)]: timetable(spring), [outline(202)]: syllabus('COURSE-02', '陈老师'),
    }, main, '2027春')
    await vi.advanceTimersByTimeAsync(10000)
    expect(result.visits).toEqual([menu, time(202), outline(202)])
    expect(result.onResult.mock.calls[0][0].courses[0].code).toBe('COURSE-02')
  })
  it('无匹配学期或未获取有效时间地点时不生成可保存的空课表', async () => {
    for (const pages of [
      { [selected]: roster(course(101, 'COURSE-01', spring)) },
      { [selected]: roster(course(101)), [time(101)]: timetable(spring) },
      { [selected]: roster(course(101)), [time(101)]: page('登录已失效') },
      { [selected]: roster(course(101)) },
    ]) {
      const result = start(pages, selected)
      await vi.advanceTimersByTimeAsync(12000)
      expect(result.onResult).not.toHaveBeenCalled()
      expect(result.setError).toHaveBeenLastCalledWith(expect.stringMatching(/未读到|没有/))
      expect(result.session.isReading).toBe(false)
    }
  })
  it('名单空时拒绝已切到下一学期的个人课表', async () => {
    const result = start({ [selected]: roster(), [grid]: page('2027年春季学期的个人课表\n秋季学期的提示') }, selected)
    await vi.advanceTimersByTimeAsync(12000)
    expect(result.visits).toEqual(['https://xkgodj.ucas.ac.cn/courseManage/selectedCourse', grid])
    expect(result.onResult).not.toHaveBeenCalled()
    expect(result.setError).toHaveBeenLastCalledWith(expect.stringContaining('2027春'))
  })
  it('校方菜单指向的列表提前切换学期时继续尝试正式名单', async () => {
    const alias = 'https://xkgodj.ucas.ac.cn/courseManage/selectedCourse'
    const result = start({
      [main]: page('', [], '/courseManage/selectedCourse'),
      [alias]: roster(course(102, 'COURSE-02', spring)),
      [selected]: roster(course(101)), [time(101)]: timetable(), [outline(101)]: syllabus('COURSE-01', '李老师'),
    })
    await vi.advanceTimersByTimeAsync(12000)
    expect(result.visits).toEqual([alias, selected, time(101), outline(101)])
    expect(result.onResult.mock.calls[0][0].courses[0].code).toBe('COURSE-01')
  })
  it('名单地址返回登录提示时不重复请求，尝试原登录域名下的名单', async () => {
    const alias = 'https://xkgodj.ucas.ac.cn/courseManage/selectedCourse'
    const result = start({
      [main]: page(''), [selected]: page('请重新登录'), [alias]: roster(course(101)),
      [time(101)]: timetable(), [outline(101)]: syllabus('COURSE-01', '李老师'),
    })
    await vi.advanceTimersByTimeAsync(12000)
    expect(result.visits).toEqual([selected, alias, time(101), outline(101)])
    expect(result.onResult).toHaveBeenCalledOnce()
  })
  it('取消后不继续跳转或读取，非学校链接不能作为入口或大纲', async () => {
    const click = vi.fn()
    const result = start({ [main]: page('', [], () => [
      { ...anchor('已选课程', 'https://example.org/courseManage/selectedCourse'), click },
      { ...anchor('已选课程', 'http://sep.ucas.ac.cn.example.org/portal/site/course'), click },
      { ...anchor('已选课程', 'http://sep.ucas.ac.cn/user/logout'), click },
    ]), [selected]: roster(course(101)) })
    await vi.advanceTimersByTimeAsync(1600)
    expect(click).not.toHaveBeenCalled()
    result.session.cancel()
    await vi.advanceTimersByTimeAsync(30000)
    expect(result.visits).toEqual([selected])
    expect(result.onResult).not.toHaveBeenCalled()
    expect(isUcasCourseUrl('https://jwxk.ucas.ac.cn.example.org/courseManage/selectedCourse')).toBe(false)
    expect(isUcasCourseUrl('https://jwxk.ucas.ac.cn/courseManage/selectedCourseExtra')).toBe(false)
    expect(validateUcasDetailLinks([{ url: time(101), code: 'CODE', outlineId: '999', outlineUrl: outline(999) }])[0].outlineUrl).toBeUndefined()
  })
})
