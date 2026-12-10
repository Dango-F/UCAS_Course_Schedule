<template>
  <view class="glass-engine" role="group" aria-label="液态玻璃方案">
    <text class="engine-title">液态玻璃方案</text>
    <button v-for="option in options" :key="option.value" class="engine-row"
      :aria-pressed="selected === option.value"
      :disabled="option.value === 'native' && !nativeGlassAvailable" @click="selectEngine(option.value)">
      <view class="engine-name"><text>{{ option.label }}</text><text v-if="option.value === 'web'" class="engine-note">不推荐</text></view>
      <AppIcon v-if="selected === option.value" name="check" :size="17" color="#426b8e" />
    </button>
    <text v-if="appearance.glassEngineSaveError" class="engine-note" role="alert">设置未能保存到设备</text>
    <text v-else-if="nativeGlassFailed && appearance.glassEngine === 'native'" class="engine-note" role="status">原生导航启动失败，已使用现有导航。点选原生方案可重试。</text>
    <text v-else-if="!nativeGlassAvailable" class="engine-note">原生方案需要支持 AGSL 的 Android 13 或更新版本。</text>
  </view>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from './AppIcon.vue'
import { nativeGlassAvailable, nativeGlassFailed } from '../services/native-glass'
import { type GlassEngine, useAppearanceStore } from '../stores/appearance'

const appearance = useAppearanceStore()
const options = [
  { label: '原生玻璃 · LiquidGlassView', value: 'native' },
  { label: 'CSS 实现', value: 'web' },
] as const
const selected = computed(() => nativeGlassAvailable.value && !nativeGlassFailed.value ? appearance.glassEngine : 'web')
function selectEngine(engine: GlassEngine) {
  nativeGlassFailed.value = false
  appearance.setGlassEngine(engine)
}
</script>

<style scoped>
.glass-engine { padding: 12px 16px 6px; border-top: 1px solid #e2eaf4; }
.engine-title { display:block; font-weight:650; font-size:13px; color:#263c55; }
.engine-row { width:100%; min-height:40px; display:flex; align-items:center; justify-content:space-between; gap:10px; text-align:left; font-size:13px; color:#315d89; }
.engine-row + .engine-row { border-top:1px solid #e2eaf4; }
.engine-row[disabled] { color:#718096; }
.engine-name { display:flex; align-items:center; gap:8px; }
.engine-name .engine-note { padding:0; }
.engine-note { display:block; padding:2px 0 6px; font-size:11px; color:#61758a; }
</style>
