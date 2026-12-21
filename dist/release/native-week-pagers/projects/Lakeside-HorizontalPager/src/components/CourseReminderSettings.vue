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
        <view v-if="row.key === 'before' && state.before" class="reminder-lead">
          <text class="reminder-caption">提前提醒</text>
          <view class="reminder-choices" role="group" aria-label="提前提醒时间">
            <button v-for="n in [5, 10, 15, 30]" :key="n" class="reminder-minute"
              :disabled="busy" :aria-pressed="state.minutes === n" :class="{ chosen: state.minutes === n }"
              @click="state.minutes !== n && save({ minutes: n })"><text>{{ n }} 分钟</text></button>
          </view>
        </view>
      </view>
    </view>
    <text v-if="message" class="reminder-error" role="alert">{{ message }}</text>
    <template v-if="enabled && state.allowed">
      <view v-if="state.before && state.beforeBlocked" class="reminder-attention">
        <text>系统已关闭课前提醒。</text><button @click="settings('before')">去开启</button>
      </view>
      <view v-if="state.live && state.liveBlocked" class="reminder-attention">
        <text>系统已关闭实时课程。</text><button @click="settings('live')">去开启</button>
      </view>
      <view v-else-if="state.live && state.android >= 36 && state.promotion === false" class="reminder-attention">
        <text>当前仅显示普通通知，请允许{{ state.honor ? '灵动胶囊' : '实时更新' }}。</text>
        <button @click="settings('promotion')">去设置</button>
      </view>
      <view v-if="state.failed || widgetSyncStatus.state === 'error'" class="reminder-attention">
        <text>提醒未同步，请重试。</text><button :disabled="busy" @click="retry">重新同步</button>
      </view>
      <view v-else-if="!state.next" class="reminder-empty">
        <text v-if="store.isDemo" class="reminder-hint">导入课表并确认学期后生效，示例课程不会提醒。</text>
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
            <text>打开上方两个开关，再按下方提示授权。</text>
            <view class="reminder-stages">
              <view><text>课前 {{ state.minutes }} 分钟</text><text>通知栏提醒</text></view>
              <view><text>课前 {{ Math.min(state.minutes, 10) }} 分钟</text><text>{{ capsuleName }}</text></view>
              <view><text>上课后</text><text>课程进度</text></view>
            </view>
            <text class="reminder-hint">支持{{ capsuleName }}的手机还会显示教室和倒计时。通知栏可查看课程详情，不会重复提醒。</text>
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
  readReminders, writeReminders, openNotificationPage, requestNotificationPermission,
  type NotificationPage, type ReminderOptions,
} from '../services/course-reminders'

const store = useScheduleStore()
const state = ref(readReminders())
const busy = ref(false)
const message = ref('')
const enabled = computed(() => state.value?.before || state.value?.live)
const guideOpen = ref(false)
const capsuleName = computed(() => state.value?.honor ? '灵动胶囊' : '灵动岛')
const rows = [
  { key: 'before', title: '课前提醒', hint: '提前发送通知，连堂只提醒一次' },
  { key: 'live', title: '实时课程', hint: '静音显示上课进度和下课时间，下课后自动收起' },
] as const
const notificationHint = computed(() => {
  const s = state.value
  if (!s?.allowed) return '先打开「允许通知」，再开启课前提醒和实时课程。'
  if (s.android < 26) return '允许通知，开启横幅和锁屏提醒。'
  const channels = '允许「课前提醒」和「实时课程」两类通知。'
  if (s.android < 36) return channels + '如有实时通知选项，也请开启。'
  return channels + (s.honor ? '打开「灵动胶囊」。' : '打开「实时更新」。')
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
function toggle(key: 'before' | 'live') {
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
.reminder-lead { padding:0 0 16px; }
.reminder-caption { display:block; margin-bottom:8px; font-size:12px; color:#52687d; line-height:1.5; }
.reminder-choices { display:flex; gap:3px; padding:3px; background:#f0f4f9; border-radius:12px; }
.reminder-choices .reminder-minute {
  flex:1 1 0; display:flex; align-items:center; justify-content:center; margin:0; padding:0;
  min-width:0; min-height:38px; border-radius:9px; color:#49627d; background:transparent;
  font-size:13px; line-height:1.4; white-space:nowrap; font-variant-numeric:tabular-nums;
}
.reminder-minute.chosen { color:#fff; background:#486f99; font-weight:600; }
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
.reminder-stages { display:flex; margin:12px 0; text-align:center; }
.reminder-stages view { flex:1; display:flex; flex-direction:column; gap:2px; font-size:12px; }
.reminder-stages view + view { border-left:1px solid #c9d9e9; }
.reminder-stages view text:last-child { font-size:14px; font-weight:600; }
.reminder-error { color:#ad463f; }
.course-reminders button::after { border:0; }
.course-reminders button:focus-visible { outline:2px solid #527da8; outline-offset:-2px; }
@media (max-width:350px) {
  .course-reminders { --row-inset:12px; }
  .reminder-choices .reminder-minute { font-size:12px; }
}
@media (prefers-reduced-motion:no-preference) {
  .course-reminders:not(.still) .reminder-guide { transition:grid-template-rows .25s ease, opacity .25s ease; }
  .course-reminders:not(.still) .reminder-chevron { transition:transform .25s ease; }
  .reminder-switch view { transition:transform .18s ease; }
  .reminder-switch, .reminder-minute { transition:background-color .18s ease, color .18s ease; }
}
.still .reminder-switch view, .still .reminder-switch, .still .reminder-minute { transition:none; }
</style>
