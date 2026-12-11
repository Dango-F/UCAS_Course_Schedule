<template>
  <BottomSheet :open="value !== null" :title="title" :reduced-motion="reducedMotion" compact-header
    style="--sheet-bottom-gap: 12px" @close="$emit('close')">
    <view class="course-time-units" aria-hidden="true">
      <text v-for="column in columns" :key="column.label">{{ column.label }}</text>
    </view>
    <view class="course-time-dial" @touchstart="cancelRecentering" @mousedown="cancelRecentering">
      <picker-view class="course-time-wheel" :value="positions" indicator-style="height:44px"
        mask-style="background-image:linear-gradient(#fff, #ffffff35), linear-gradient(0deg, #fff, #ffffff35)"
        @change="choose">
        <picker-view-column v-for="(column, index) in columns" :key="column.label"
          role="spinbutton" tabindex="0" :aria-label="column.label" :aria-valuemin="0"
          :aria-valuemax="column.size - 1" :aria-valuenow="selection[index]"
          :class="{ 'is-recentering': recentering[index] }"
          @keydown="step($event, index)">
          <view v-for="(option, position) in column.options" :key="position" class="course-time-number number"
            :class="{ 'is-selected': positions[index] === position }" aria-hidden="true">{{ option }}</view>
        </picker-view-column>
      </picker-view>
      <text class="course-time-colon" aria-hidden="true">:</text>
    </view>
    <button class="primary-button course-time-confirm" @click="$emit('confirm', selectedTime)">确定</button>
  </BottomSheet>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import BottomSheet from './BottomSheet.vue'
import { clockMinutes } from '../domain/schedule'

const props = defineProps<{ value: string | null; title: string; reducedMotion: boolean }>()
defineEmits<{ close: []; confirm: [value: string] }>()

const twoDigits = (n: number) => String(n).padStart(2, '0')
const cycleCount = 5
const middleCycle = Math.floor(cycleCount / 2)
const columns = [{ label: '小时', size: 24 }, { label: '分钟', size: 60 }].map(column => ({
  ...column,
  options: Array.from({ length: cycleCount * column.size }, (_, n) => twoDigits(n % column.size)),
}))
const positions = ref(columns.map(column => middleCycle * column.size))
const recentering = ref([false, false])
const selection = computed(() => positions.value.map((position, index) => position % columns[index].size))
const selectedTime = computed(() => selection.value.map(twoDigits).join(':'))
let recenterTimer: ReturnType<typeof setTimeout> | undefined
let transitionTimer: ReturnType<typeof setTimeout> | undefined

function middlePosition(position: number, index: number) {
  const size = columns[index].size
  return middleCycle * size + position % size
}

function cancelRecentering() {
  clearTimeout(recenterTimer)
}

function resetTransition() {
  clearTimeout(transitionTimer)
  recentering.value = [false, false]
}

watch(() => props.value, value => {
  cancelRecentering()
  resetTransition()
  if (value === null) return
  const minutes = clockMinutes(value) ?? 0
  positions.value = [Math.floor(minutes / 60), minutes % 60].map(middlePosition)
}, { immediate: true })

onBeforeUnmount(() => {
  cancelRecentering()
  clearTimeout(transitionTimer)
})

function selectPositions(next: number[]) {
  cancelRecentering()
  const nearEnd = next.map((position, index) => position <= 1 || position >= columns[index].options.length - 2)
  if (nearEnd.some(Boolean)) {
    // Continuous input can use the whole buffer before the picker settles.
    recentering.value = nearEnd
    clearTimeout(transitionTimer)
    transitionTimer = setTimeout(resetTransition, 40)
  }
  const centered = next.map(middlePosition)
  positions.value = next.map((position, index) => nearEnd[index] ? centered[index] : position)
  if (positions.value.some((position, index) => position !== centered[index])) {
    // Let the built-in wheel finish its 200 ms snap before moving to the identical center cycle.
    recenterTimer = setTimeout(() => { positions.value = centered }, 260)
  }
}

function choose(event: { detail: { value: number[] } }) {
  const next = event.detail.value
  if (next.length === columns.length && next.every((position, index) => columns[index].options[position] !== undefined)) {
    selectPositions(next)
  }
}

function step(event: KeyboardEvent, index: number) {
  if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
  event.preventDefault()
  const next = [...positions.value]
  next[index] += event.key === 'ArrowUp' ? 1 : -1
  selectPositions(next)
}
</script>

<style scoped>
.course-time-units {
  display:grid;
  grid-template-columns:repeat(2,minmax(0,1fr));
  margin-top:12px;
  color:#60748c;
  font-size:12px;
  font-weight:600;
  text-align:center;
}
.course-time-dial { position:relative; margin:2px 0 10px; }
.course-time-dial::before {
  content:'';
  position:absolute;
  inset:50% 0 auto;
  height:44px;
  transform:translateY(-50%);
  border-radius:12px;
  background:#e9f2fa;
}
.course-time-wheel { position:relative; height:132px; }
.course-time-wheel :deep(.uni-picker-view-indicator)::before,
.course-time-wheel :deep(.uni-picker-view-indicator)::after { content:none; }
.course-time-wheel :deep(.is-recentering .uni-picker-view-content) { transition:none !important; }
.course-time-wheel :deep(uni-picker-view-column:focus-visible) {
  outline:2px solid #527da8;
  outline-offset:-2px;
  border-radius:12px;
}
.course-time-number {
  display:grid;
  place-items:center;
  height:44px;
  color:#536c87;
  font-size:25px;
  font-weight:550;
  line-height:1;
}
.course-time-number.is-selected { color:#264d74; font-size:28px; font-weight:720; }
.course-time-colon {
  position:absolute;
  left:50%;
  top:50%;
  transform:translate(-50%,-52%);
  color:#527da8;
  font-size:24px;
  font-weight:650;
  pointer-events:none;
}
</style>
