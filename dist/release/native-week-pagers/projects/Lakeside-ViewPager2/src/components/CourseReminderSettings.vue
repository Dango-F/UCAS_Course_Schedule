<template>
  <view v-if="state" class="course-reminders" :class="{ still: store.reducedMotion }">
    <text class="reminder-heading">提醒方式</text>
    <view class="reminder-group">
      <view v-for="row in rows" :key="row.key" class="reminder-option">
        <button class="reminder-row" role="switch" :aria-label="row.title"
          :aria-checked="state[row.key]" :disabled="busy" @click="toggle(row.key)">
          <view class="reminder-copy">
            <text class="reminder-label">{{ row.title }}</text>
            <text class="reminder-hint">{{ row.hint }}</text>
          </view>
          <view class="reminder-switch" :class="{ on: state[row.key] }"><view /></view>
        </button>
        <view v-if="fields[row.key].length" class="timing">
          <view class="timing-fields" :class="{ single: fields[row.key].length === 1 }">
            <button v-for="field in fields[row.key]" :key="field" class="timing-field"
              :class="{ selected: editing === field }" :aria-label="labels[field] + '，' + durationText(state[field])"
              :aria-expanded="editing === field" :disabled="busy" @click="editTime(field)">
              <text class="timing-label">{{ labels[field] }}</text>
              <view class="timing-value">
                <text>{{ state[field] > 0 ? state[field] : durationText(state[field]) }}</text>
                <text v-if="state[field] > 0" class="timing-unit">分钟</text>
              </view>
              <view class="reminder-chevron" :class="{ open: editing === field }">
                <AppIcon name="down" :size="13" color="#527da8" />
              </view>
            </button>
          </view>
          <view v-if="editing && fields[row.key].includes(editing)" class="time-editor">
            <view class="time-presets">
              <button v-for="n in presets" :key="n" :disabled="busy" :aria-pressed="n === draft"
                :aria-label="durationText(n)" :class="{ chosen: n === draft }" @click="draft = n">{{ n > 0 ? n : durationText(n) }}</button>
            </view>
            <view class="time-actions">
              <button class="time-step" aria-label="减少一分钟" :disabled="busy || draft <= minTime" @click="draft--">−</button>
              <text class="time-draft" aria-live="polite">{{ durationText(draft) }}</text>
              <button class="time-step" aria-label="增加一分钟" :disabled="busy || draft < 0 || draft >= maxTime" @click="draft++">+</button>
              <button class="time-cancel" :disabled="busy" @click="editing = null">取消</button>
              <button class="time-confirm" :disabled="busy" @click="commitTime">确定</button>
            </view>
            <text v-if="editing === 'minutes' && state.live && supportsCountdown && draft < state.countdownMinutes"
              class="reminder-hint">倒计时将同步调为提前 {{ draft }} 分钟。</text>
            <text v-else-if="editing === 'countdownMinutes'" class="reminder-hint">倒计时最早与课前通知同时开始。</text>
          </view>
        </view>
        <view v-if="row.key === 'before' ? state.beforeToken : state.liveToken" class="dismiss-row">
          <text class="reminder-hint">{{ row.key === 'before' ? '课前通知正在显示' : '正在显示课程进度' }}</text>
          <button :disabled="busy" @click="dismiss(row.key)">收起本次</button>
        </view>
      </view>
    </view>
    <template v-if="enabled">
      <text class="reminder-heading subheading">通知显示</text>
      <view class="reminder-group">
        <button v-if="state.before" class="reminder-row" role="switch" aria-label="清空时保留课前通知"
          :aria-checked="state.pinBefore" :disabled="busy" @click="toggle('pinBefore')">
          <view class="reminder-copy">
            <text class="reminder-label">清空时保留课前通知</text>
            <text class="reminder-hint">可在本页单独收起已保留的通知。</text>
          </view>
          <view class="reminder-switch" :class="{ on: state.pinBefore }"><view /></view>
        </button>
        <button class="reminder-row" role="switch" aria-label="锁屏显示详情"
          :aria-checked="state.lockDetails" :disabled="busy" @click="toggle('lockDetails')">
          <view class="reminder-copy">
            <text class="reminder-label">锁屏显示详情</text>
            <text class="reminder-hint">显示课名、教室和教师。关闭后跟随系统设置。</text>
          </view>
          <view class="reminder-switch" :class="{ on: state.lockDetails }"><view /></view>
        </button>
      </view>
    </template>
    <text v-if="message" class="reminder-error" role="alert">{{ message }}</text>
    <template v-if="enabled && state.allowed">
      <view v-if="state.before && state.beforeBlocked" class="reminder-attention">
        <text>系统已关闭课前提醒。</text><button @click="settings('before')">去开启</button>
      </view>
      <view v-if="state.live && state.liveBlocked" class="reminder-attention">
        <text>系统已关闭实时课程。</text><button @click="settings('live')">去开启</button>
      </view>
      <view v-else-if="state.live && state.android >= 36 && !state.focusAvailable && state.promotion === false" class="reminder-attention">
        <text>当前仅显示普通通知。可检查「{{ capsuleName }}」设置。</text>
        <button @click="settings('promotion')">去设置</button>
      </view>
      <view v-else-if="state.live && !supportsCountdown" class="reminder-empty">
        <text class="reminder-hint">当前设备未提供可用的实时更新接口，可在通知栏查看课程进度。</text>
      </view>
      <view v-if="lockBlocked" class="reminder-attention">
        <text>系统未允许「{{ lockBlocked === 'before' ? '课前提醒' : '实时课程' }}」显示在锁屏上。</text>
        <button @click="settings(lockBlocked)">去开启</button>
      </view>
      <view v-if="state.failed || widgetSyncStatus.state === 'error'" class="reminder-attention">
        <text>提醒未同步，请重试。</text><button :disabled="busy" @click="retry">重新同步</button>
      </view>
      <view v-else-if="!state.next" class="reminder-empty">
        <text v-if="store.isDemo" class="reminder-hint">导入课表并确认学期后，课程提醒才会生效。</text>
        <text v-else-if="!store.schedule.semester.confirmed" class="reminder-hint">请先在「学期与导入」确认学期日期。</text>
        <text v-else-if="(state.before && !state.beforeBlocked) || (state.live && !state.liveBlocked)" class="reminder-hint">本学期暂无需要提醒的课程。</text>
      </view>
    </template>
    <view class="reminder-system">
      <view class="reminder-heading reminder-system-heading">
        <text>系统设置</text>
        <button class="reminder-help" :aria-expanded="guideOpen" aria-controls="reminder-guide" @click="guideOpen = !guideOpen">
          <text>三种提醒怎么开</text>
          <view class="reminder-chevron" :class="{ open: guideOpen }"><AppIcon name="down" :size="15" color="#486f99" /></view>
        </button>
      </view>
      <view id="reminder-guide" class="reminder-guide" :class="{ open: guideOpen }" :aria-hidden="!guideOpen">
        <view class="reminder-guide-body">
          <view class="reminder-instructions">
            <text>开启「课前提醒」和「实时课程」，设置课前倒计时，再允许通知和后台运行。</text>
            <text>支持「{{ capsuleName }}」的设备可分时显示课程进度，两段相接时连续显示。通知栏保留进度至下课。</text>
            <text>清除普通通知不影响稍后的倒计时。连堂只提醒一次。下一门课仍会提前通知，有课间才会显示倒计时。</text>
          </view>
        </view>
      </view>
      <view class="reminder-group">
        <button class="reminder-row" @click="settings('notifications')">
          <view class="reminder-copy">
            <text class="reminder-label">通知管理</text>
            <text class="reminder-hint">{{ notificationHint }}</text>
          </view>
          <text v-if="!state.allowed" class="reminder-action">去开启</text>
          <AppIcon name="right" :size="16" color="#738da5" />
        </button>
        <button v-if="state.android >= 31" class="reminder-row" :disabled="!state.needsExact" @click="settings('exact')">
          <view class="reminder-copy">
            <text class="reminder-label">闹钟和提醒</text>
            <text v-if="state.needsExact" class="reminder-hint">允许设置精确闹钟，避免提醒延迟。</text>
          </view>
          <text v-if="state.needsExact" class="reminder-action">去开启</text>
          <AppIcon v-if="state.needsExact" name="right" :size="16" color="#738da5" />
          <view v-else class="reminder-allowed"><AppIcon name="check" :size="16" color="#477566" /><text>已允许</text></view>
        </button>
        <button class="reminder-row" @click="settings('background')">
          <view class="reminder-copy"><text class="reminder-label">后台运行</text><text class="reminder-hint">{{ state.background }}</text></view>
          <AppIcon name="right" :size="16" color="#738da5" />
        </button>
      </view>
    </view>
  </view>
  <text v-else class="reminder-hint">当前安装包未包含课程提醒，请更新应用。</text>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import { useScheduleStore } from '../stores/schedule'
import { updateForeground } from '../services/app-update'
import { openCourseRefreshSettings, openWidgetBackgroundSettings, widgetSyncStatus } from '../services/widget-sync'
import {
  readReminders, writeReminders, dismissReminder, openNotificationPage, requestNotificationPermission,
  liveNotificationName, LIVE_FULL_CLASS, MAX_REMINDER_MINUTES,
  type NotificationPage, type ReminderOptions,
} from '../services/course-reminders'

const store = useScheduleStore()
const state = ref(readReminders())
const busy = ref(false)
const message = ref('')
const enabled = computed(() => state.value?.before || state.value?.live)
const guideOpen = ref(false)
const capsuleName = computed(() => liveNotificationName(state.value ?? {}))
const supportsCountdown = computed(() => {
  const s = state.value
  return s && (s.focusAvailable || (s.android >= 36 && s.promotion !== false))
})
const lockBlocked = computed(() => {
  const s = state.value
  if (s?.before && s.beforeLockBlocked) return 'before'
  if (s?.live && s.liveLockBlocked) return 'live'
  return null
})
type Phase = 'before' | 'live'
type TimeField = 'minutes' | 'countdownMinutes' | 'liveStartMinutes' | 'liveEndMinutes'
const labels = computed(() => ({
  minutes: '通知提前', countdownMinutes: '倒计时提前',
  liveStartMinutes: '上课后显示', liveEndMinutes: state.value?.liveStartMinutes ? '下课前再显示' : '下课前显示',
}))
const fields = computed<Record<Phase, TimeField[]>>(() => {
  const s = state.value
  const canShow = s?.live && supportsCountdown.value
  return {
    before: !s?.before ? [] : canShow ? ['minutes', 'countdownMinutes'] : ['minutes'],
    live: !canShow ? [] : s.liveStartMinutes === LIVE_FULL_CLASS ? ['liveStartMinutes'] : ['liveStartMinutes', 'liveEndMinutes'],
  }
})
const liveHint = computed(() => {
  const s = state.value
  if (!supportsCountdown.value) return '在通知栏静音显示进度，直到下课'
  if (!s?.live) return '显示课程进度和下课时间'
  if (s.liveStartMinutes === LIVE_FULL_CLASS) return capsuleName.value + '持续显示至下课'
  if (!s.liveStartMinutes && !s.liveEndMinutes) return '上课期间仅在通知栏显示进度'
  return capsuleName.value + '分段显示，通知保留至下课'
})
const rows = computed(() => [
  { key: 'before', title: '课前提醒', hint: '提前发送通知，连堂只提醒一次' },
  { key: 'live', title: '实时课程', hint: liveHint.value },
] as const)

const editing = ref<TimeField | null>(null)
const draft = ref(0)
const minTime = computed(() => editing.value === 'minutes' ? 1 : 0)
const maxTime = computed(() => editing.value === 'countdownMinutes' ? state.value?.minutes ?? 1 : MAX_REMINDER_MINUTES)
const presets = computed(() => {
  const limit = maxTime.value
  if (editing.value === 'liveStartMinutes') return [0, 5, 10, 15, 30, LIVE_FULL_CLASS]
  if (editing.value === 'minutes') return [5, 10, 15, 20, 30, 60]
  if (limit <= 5) return Array.from({ length: limit + 1 }, (_, i) => i)
  return [0, 5, 10, 15, 20].filter(n => n < limit).concat(Math.min(30, limit))
})
function durationText(n: number) {
  return n === LIVE_FULL_CLASS ? '全程' : n === 0 ? '关闭' : n + ' 分钟'
}
function editTime(field: TimeField) {
  if (!state.value || editing.value === field) { editing.value = null; return }
  editing.value = field
  draft.value = state.value[field]
}
async function commitTime() {
  const field = editing.value
  if (!field || draft.value > maxTime.value) return
  if (draft.value < minTime.value && !(field === 'liveStartMinutes' && draft.value === LIVE_FULL_CLASS)) return
  await save({ [field]: draft.value })
  if (!message.value) editing.value = null
}
async function dismiss(key: Phase) {
  const token = key === 'before' ? state.value?.beforeToken : state.value?.liveToken
  if (busy.value || !token) return
  busy.value = true
  message.value = ''
  try { state.value = await dismissReminder(key === 'before', token) }
  catch { message.value = '未能收起提醒，请重试。' }
  finally { busy.value = false }
}
const notificationHint = computed(() => {
  const s = state.value
  if (!s?.allowed) return '先打开「允许通知」，再开启课前提醒和实时课程。'
  const channels = s.android < 26 ? '允许横幅和锁屏通知。' : '允许两类课程通知在锁屏显示。'
  if (s.honor && s.android >= 37 && s.live) return channels + '开启「灵动胶囊」。若通知顶部只剩箭头，请关闭「置顶通知」。'
  return channels + (s.live ? `如有「${capsuleName.value}」选项，请开启。` : '')
})
function refresh() { state.value = readReminders() }
// On Android 13+ with an older target SDK, creating the first channel can
// trigger a system-managed prompt without an app resume or a JS callback.
let permissionCheck: ReturnType<typeof setTimeout> | undefined
function waitForSystemPrompt(remaining = 30) {
  clearTimeout(permissionCheck)
  if (remaining < 1) return
  permissionCheck = setTimeout(() => {
    if (!enabled.value || !updateForeground.value || state.value?.allowed) return
    if (!busy.value) refresh()
    if (state.value?.allowed) void store.reconcileWidgets()
    else waitForSystemPrompt(remaining - 1)
  }, 1000)
}
onUnmounted(() => clearTimeout(permissionCheck))
watch([updateForeground, widgetSyncStatus], () => {
  if (!busy.value) refresh()
})
function settings(page: NotificationPage | 'background' | 'exact') {
  const opened = page === 'background' ? openWidgetBackgroundSettings()
    : page === 'exact' ? openCourseRefreshSettings() : openNotificationPage(page)
  message.value = opened ? '' : '请在系统的应用设置中打开对应权限。'
}
function toggle(key: Phase | 'pinBefore' | 'lockDetails') {
  editing.value = null
  if (state.value) void save({ [key]: !state.value[key] })
}
async function save(change: Partial<ReminderOptions>) {
  if (!state.value || busy.value) return
  const wasEnabled = enabled.value
  busy.value = true
  message.value = ''
  try {
    const next = await writeReminders({ ...state.value, ...change })
    state.value = next
    if (!wasEnabled && !next.allowed && next.android >= 33) {
      if (next.canRequest) {
        await requestNotificationPermission()
        await store.reconcileWidgets()
      } else waitForSystemPrompt()
    }
  } catch {
    message.value = '提醒设置保存失败，请重试。'
  } finally {
    busy.value = false
    refresh()
  }
}
async function retry() {
  busy.value = true
  try { await store.reconcileWidgets(true) } finally { busy.value = false; refresh() }
}
</script>

<style scoped>
.course-reminders { color:#203047; --row-inset:16px; }
.reminder-heading { display:block; margin:0 2px 9px; font-size:13px; line-height:1.5; font-weight:600; color:#526b85; }
.reminder-group { padding:0 var(--row-inset); background:#fff; border-radius:14px; }
.reminder-option { display:flex; flex-direction:column; }
.reminder-option + .reminder-option, .reminder-row + .reminder-row { border-top:1px solid #e7edf4; }
.reminder-row, .reminder-attention { display:flex; align-items:center; gap:12px; }
.reminder-row { width:100%; min-height:54px; margin:0; padding:15px 0; justify-content:space-between; text-align:left; background:transparent; }
.reminder-copy { flex:1; min-width:0; display:flex; flex-direction:column; gap:4px; }
.reminder-label { font-size:15px; font-weight:600; color:#203047; line-height:1.45; }
.reminder-hint, .reminder-error { display:block; font-size:12px; line-height:1.6; color:#60748a; }
.reminder-switch { flex:none; width:38px; height:23px; padding:2px; border-radius:14px; background:#dce3eb; }
.reminder-switch view { width:19px; height:19px; background:white; border-radius:50%; box-shadow:0 1px 3px #1d2b3b20; }
.reminder-switch.on { background:#527da8; }
.reminder-switch.on view { transform:translateX(15px); }
.subheading { margin-top:20px; }
.timing { margin:0 0 14px; background:#eff4fa; border-radius:12px; font-variant-numeric:tabular-nums; }
.timing button, .dismiss-row button { display:flex; align-items:center; justify-content:center; margin:0; padding:0;
  color:#41658d; background:transparent; border-radius:9px; font-size:13px; line-height:1.4; }
.timing-fields { display:flex; padding:3px; }
.timing .timing-field { flex:1; min-width:0; display:grid; grid-template-columns:1fr auto; gap:1px 4px;
  padding:6px 12px; text-align:left; min-height:54px; }
.timing-field + .timing-field { position:relative; }
.timing-field + .timing-field::before { content:""; position:absolute; left:0; top:18%; height:64%; width:1px; background:#d3dfec; }
.timing-label { color:#526a85; font-size:12px; }
.timing-value { display:flex; align-items:baseline; gap:4px; color:#305982; font-size:17px; font-weight:600; line-height:1.3; }
.timing-unit { font-weight:400; font-size:12px; }
.timing-field .reminder-chevron { grid-column:2; grid-row:1 / 3; }
.timing .single .timing-field { grid-template-columns:1fr auto auto; gap:9px; min-height:40px; }
.single .timing-field .reminder-chevron { grid-column:3; grid-row:1; }
.timing-field.selected, .timing-field:active { background:#dfeaf6; }
.timing-field.selected::before, .timing-field.selected + .timing-field::before { display:none; }
.time-editor { padding:4px 9px 9px; }
.time-presets, .time-actions, .dismiss-row { display:flex; align-items:center; gap:6px; }
.time-presets button { flex:1; min-width:0; min-height:34px; background:#fff; font-weight:500; white-space:nowrap; }
.time-actions { margin-top:8px; }
.time-actions button { min-height:38px; }
.time-actions .time-step { width:38px; background:#fff; font-size:20px; }
.time-step[disabled] { opacity:.45; }
.time-draft { width:72px; font-size:15px; font-weight:600; text-align:center; color:#284e77; }
.time-actions .time-cancel { margin-left:auto; min-width:40px; }
.time-actions .time-confirm { min-width:54px; }
.time-presets .chosen, .time-actions .time-confirm { color:#fff; background:#486f99; font-weight:600; }
.time-editor .reminder-hint { margin:7px 2px 0; }
.dismiss-row { justify-content:space-between; margin-top:-8px; padding-bottom:6px; }
.dismiss-row button { min-height:40px; font-weight:600; }
.reminder-empty .reminder-hint, .reminder-error { margin:12px 3px 0; }
.reminder-attention { margin-top:10px; padding:3px var(--row-inset); border-radius:12px; color:#38597b; background:#e9f1fa; font-size:13px; line-height:1.6; }
.reminder-attention button { display:flex; align-items:center; flex:none; margin:0 0 0 auto; min-height:44px; line-height:1.4; font-size:13px; font-weight:600; color:#345f88; background:none; }
.reminder-system { margin-top:11px; }
.reminder-system-heading, .reminder-help, .reminder-allowed, .reminder-chevron { display:flex; align-items:center; }
.reminder-system-heading { justify-content:space-between; margin-bottom:1px; }
.reminder-help, .reminder-action { color:#486f99; font-size:13px; font-weight:600; }
.reminder-help { gap:4px; min-height:44px; padding:0 0 0 10px; margin:0; background:transparent; line-height:1.5; }
.reminder-action { flex:none; margin-right:-8px; }
.reminder-allowed { flex:none; gap:4px; color:#477566; font-size:13px; line-height:1.5; }
.reminder-row[disabled] { opacity:1; background:transparent; }
.reminder-chevron.open { transform:rotate(180deg); }
.reminder-guide { display:grid; grid-template-rows:0fr; opacity:0; }
.reminder-guide.open { grid-template-rows:1fr; opacity:1; }
.reminder-guide-body { min-height:0; overflow:hidden; }
.reminder-instructions { padding:13px var(--row-inset); margin-bottom:10px; border-radius:14px; background:#e9f1fa; color:#38597b; font-size:13px; line-height:1.6; }
.reminder-instructions text { display:block; }
.reminder-instructions text + text { margin-top:7px; }
.reminder-error { color:#ad463f; }
.course-reminders button::after { border:0; }
.course-reminders button:focus-visible { outline:2px solid #527da8; outline-offset:-2px; }
@media (max-width:350px) {
  .course-reminders { --row-inset:12px; }
  .timing .timing-field { padding:6px 8px; }
  .time-presets, .time-actions { gap:4px; }
  .time-presets button { font-size:12px; }
  .time-draft { width:60px; font-size:14px; }
  .time-actions .time-step { width:34px; }
  .time-actions .time-confirm { min-width:44px; }
}
@media (prefers-reduced-motion:no-preference) {
  .course-reminders:not(.still) .reminder-guide { transition:grid-template-rows .25s ease, opacity .25s ease; }
  .course-reminders:not(.still) .reminder-chevron { transition:transform .25s ease; }
  .reminder-switch view { transition:transform .18s ease; }
  .reminder-switch, .time-presets button { transition:background-color .18s ease, color .18s ease; }
  .course-reminders:not(.still) .time-editor { animation:time-in .25s ease; }
}
@keyframes time-in { from { opacity:0; transform:translateY(-4px); } to { opacity:1; transform:translateY(0); } }
.still .reminder-switch view, .still .reminder-switch, .still .time-presets button { transition:none; }
</style>
