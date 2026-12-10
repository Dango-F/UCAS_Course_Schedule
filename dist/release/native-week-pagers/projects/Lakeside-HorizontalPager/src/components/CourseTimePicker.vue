<template>
  <BottomSheet :open="value !== null" :title="title" :reduced-motion="reducedMotion" compact-header
    style="--sheet-bottom-gap: 12px" @close="$emit('close')">
    <view class="course-time-units" aria-hidden="true">
      <text v-for="column in columns" :key="column.label">{{ column.label }}</text>
    </view>
    <view class="course-time-dial">
      <picker-view class="course-time-wheel" :value="selection" indicator-style="height:44px"
        mask-style="background-image:linear-gradient(#fff, #ffffff35), linear-gradient(0deg, #fff, #ffffff35)"
        @change="choose">
        <picker-view-column v-for="(column, index) in columns" :key="column.label"
          role="spinbutton" tabindex="0" :aria-label="column.label" :aria-valuemin="0"
          :aria-valuemax="column.options.length - 1" :aria-valuenow="selection[index]"
          @keydown="step($event, index)">
          <view v-for="(option, position) in column.options" :key="option" class="course-time-number number"
            :class="{ 'is-selected': selection[index] === position }" aria-hidden="true">{{ option }}</view>
        </picker-view-column>
      </picker-view>
      <text class="course-time-colon" aria-hidden="true">:</text>
    </view>
    <button class="primary-button course-time-confirm" @click="$emit('confirm', selectedTime)">确定</button>
  </BottomSheet>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import BottomSheet from './BottomSheet.vue'
import { clockMinutes } from '../domain/schedule'

const props = defineProps<{ value: string | null; title: string; reducedMotion: boolean }>()
defineEmits<{ close: []; confirm: [value: string] }>()

const twoDigits = (n: number) => String(n).padStart(2, '0')
const columns = [
  { label: '小时', options: Array.from({ length: 24 }, (_, n) => twoDigits(n)) },
  { label: '分钟', options: Array.from({ length: 60 }, (_, n) => twoDigits(n)) },
]
const selection = ref([0, 0])
const selectedTime = computed(() => selection.value.map(twoDigits).join(':'))

watch(() => props.value, value => {
  if (value === null) return
  const minutes = clockMinutes(value) ?? 0
  selection.value = [Math.floor(minutes / 60), minutes % 60]
}, { immediate: true })

function choose(event: { detail: { value: number[] } }) {
  const [hour, minute] = event.detail.value
  if (columns[0].options[hour] !== undefined && columns[1].options[minute] !== undefined) {
    selection.value = [hour, minute]
  }
}

function step(event: KeyboardEvent, index: number) {
  const max = columns[index].options.length - 1
  if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
  event.preventDefault()
  const position = selection.value[index] + (event.key === 'ArrowUp' ? 1 : -1)
  selection.value = selection.value.map((current, column) => column === index
    ? Math.max(0, Math.min(max, position))
    : current)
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
