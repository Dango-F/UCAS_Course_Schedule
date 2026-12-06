<template>
  <view class="import-page" :class="{ embedded }">
    <view class="import-header">
      <button class="back-button" role="button" tabindex="0" aria-label="返回上一页" @click="goBack" @keydown.enter.prevent="goBack" @keydown.space.prevent="goBack"><AppIcon name="left" /></button>
      <text>{{ stage === 'preview' ? '核对并保存' : isZf ? '从正方教务导入' : '从国科大教务导入' }}</text>
      <view class="header-spacer" />
    </view>

    <view class="import-scroll-region" :style="{ visibility: browserOpen ? 'hidden' : 'visible', opacity: browserOpen ? 0 : 1, pointerEvents: browserOpen ? 'none' : 'auto' }">
    <NativeScrollArea class="import-scroll">
      <view v-if="stage === 'intro'" class="import-content intro-content">
        <view class="import-art"><AppIcon name="lake" :size="52" color="#527DA8" /><view class="art-divider" /><text>{{ isZf ? 'FZFU · LAKESIDE' : 'UCAS · LAKESIDE' }}</text></view>
        <text class="import-title">新学期，从这里开始</text>
        <text class="import-subtitle">在学校网页完成登录，课表只保存到你的手机。</text>

        <view class="provider-picker" role="group" aria-label="选择教务系统">
          <button class="provider-option" :class="{ active: provider === 'zf' }" :aria-pressed="provider === 'zf'" @click="selectProvider('zf')">
            <text class="provider-name">正方教务</text><text class="provider-school">福州外语外贸学院</text>
          </button>
          <button class="provider-option" :class="{ active: provider === 'ucas' }" :aria-pressed="provider === 'ucas'" @click="selectProvider('ucas')">
            <text class="provider-name">国科大教务</text><text class="provider-school">SEP 选课系统</text>
          </button>
        </view>

        <view class="steps">
          <view v-for="(step, index) in steps" :key="step.title" class="step">
            <view class="step-number number">{{ index + 1 }}</view>
            <view><text class="step-title">{{ step.title }}</text><text class="step-description">{{ step.description }}</text></view>
          </view>
        </view>

        <view class="privacy-note"><AppIcon name="shield" :size="20" color="#6E9684" /><text>密码、Cookie 和完整教务网页不会保存，也不会发送到服务器。</text></view>
        <view class="status-note"><AppIcon name="info" :size="18" /><text>{{ platformNote }}</text></view>
        <!-- #ifdef APP-PLUS -->
        <view class="display-mode-card">
          <view><text class="display-mode-title">学校网页显示</text><text class="display-mode-copy">默认手机模式；个人课表入口不便操作时，再切换电脑模式。</text></view>
          <view class="display-mode-options" role="group" aria-label="学校网页显示">
            <button class="display-mode-option" :class="{ active: displayMode === 'mobile' }" :aria-pressed="displayMode === 'mobile'" @click="displayMode = 'mobile'">
              <AppIcon name="phone" :size="18" color="#426b8e" /><text>手机模式</text>
              <AppIcon v-if="displayMode === 'mobile'" name="check" :size="16" color="#426b8e" />
            </button>
            <button class="display-mode-option" :class="{ active: displayMode === 'desktop' }" :aria-pressed="displayMode === 'desktop'" @click="displayMode = 'desktop'">
              <AppIcon name="monitor" :size="18" color="#426b8e" /><text>电脑模式</text>
              <AppIcon v-if="displayMode === 'desktop'" name="check" :size="16" color="#426b8e" />
            </button>
          </view>
        </view>
        <!-- #endif -->
        <button v-if="isApp" class="primary-button" @click="startLogin">打开学校登录页<AppIcon name="arrow" color="white" :size="18" /></button>
        <button v-else class="primary-button" @click="goBack">返回课表预览<AppIcon name="arrow" color="white" :size="18" /></button>
        <text class="import-footer">个人开发 · 非学校官方应用</text>
      </view>

      <view v-else class="import-content preview-content">
        <view class="review-mark"><view class="review-icon"><AppIcon name="check" :size="24" color="#527DA8" /></view><view><text class="review-eyebrow">读取完成</text><text class="review-title">先核对，再保存</text></view></view>
        <text class="review-copy">下面是本次从教务页面读取的结构化课程安排。确认后才会替换手机中已保存的课表。</text>

        <view class="import-summary">
          <view><text class="number">{{ courseCount }}</text><text>门课程</text></view>
          <view><text class="number">{{ meetingCount }}</text><text>个上课时段</text></view>
          <view><text class="number">{{ importedMaxWeek }}</text><text>最晚教学周</text></view>
        </view>

        <view class="preview-section">
          <view class="section-heading"><text>读取到的课程</text><text>{{ courseCount }} 门</text></view>
          <view v-for="(course, index) in previewCourses" :key="`${course.code || course.name}|${index}`" class="course-preview-row"><view class="course-preview-dot" /><view><text>{{ course.name }}</text><text>{{ course.teacher || '教师待确认' }} · {{ course.description }}</text></view></view>
        </view>

        <view v-if="importResult?.failures.length" class="partial-note"><AppIcon name="info" :size="18" color="#A1814E" /><view><text>有 {{ importResult.failures.length }} 项课程信息未完整读取</text><text v-for="failure in importResult.failures" :key="failure">{{ failure }}</text></view></view>
        <view v-if="importResult?.warnings?.length" class="partial-warning"><AppIcon name="info" :size="18" color="#527DA8" /><view><text>补查说明</text><text v-for="warning in importResult.warnings" :key="warning">{{ warning }}</text></view></view>

        <view class="form-section">
          <text class="section-heading standalone">确认学期设置</text>
          <text class="form-hint">{{ isZf ? '已按教务当前教学周推算第一教学周周一，可直接修改。' : '第一教学周的起始日必须是周一。教务页面通常不能稳定提供这一日期，请按学校校历核对。' }}</text>
          <view class="import-field"><text class="field-label">学期名称</text><input v-model="semesterName" class="field-input" maxlength="60" aria-label="学期名称" /></view>
          <view class="import-field"><text class="field-label">第一教学周周一</text><input v-model="semesterMonday" class="field-input number" maxlength="10" placeholder="2026-08-31" aria-label="第一教学周周一" /></view>
          <view class="import-field"><text class="field-label">教学周数</text><input v-model="semesterWeeks" class="field-input number" type="number" maxlength="2" aria-label="教学周数" /></view>
          <view class="import-field"><text class="field-label">校区</text><input v-model="campus" class="field-input" maxlength="60" aria-label="校区" /></view>
          <text v-if="saveError" class="save-error">{{ saveError }}</text>
        </view>

        <view class="save-note"><AppIcon name="shield" :size="18" color="#6E9684" /><text>确认保存后，课程会以本地 JSON 数据保存；登录会话不会保存。</text></view>
        <button class="primary-button" @click="savePreview">确认并保存到手机<AppIcon name="check" :size="18" color="white" /></button>
        <button class="retry-button" @click="backToIntro">放弃本次结果，重新读取</button>
      </view>
    </NativeScrollArea>
    </view>

    <!-- #ifdef APP-PLUS -->
    <web-view v-if="webviewMounted" :src="browserSrc" :webview-styles="browserWebviewStyles" @error="onWebError" />
    <view class="native-browser-bar" :style="{ opacity: browserOpen ? 1 : 0, pointerEvents: browserOpen ? 'auto' : 'none' }">
      <view class="browser-message"><view class="browser-status-dot" :class="{ reading, quiet:store.reducedMotion }" /><text>{{ browserMessage }}</text></view>
      <view class="browser-control-row">
        <view class="browser-mode-switch" role="group" aria-label="学校网页显示">
          <button class="browser-tool" :class="{ active: displayMode === 'mobile' }" aria-label="手机模式" title="手机模式" :aria-pressed="displayMode === 'mobile'" :disabled="modeChanging" @tap.stop="switchDisplayMode('mobile')"><AppIcon name="phone" :size="21" :color="displayMode === 'mobile' ? '#315d89' : '#647a90'" /></button>
          <button class="browser-tool" :class="{ active: displayMode === 'desktop' }" aria-label="电脑模式" title="电脑模式" :aria-pressed="displayMode === 'desktop'" :disabled="modeChanging" @tap.stop="switchDisplayMode('desktop')"><AppIcon name="monitor" :size="21" :color="displayMode === 'desktop' ? '#315d89' : '#647a90'" /></button>
        </view>
        <view class="browser-actions">
          <button class="browser-tool native-cancel" aria-label="关闭教务网页" title="关闭教务网页" :disabled="modeChanging" @click="finishLogin"><AppIcon name="close" :size="20" /></button>
          <button class="native-read" :disabled="reading || modeChanging" @click="readSchedule">{{ reading ? '读取中' : '读取当前课表' }}</button>
        </view>
      </view>
    </view>
    <!-- #endif -->
  </view>
</template>



<script setup lang="ts">
import { computed, getCurrentInstance, onUnmounted, ref } from 'vue'
import AppIcon from './AppIcon.vue'
import NativeScrollArea from './NativeScrollArea.vue'
import { useScheduleStore } from '../stores/schedule'
import { FZFU_CAMPUS } from '../data/periods'
import {
  buildScheduleFromUcasImport,
  clearNativeImportHandoff,
  createUcasProgressBlurHideScript,
  createUcasProgressBlurScript,
  createUcasProgressOverlayHideScript,
  createUcasProgressOverlayScript,
  isUcasCourseDetailUrl,
  isUcasCourseSiteUrl,
  isUcasCourseUrl,
  nativeImportHandoffAvailable,
  readNativeImportHandoff,
  UCAS_SEP_LOGIN_URL,
  type UcasProgressOverlayState,
  type ValidatedUcasImport,
} from '../import/ucas'
import {
  buildScheduleFromZfImport,
  defaultZfSemester,
  isZfAuthUrl,
  isZfLoginPage,
  isZfTimetablePage,
  isZfUrl,
  ZF_LOGIN_URL,
  type ValidatedZfImport,
} from '../import/zf'
import { clearZfImportHandoff, readZfImportHandoff, zfImportHandoffAvailable } from '../import/zf-extraction'
import { createUcasImportSession, type UcasImportSession, type UcasImportWebview } from '../import/ucas-import-session'
import { createZfImportSession, type ZfImportSession } from '../import/zf-import-session'
import { UcasWebviewManager } from '../import/ucas-webview'

const props = defineProps<{ embedded?: boolean; hostInstance?: unknown }>()
const emit = defineEmits<{ close: [] }>()
const embedded = computed(() => Boolean(props.embedded))
const store = useScheduleStore()
const instance = props.hostInstance || getCurrentInstance()
const isApp = ref(false)
const browserOpen = ref(false)
const webviewMounted = ref(false)
const reading = ref(false)
const modeChanging = ref(false)
const displayMode = ref<'desktop' | 'mobile'>('mobile')
const stage = ref<'intro' | 'preview'>('intro')
type ImportProvider = 'zf' | 'ucas'
interface PreviewCourse { name: string; code?: string; teacher: string; description: string; meetings: number }
const provider = ref<ImportProvider>('zf')
const isZf = computed(() => provider.value === 'zf')
const zfResult = ref<ValidatedZfImport | null>(null)
const ucasResult = ref<ValidatedUcasImport | null>(null)
const importResult = computed<ValidatedZfImport | ValidatedUcasImport | null>(() => provider.value === 'zf' ? zfResult.value : ucasResult.value)
const webError = ref('')
const idleHint = computed(() => isZf.value ? '登录后打开课表页，然后点击“读取当前课表”。' : '在教务中打开“选修课程”或“个人课表”，然后点击读取。')
const readingStatus = ref('登录后打开课表页，然后点击“读取当前课表”。')
const importProgress = ref<UcasProgressOverlayState>({ value: 0, phase: 'starting', label: '准备开始读取' })
const saveError = ref('')
const loginUrl = ref(ZF_LOGIN_URL)
const browserSrc = ref(ZF_LOGIN_URL)
const importHeaderTopSpacing = 12

/* #ifdef APP-PLUS */
isApp.value = true
/* #endif */

const browserWebviewStyles = { top: '60px', bottom: '92px', left: '0px', right: '0px', opacity: 1, scalable: false, softinputMode: 'adjustResize' }
const platformNote = computed(() => isApp.value
  ? (isZf.value
    ? '请在 App 内完成学校统一身份认证，登录后打开课表页再读取。数据只在本机处理。'
    : '请在 App 内完成 SEP 登录，并从选课系统打开“选修课程”或“个人课表”。读取前可以先核对登录状态。')
  : '网页预览不接入学校登录。真实导入需要在 HBuilderX 运行到 Android 手机后验证。')
const steps = computed(() => isZf.value
  ? [
    { title: '登录学校教务', description: '在内置学校网页完成统一身份认证和必要验证。' },
    { title: '打开课表页', description: '登录后进入“个人课表查询”或移动端课表。' },
    { title: '读取整学期课表', description: '自动读取学期、周次、节次与上课地点。' },
    { title: '核对后保存到手机', description: '确认学期起始周；断网和重启后仍可查看。' },
  ]
  : [
    { title: '登录学校教务', description: '在内置学校网页完成 SEP 登录和必要验证，进入选课系统。' },
    { title: '读取课程信息', description: '从选修课程表读取课程代码、主讲教师、学位课和考试方式。' },
    { title: '读取上课安排', description: '从个人课表和课程详情读取地点、星期、节次和周次。' },
    { title: '核对后保存到手机', description: '确认结果与学期起始周；断网和重启后仍可查看。' },
  ])
const previewCourses = computed<PreviewCourse[]>(() => {
  const result = importResult.value
  if (!result) return []
  if (provider.value === 'zf') {
    return (result as ValidatedZfImport).courses.map(course => ({
      name: course.name,
      code: course.code,
      teacher: course.teacher,
      description: `${course.code || '课程代码待确认'} · ${course.meetings.length} 个时段`,
      meetings: course.meetings.length,
    }))
  }
  return (result as ValidatedUcasImport).courses.map(course => ({
    name: course.name,
    code: course.code,
    teacher: course.teacher,
    description: `${course.isDegreeCourse === true ? '学位课' : course.isDegreeCourse === false ? '非学位课' : '学位类型待确认'}${course.exam ? ' · ' + course.exam : ' · 考试方式待确认'} · ${course.meetings.length} 个时段`,
    meetings: course.meetings.length,
  }))
})
const courseCount = computed(() => previewCourses.value.length)
const meetingCount = computed(() => previewCourses.value.reduce((total, course) => total + course.meetings, 0))
const importedMaxWeek = computed(() => {
  let maxWeek = 0
  const courses = (importResult.value?.courses || []) as Array<{ meetings: Array<{ weeks: number[] }> }>
  for (const course of courses) for (const meeting of course.meetings) for (const week of meeting.weeks) maxWeek = Math.max(maxWeek, week)
  return maxWeek
})
const browserMessage = computed(() => webError.value || (reading.value ? readingStatus.value : idleHint.value))
const now = new Date()
const DEFAULT_SEMESTER_MONDAY = '2026-08-31'
const semesterMonday = ref(DEFAULT_SEMESTER_MONDAY)
const semesterName = ref(defaultSemesterName(now))
const semesterWeeks = ref('20')
const campus = ref(FZFU_CAMPUS)
let webviewManager: UcasWebviewManager | null = null
let importSession: UcasImportSession | ZfImportSession | null = null
let servicesProvider: ImportProvider | null = null
let disposeTimer: ReturnType<typeof setTimeout> | undefined
let modeTimer: ReturnType<typeof setTimeout> | undefined

function localISO(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return String(year) + '-' + month + '-' + day
}
function mondayFor(date: Date): string {
  const copy = new Date(date)
  copy.setDate(copy.getDate() - ((copy.getDay() + 6) % 7))
  return localISO(copy)
}
function defaultSemesterName(date: Date): string {
  return String(date.getFullYear()) + ' ' + (date.getMonth() >= 6 ? '秋季' : '春季') + '学期'
}
function isPersonalSchedulePage(value: string): boolean {
  try {
    const url = new URL(value)
    return isUcasCourseSiteUrl(value) && /^\/course\/personSchedule(?:;[^/?#]*)?\/?$/i.test(decodeURIComponent(url.pathname))
  } catch { return /^https:\/\/(?:xkgo\.ucas\.ac\.cn:3000|xkgodj\.ucas\.ac\.cn)\/course\/personSchedule(?:[/?#]|$)/i.test(value) }
}
function isSelectedCoursePage(value: string): boolean {
  try {
    const url = new URL(value)
    return isUcasCourseSiteUrl(value) && /^\/courseManage\/selectedCourse(?:;[^/?#]*)?\/?$/i.test(decodeURIComponent(url.pathname))
  } catch { return /^https:\/\/(?:xkgo\.ucas\.ac\.cn:3000|xkgodj\.ucas\.ac\.cn)\/courseManage\/selectedCourse(?:[/?#]|$)/i.test(value) }
}
function isCourseEntryPage(value: string): boolean {
  return isUcasCourseSiteUrl(value)
}
function isSepPage(value: string): boolean {
  try { const url = new URL(value); return url.protocol === 'https:' && url.origin.toLowerCase() === 'https://sep.ucas.ac.cn' } catch { return /^https:\/\/sep\.ucas\.ac\.cn(?:[/?#]|$)/i.test(value) }
}
function isSepPortalPage(value: string): boolean {
  try { const url = new URL(value); return isSepPage(value) && /^\/portal\/site\//i.test(url.pathname) } catch { return /^https:\/\/sep\.ucas\.ac\.cn\/portal\/site\//i.test(value) }
}
function isBrowserUrl(value: string): boolean {
  return isZf.value
    ? isZfAuthUrl(value)
    : isUcasCourseSiteUrl(value) || isUcasCourseUrl(value) || isSepPage(value)
}
function desktopViewportScript(): string {
  return ';(function(){try{var c="width=1200, initial-scale=0.32, minimum-scale=0.25, maximum-scale=5, user-scalable=yes",v=document.querySelector("meta[name=viewport]"),h=document.head||document.getElementsByTagName("head")[0];if(!v&&h){v=document.createElement("meta");v.name="viewport";h.appendChild(v)}if(v)v.setAttribute("content",c)}catch(_){}})();'
}
function currentWebview(): UcasImportWebview | null { return webviewManager?.current() || null }
function progressOverlayScript(progress: UcasProgressOverlayState = importProgress.value): string {
  return createUcasProgressOverlayScript({ ...progress, reducedMotion: store.reducedMotion })
}
function showPageProgressVeil(webview: UcasImportWebview | null = currentWebview()): void {
  if (!webview?.evalJS) return
  try { webview.evalJS(createUcasProgressBlurScript()) } catch { /* the document may be replacing itself */ }
}
function hidePageProgressVeil(webview: UcasImportWebview | null = currentWebview()): void {
  if (!webview?.evalJS) return
  try {
    webview.evalJS(createUcasProgressBlurHideScript())
    webview.evalJS(createUcasProgressOverlayHideScript())
  } catch { /* the document may already be gone */ }
}
function showProgressOverlay(webview: UcasImportWebview | null = currentWebview(), progress: UcasProgressOverlayState = importProgress.value): void {
  const script = progressOverlayScript(progress)
  const nativeOverlay = webviewManager?.setProgressOverlay(script) ?? false
  // The manager owns persistent native blur / document-start injection; the
  // ordinary page-local fallback is only used without a manager.
  if (webviewManager) webviewManager.setReadingBlur(true, webview)
  else showPageProgressVeil(webview)
  if (nativeOverlay) {
    // Remove only a previous fallback indicator; retain the website blur.
    try { webview?.evalJS?.(createUcasProgressOverlayHideScript()) } catch { /* document may be navigating */ }
  } else {
    if (webview?.evalJS) {
      try { webview.evalJS(script) } catch { /* the document may be replacing itself */ }
    }
  }
}
function hideProgressOverlay(webview: UcasImportWebview | null = currentWebview()): void {
  webviewManager?.setReadingBlur(false)
  webviewManager?.hideProgressOverlay(createUcasProgressOverlayHideScript())
  // Clear every visited child, including a hidden page that may later be reused.
  for (const child of new Set([webview, ...(webviewManager?.list() || [])])) hidePageProgressVeil(child)
}
function safelyUpdateReadingEffect(update: () => void): void {
  try { update() } catch { /* visual effects are optional and must not stop timetable reading */ }
}
function showImportError(message: string): void {
  const previous = webError.value
  webError.value = message
  if (message && message !== previous && browserOpen.value) uni.showModal({ title: '无法读取课表', content: message, showCancel: false })
}
function releaseBrowserWebview(): void {
  browserOpen.value = false
  if (disposeTimer) clearTimeout(disposeTimer)
  webviewManager?.hideAll()
  disposeTimer = setTimeout(() => {
    disposeTimer = undefined
    if (browserOpen.value || reading.value) return
    webviewMounted.value = false
    webviewManager?.release()
  }, 360)
}
function setReading(value: boolean): void {
  reading.value = value
  if (value) {
    importProgress.value = { value: 0, phase: 'starting', label: '准备开始读取' }
    safelyUpdateReadingEffect(() => showProgressOverlay())
  } else safelyUpdateReadingEffect(() => hideProgressOverlay())
}
function setProgress(value: UcasProgressOverlayState): void {
  importProgress.value = value
  if (reading.value) safelyUpdateReadingEffect(() => showProgressOverlay(undefined, value))
}
function onImportResult(result: ValidatedUcasImport | ValidatedZfImport): void {
  if (provider.value === 'zf') {
    const imported = result as ValidatedZfImport
    zfResult.value = imported
    const defaults = defaultZfSemester(imported)
    semesterName.value = defaults.name
    semesterMonday.value = defaults.monday
    semesterWeeks.value = String(defaults.weeks)
    campus.value = defaults.campus
  } else {
    ucasResult.value = result as ValidatedUcasImport
    campus.value = '雁栖湖校区'
  }
  saveError.value = ''
  stage.value = 'preview'
  releaseBrowserWebview()
}
function initializeServices(): void {
  if (webviewManager && servicesProvider !== provider.value) {
    importSession?.cancel()
    webviewManager.release()
    webviewManager.restoreUserAgent()
    webviewManager = null
    importSession = null
  }
  if (webviewManager || !instance) return
  servicesProvider = provider.value
  // Read the current safe area when the school browser is first requested.
  // #ifdef APP-PLUS
  const info = uni.getSystemInfoSync() as unknown as { statusBarHeight?: number; safeAreaInsets?: { bottom?: number } }
  browserWebviewStyles.top = (60 + importHeaderTopSpacing + (info.statusBarHeight || 0)) + 'px'
  browserWebviewStyles.bottom = (92 + (info.safeAreaInsets?.bottom || 0)) + 'px'
  // #endif
  webviewManager = new UcasWebviewManager({
    instance,
    top: browserWebviewStyles.top,
    bottom: browserWebviewStyles.bottom,
    isOpen: () => browserOpen.value,
    mode: () => displayMode.value,
    phase: () => importSession?.currentPhase || null,
    hasDetail: () => Boolean(importSession?.hasActiveDetail),
    isBrowserUrl,
    isPersonalUrl: url => isZf.value ? isZfTimetablePage(url) : isPersonalSchedulePage(url),
    isSelectedUrl: url => isZf.value ? false : isSelectedCoursePage(url),
    isEntryUrl: url => isZf.value ? isZfUrl(url) : isCourseEntryPage(url),
    isDetailUrl: url => isZf.value ? false : isUcasCourseDetailUrl(url),
    isPortalUrl: url => isZf.value ? false : isSepPortalPage(url),
    onLoading: (webview) => {
      if (reading.value) safelyUpdateReadingEffect(() => showProgressOverlay(webview))
      if (displayMode.value === 'desktop') {
        try { webview.evalJS?.(desktopViewportScript()) } catch { /* the document may be replacing itself */ }
      }
    },
    onLoaded: (webview) => {
      if (reading.value) safelyUpdateReadingEffect(() => showProgressOverlay(webview))
      importSession?.handleLoaded(webview)
    },
  })
  if (provider.value === 'zf') {
    importSession = createZfImportSession({
      getWebview: currentWebview,
      isZfPage: url => isZfUrl(url) && !isZfLoginPage(url),
      setReading,
      setProgress,
      setStatus: value => { readingStatus.value = value },
      setError: showImportError,
      clearHandoff: clearZfImportHandoff,
      readHandoff: readZfImportHandoff,
      handoffAvailable: zfImportHandoffAvailable,
      onResult: onImportResult,
    })
    return
  }
  importSession = createUcasImportSession({
    getWebview: currentWebview,
    isCourseUrl: url => isUcasCourseSiteUrl(url) || isUcasCourseUrl(url),
    isPersonalSchedulePage,
    isSelectedCoursePage,
    isCourseEntryPage,
    isSepPage,
    isSepPortalPage,
    installPortalDocumentStartScript: () => webviewManager?.scheduleSetup(),
    removePortalDocumentStartScript: () => { /* preloads stay installed for following documents */ },
    clearHandoff: clearNativeImportHandoff,
    readHandoff: readNativeImportHandoff,
    handoffAvailable: nativeImportHandoffAvailable,
    prepareReadingSurface: webview => webviewManager?.prepareReadingSurface(webview) ?? Promise.resolve(false),
    setReading,
    setProgress,
    setStatus: value => { readingStatus.value = value },
    setError: showImportError,
    onResult: onImportResult,
  })
}
function selectProvider(value: ImportProvider): void {
  if (provider.value === value || browserOpen.value || reading.value) return
  provider.value = value
  zfResult.value = null
  ucasResult.value = null
  saveError.value = ''
  webError.value = ''
  readingStatus.value = value === 'zf' ? '登录后打开课表页，然后点击“读取当前课表”。' : '在教务中打开“选修课程”或“个人课表”，然后点击读取。'
  campus.value = value === 'zf' ? FZFU_CAMPUS : '雁栖湖校区'
  semesterName.value = defaultSemesterName(now)
  semesterMonday.value = DEFAULT_SEMESTER_MONDAY
  semesterWeeks.value = '20'
}
function startLogin(): void {
  initializeServices()
  importSession?.cancel()
  zfResult.value = null
  ucasResult.value = null
  saveError.value = ''
  webError.value = ''
  loginUrl.value = isZf.value ? ZF_LOGIN_URL : UCAS_SEP_LOGIN_URL
  browserSrc.value = loginUrl.value
  if (disposeTimer) clearTimeout(disposeTimer)
  webviewMounted.value = true
  browserOpen.value = true
  webviewManager?.open()
}
function finishLogin(): void {
  modeChanging.value = false
  if (modeTimer) clearTimeout(modeTimer)
  importSession?.cancel()
  webError.value = ''
  readingStatus.value = idleHint.value
  browserOpen.value = false
  webviewManager?.hideAll()
  if (disposeTimer) clearTimeout(disposeTimer)
  disposeTimer = setTimeout(() => {
    disposeTimer = undefined
    if (browserOpen.value) return
    webviewMounted.value = false
    webviewManager?.release()
    webviewManager?.restoreUserAgent()
    browserSrc.value = loginUrl.value
  }, 360)
}
function onWebError(): void {
  if (reading.value) importSession?.handleWebError()
  else if (browserOpen.value) webError.value = '学校页面加载失败，请检查网络后重新打开。'
}
function switchDisplayMode(mode: 'desktop' | 'mobile'): void {
  if (modeChanging.value) return
  if (reading.value) { uni.showToast({ title: '课程读取中，请完成后再切换显示模式', icon: 'none' }); return }
  if (displayMode.value === mode) return
  modeChanging.value = true
  displayMode.value = mode
  webError.value = ''
  const ok = webviewManager?.setMode(mode, true) ?? false
  if (!ok) webError.value = '无法切换学校网页显示模式，请重新打开导入页面。'
  if (modeTimer) clearTimeout(modeTimer)
  modeTimer = setTimeout(() => { modeTimer = undefined; modeChanging.value = false }, 450)
}
function readSchedule(): void {
  webError.value = ''
  readingStatus.value = '正在检查教务页面…'
  try {
    initializeServices()
    if (!importSession) { showImportError('读取服务尚未初始化，请关闭导入页面后重新打开。'); return }
    importSession.start()
  } catch {
    safelyUpdateReadingEffect(() => importSession?.cancel())
    showImportError('读取启动失败，请关闭导入页面后重试。')
  }
}
function savePreview(): void {
  const result = importResult.value
  if (!result) return
  saveError.value = ''
  try {
    const common = {
      monday: semesterMonday.value,
      semesterName: semesterName.value,
      semesterWeeks: Number(semesterWeeks.value),
      campus: campus.value,
    }
    const schedule = provider.value === 'zf'
      ? buildScheduleFromZfImport(result as ValidatedZfImport, { ...common, periods: store.importPeriods('zf') })
      : buildScheduleFromUcasImport(result as ValidatedUcasImport, { ...common, periods: store.importPeriods('ucas') })
    if (!store.replaceSchedule(schedule)) { saveError.value = '无法写入手机本地存储。请检查设备存储空间后重试。'; return }
    uni.showToast({ title: '课表已保存', icon: 'success' })
    setTimeout(() => { webviewManager?.release(); webviewManager?.restoreUserAgent(); uni.reLaunch({ url: '/pages/index/index' }) }, 350)
  } catch (error) { saveError.value = error instanceof Error ? error.message : '学期设置有误，请检查后重试。' }
}
function backToIntro(): void {
  zfResult.value = null
  ucasResult.value = null
  saveError.value = ''
  stage.value = 'intro'
}
function handleBackPress(): boolean {
  if (browserOpen.value) { finishLogin(); return true }
  if (stage.value === 'preview') { backToIntro(); return true }
  if (embedded.value) { emit('close'); return true }
  return false
}
function goBack(): void { if (!handleBackPress()) emit('close') }
defineExpose({ handleBackPress, goBack })
onUnmounted(() => {
  importSession?.cancel()
  webviewManager?.release()
  webviewManager?.restoreUserAgent()
  if (disposeTimer) clearTimeout(disposeTimer)
  if (modeTimer) clearTimeout(modeTimer)
})
</script>
<style scoped lang="scss">
.import-page { height:100%; height:100dvh; max-width:480px; margin:0 auto; display:flex; flex-direction:column; background:#f6f8fc; padding-top:calc(12px + var(--status-bar-height, 0px)); position:relative; }
.import-page.embedded { height:100%; max-width:none; margin:0; }
.import-header { height:60px; flex-shrink:0; display:flex; align-items:center; justify-content:space-between; padding:0 16px; font-size:14px; font-weight:600; letter-spacing:.2px; }
.back-button,.header-spacer { width:44px; height:44px; display:flex; align-items:center; justify-content:center; }
.import-scroll-region { flex:1; min-height:0; position:relative; overflow:hidden; }
.import-scroll { position:absolute; top:0; right:0; bottom:0; left:0; width:100%; height:100%; }
.import-content { padding:30px 28px calc(32px + env(safe-area-inset-bottom)); min-height:100%; }
.intro-content { display:flex; flex-direction:column; padding-top:2px; }
.import-art { width:100%; height:auto; margin:0 auto 10px; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:5px; }
.art-divider { height:1px; width:36px; background:#d0deeb; }
.import-art text { font-size:7px; letter-spacing:1.2px; color:#89a0b5; }
.import-title { display:block; font-size:24px; font-weight:650; text-align:center; }
.import-subtitle { display:block; margin-top:8px; color:#8b9aaa; font-size:12px; line-height:1.7; text-align:center; }
.provider-picker { display:flex; gap:5px; margin:18px 0 0; padding:4px; border-radius:12px; background:#edf2f7; }
.provider-option { flex:1; min-width:0; min-height:52px; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:3px; padding:6px 8px; border:0; border-radius:9px; background:transparent; color:#60748a; }
.provider-option::after { border:0; }
.provider-option.active { background:#fff; color:#315d89; box-shadow:0 1px 4px #243b5514; }
.provider-name { font-size:12px; font-weight:650; }
.provider-school { max-width:100%; overflow:hidden; color:#91a0b1; font-size:9px; text-overflow:ellipsis; white-space:nowrap; }
.provider-option.active .provider-school { color:#6d8298; }
.steps { margin:22px 0 16px; }
.step { display:flex; gap:12px; margin-bottom:16px; }
.step-number { width:28px; height:28px; border:1px solid #dfe8f1; border-radius:9px; color:#527DA8; font-size:12px; display:flex; align-items:center; justify-content:center; flex-shrink:0; background:#fff; }
.step-title { font-size:14px; font-weight:600; line-height:28px; }
.step-description { display:block; color:#8899aa; font-size:11px; line-height:1.7; margin-top:2px; }
.privacy-note,.status-note,.partial-note,.save-note { display:flex; gap:10px; align-items:flex-start; padding:12px; border-radius:12px; font-size:11px; line-height:1.7; margin-bottom:10px; }
.privacy-note { background:#eaf2ee; color:#6b8c7d; }
.status-note { border:1px solid #e2e9f1; color:#8999aa; margin-bottom:16px; }
.privacy-note .app-icon,.status-note .app-icon,.partial-note .app-icon,.save-note .app-icon { margin-top:2px; }
.display-mode-card { margin:0 0 14px; }
.display-mode-title { display:block; color:#344b64; font-size:13px; font-weight:650; }
.display-mode-copy { display:block; margin-top:4px; color:#60748a; font-size:11px; line-height:1.6; }
.display-mode-options { margin-top:8px; border-top:1px solid #e2eaf2; }
.display-mode-option { width:100%; min-height:44px; display:flex; align-items:center; gap:10px; padding:0 2px; border-bottom:1px solid #e2eaf2; color:#315d89; font-size:12px; text-align:left; }
.display-mode-option text { flex:1; }
.import-footer { display:block; text-align:center; font-size:10px; color:#a0adbb; margin-top:14px; }
.review-mark { display:flex; align-items:center; gap:13px; margin:4px 0 15px; }
.review-icon { width:44px; height:44px; display:flex; justify-content:center; align-items:center; border-radius:15px; background:#e7eff7; }
.review-eyebrow { display:block; color:#527DA8; font-size:10px; letter-spacing:.8px; }
.review-title { display:block; margin-top:4px; font-size:21px; font-weight:650; }
.review-copy { display:block; font-size:12px; color:#7f90a2; line-height:1.8; }
.import-summary { display:flex; justify-content:space-between; padding:19px 8px; margin:21px 0; border-top:1px solid #e6edf4; border-bottom:1px solid #e6edf4; }
.import-summary view { display:flex; flex:1; flex-direction:column; align-items:center; gap:7px; border-right:1px solid #edf1f5; }
.import-summary view:last-child { border:0; }
.import-summary text:first-child { font-size:22px; color:#527DA8; font-weight:600; }
.import-summary text:last-child { font-size:9px; color:#8c9aaa; }
.preview-section,.form-section { margin-top:24px; }
.section-heading { display:flex; justify-content:space-between; align-items:center; font-size:13px; font-weight:600; margin-bottom:12px; }
.section-heading text:last-child { color:#91a0b1; font-size:10px; font-weight:400; }
.section-heading.standalone { display:block; margin-bottom:9px; }
.course-preview-row { display:flex; align-items:center; gap:10px; padding:12px 0; border-bottom:1px solid #edf1f5; }
.course-preview-dot { width:6px; height:6px; flex-shrink:0; border-radius:50%; background:#8aacc8; }
.course-preview-row>view:last-child { min-width:0; }
.course-preview-row text { display:block; overflow:hidden; white-space:nowrap; text-overflow:ellipsis; font-size:12px; }
.course-preview-row text:last-child { margin-top:4px; color:#8d9baa; font-size:10px; }
.more-courses { display:block; padding-top:12px; font-size:10px; color:#8798a9; }
.partial-note { margin-top:20px; background:#fbf3e5; color:#94734d; }
.partial-warning { margin-top:10px; background:#edf4fa; color:#607d98; }
.partial-note>view,.partial-warning>view { min-width:0; flex:1; }
.partial-note text,.partial-warning text { display:block; font-size:10px; line-height:1.65; white-space:normal; overflow-wrap:anywhere; }
.partial-note text:first-child,.partial-warning text:first-child { font-size:11px; margin-bottom:4px; font-weight:600; }
.form-hint { display:block; font-size:11px; color:#60748a; line-height:1.7; margin-bottom:12px; }
.import-field { display:grid; grid-template-columns:minmax(92px,auto) minmax(0,1fr); align-items:center; gap:9px; padding:0 10px; border-top:1px solid #e2eaf2; background:#fff; }
.import-field:last-of-type { border-bottom:1px solid #e2eaf2; }
.field-label { color:#536b85; font-size:12px; }
.field-input { width:100%; min-width:0; height:46px; font-size:14px; text-align:right; }
.save-error { display:block; color:#b35f50; font-size:11px; line-height:1.7; margin-top:14px; }
.save-note { margin:25px 0 14px; background:#eaf2ee; color:#6b8c7d; }
.retry-button { width:100%; min-height:44px; margin-top:7px; color:#718096; font-size:12px; }
.native-browser-bar { position:fixed; z-index:2; left:0; right:0; bottom:0; min-height:calc(92px + env(safe-area-inset-bottom)); display:flex; flex-direction:column; gap:6px; padding:10px 16px calc(10px + env(safe-area-inset-bottom)); background:#fff; border-top:1px solid #e2eaf2; }
.browser-message { display:flex; align-items:center; gap:8px; min-height:21px; color:#60748a; font-size:10px; line-height:1.5; }
.browser-status-dot { width:6px; height:6px; border-radius:50%; background:#9db4c8; flex-shrink:0; }
.browser-status-dot.reading { background:#527da8; animation:pulse 1.1s ease-in-out infinite; }
.browser-status-dot.quiet { animation:none; }
@media (prefers-reduced-motion:reduce) { .browser-status-dot.reading { animation:none; } }
.browser-control-row,.browser-mode-switch { display:flex; align-items:center; }
.browser-control-row { gap:6px; }
.browser-mode-switch { flex:none; padding-right:5px; border-right:1px solid #e2eaf2; }
.browser-tool { position:relative; flex:none; width:44px; height:44px; display:grid; place-items:center; }
.browser-tool[aria-pressed="true"]::before { content:''; position:absolute; bottom:4px; width:16px; height:2px; border-radius:1px; background:#426b8e; }
.native-read { flex:1; min-width:0; min-height:44px; display:grid; place-items:center; color:#315d89; font-size:13px; font-weight:650; }
@keyframes pulse { 50% { transform:scale(1.6); opacity:.4; } }
.import-page.embedded .native-browser-bar { position:absolute; }
@media (min-width:600px) { .import-page { border-left:1px solid #dfe7ef; border-right:1px solid #dfe7ef; } }
.browser-actions { display:flex; flex:1; min-width:0; align-items:center; gap:6px; }
.native-cancel { order:1; }
</style>
