<template>
  <view class="period-block">
    <view class="section-heading period-heading">
      <text class="section-title">作息时间</text>
      <view v-if="editing" class="period-actions">
        <button class="period-action period-cancel" role="button" tabindex="0" @click="cancel">取消</button>
        <button class="period-action period-save" role="button" tabindex="0" :disabled="!dirty" @click="save">保存</button>
      </view>
      <button v-else-if="!store.isDemo" class="period-action period-edit" role="button" tabindex="0" @click="start">
        <AppIcon name="edit" :size="14" color="#426b8e" /><text>调整</text>
      </button>
    </view>

    <view v-if="store.isDemo" class="period-card period-demo">
      <text>导入真实课表后可调整每节课的起止时间。</text>
    </view>

    <view v-else class="period-card">
      <view class="period-summary">
        <view class="period-mark"><AppIcon name="clock" :size="20" color="#527DA8" /></view>
        <view class="period-copy">
          <text class="period-title">{{ store.schedule.periods.length }} 节课 · 第 1 节 {{ firstStart }}</text>
          <text class="period-note">{{ store.periodsCustomized ? '已按你的作息调整' : '本校预设，可自行修改' }}</text>
        </view>
      </view>

      <view v-if="missingSections.length" class="period-warning" role="alert">
        <text>课表含第 {{ missingSections.join('、') }} 节，但当前作息表没有这些节次。补齐后会显示时间，否则相关课程标注“时间待确认”。</text>
      </view>

      <view v-if="editing" class="period-editor">
        <view v-for="(period, index) in draft" :key="period.section" class="period-row">
          <text class="period-index number">{{ period.section }}</text>
          <input v-model="period.start" class="period-input number" maxlength="5" :aria-label="`第 ${period.section} 节开始时间`" />
          <text class="period-dash">–</text>
          <input v-model="period.end" class="period-input number" maxlength="5" :aria-label="`第 ${period.section} 节结束时间`" />
          <button v-if="index === draft.length - 1 && draft.length > 1" class="period-remove" role="button" tabindex="0" @click="removeLast">删除</button>
        </view>
        <view class="period-editor-actions">
          <button class="period-add" role="button" tabindex="0" @click="addSection">增加一节</button>
          <button class="period-reset" role="button" tabindex="0" @click="resetPreset">恢复本校预设</button>
        </view>
        <text v-if="error" class="period-error" role="alert">{{ error }}</text>
      </view>

      <view v-else class="period-preview">
        <text v-for="period in store.schedule.periods" :key="period.section" class="period-chip number">{{ period.section }} {{ period.start }}</text>
      </view>
    </view>
    <text class="period-footnote">时间只影响课表的起止显示和桌面小组件，不改动教务原始数据。</text>
  </view>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import { FZFU_PERIODS, clonePeriods } from '../data/periods'
import type { Period } from '../domain/schedule'
import { useScheduleStore } from '../stores/schedule'

const store = useScheduleStore()
const editing = ref(false)
const draft = ref<Period[]>(clonePeriods(store.schedule.periods))
const error = ref('')

const dirty = computed(() => {
  const saved = store.schedule.periods
  return draft.value.length !== saved.length || draft.value.some((period, index) =>
    period.section !== saved[index]?.section || period.start !== saved[index]?.start || period.end !== saved[index]?.end)
})
const firstStart = computed(() => store.schedule.periods[0]?.start || '—')
const missingSections = computed(() => {
  const known = new Set(store.schedule.periods.map(period => period.section))
  const used = new Set(store.schedule.meetings.flatMap(meeting => meeting.sections))
  return [...used].filter(section => !known.has(section)).sort((a, b) => a - b)
})

watch(() => store.schedule.periods, periods => {
  if (!editing.value) draft.value = clonePeriods(periods)
}, { deep: true })

function start(): void {
  draft.value = clonePeriods(store.schedule.periods)
  error.value = ''
  editing.value = true
}
function cancel(): void {
  editing.value = false
  error.value = ''
  draft.value = clonePeriods(store.schedule.periods)
}
function save(): void {
  error.value = ''
  try {
    if (!store.updatePeriods(draft.value)) {
      error.value = '作息保存失败，请重试。'
      return
    }
    editing.value = false
    uni.showToast({ title: store.isDemo ? '已更新示例作息' : '作息已保存', icon: 'none' })
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '作息保存失败，请重试。'
  }
}
function addMinutes(clock: string, minutes: number): string {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(clock)
  if (!match) return '08:45'
  const total = Number(match[1]) * 60 + Number(match[2]) + minutes
  if (total >= 24 * 60) return '23:59'
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}
function addSection(): void {
  const last = draft.value[draft.value.length - 1]
  const start = last?.end || '08:00'
  draft.value.push({ section: draft.value.length + 1, start, end: addMinutes(start, 45) })
}
function removeLast(): void {
  if (draft.value.length <= 1) return
  draft.value.pop()
}
function resetPreset(): void {
  error.value = ''
  if (!store.resetPeriods()) {
    error.value = '恢复本校预设失败，请重试。'
    return
  }
  draft.value = clonePeriods(FZFU_PERIODS)
  editing.value = false
  uni.showToast({ title: '已恢复本校作息', icon: 'none' })
}
</script>

<style>
.period-block { margin-top:18px; }
.period-heading { display:flex; align-items:center; justify-content:space-between; gap:10px; }
.period-actions { display:flex; gap:8px; }
.period-action { display:flex; align-items:center; justify-content:center; gap:4px; height:30px; padding:0 11px; margin:0; border:0; border-radius:8px; background:#eef3f8; color:#426b8e; font-size:11px; font-weight:600; }
.period-action::after { border:0; }
.period-save { background:#527da8; color:#fff; }
.period-save[disabled] { opacity:.45; }
.period-card { padding:15px; overflow:hidden; border-radius:12px; background:#fff; box-shadow:0 1px 2px #1d2b3b0a; }
.period-demo { padding:14px 15px; color:#7c8ea2; font-size:11px; line-height:1.7; }
.period-summary { display:flex; align-items:center; gap:11px; }
.period-mark { width:28px; height:38px; flex-shrink:0; display:flex; align-items:center; justify-content:center; }
.period-copy { display:flex; flex:1; min-width:0; flex-direction:column; gap:4px; }
.period-title { color:#26374b; font-size:14px; font-weight:650; }
.period-note { color:#8796a8; font-size:10px; }
.period-warning { margin-top:11px; padding:9px 10px; border-radius:8px; background:#fdf5e8; color:#8a6428; font-size:10px; line-height:1.6; }
.period-editor { margin-top:12px; }
.period-row { display:flex; align-items:center; gap:7px; padding:6px 0; }
.period-row + .period-row { border-top:1px solid #edf1f5; }
.period-index { width:20px; color:#60748a; font-size:12px; text-align:center; }
.period-input { width:64px; height:34px; padding:0 6px; border:0; border-radius:8px; background:#f2f6fa; color:#2e3d51; font-size:13px; text-align:center; }
.period-dash { color:#9aa9b8; font-size:12px; }
.period-remove { margin-left:auto; padding:4px 8px; border:0; border-radius:6px; background:transparent; color:#b06a5e; font-size:10px; }
.period-remove::after { border:0; }
.period-editor-actions { display:flex; gap:8px; margin-top:11px; }
.period-add,.period-reset { flex:1; height:36px; margin:0; border:0; border-radius:9px; background:#eef3f8; color:#426b8e; font-size:11px; font-weight:600; }
.period-add::after,.period-reset::after { border:0; }
.period-reset { background:#f4f6f8; color:#6c7f93; }
.period-error { display:block; margin-top:9px; color:#b45245; font-size:11px; line-height:1.5; }
.period-preview { display:flex; flex-wrap:wrap; gap:6px; margin-top:12px; }
.period-chip { padding:5px 8px; border-radius:6px; background:#f2f6fa; color:#60748a; font-size:10px; }
.period-footnote { display:block; margin:9px 5px 0; color:#95a3b3; font-size:10px; line-height:1.6; }
</style>
