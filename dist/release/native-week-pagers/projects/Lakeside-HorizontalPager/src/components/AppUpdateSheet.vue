<template>
  <BottomSheet :open="open" title="应用更新" compact-header style="--sheet-bottom-gap: 6px"
    :reduced-motion="reducedMotion" @close="emit('dismiss', false)">
    <view v-if="release" class="release">
      <view class="release-heading">
        <view class="release-mark"><AppIcon name="lake" :size="28" color="#527da8" /></view>
        <view class="release-version">
          <text class="release-title">湖畔课表 {{ release.versionName }}</text>
          <text class="release-meta number">当前 {{ installedVersion }} · Android · {{ sizeLabel }}</text>
        </view>
      </view>
      <view v-if="highlights.length" class="release-notes">
        <text v-for="(line, i) in highlights" :key="i">{{ line }}</text>
      </view>
      <button class="primary-button" :disabled="!!status" @click="download">{{ status || '下载安装包' }}<AppIcon name="arrow" :size="17" color="#ffffff" /></button>
      <text class="release-source-hint">优先从 Gitee 下载，失败时自动切换到 GitHub。</text>
      <view class="release-actions">
        <button @click="emit('dismiss', false)">明天提醒</button>
        <button @click="emit('dismiss', true)">跳过此版本</button>
      </view>
    </view>
  </BottomSheet>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
// #ifdef APP-PLUS
import * as plugin from '@/uni_modules/lakeside-widget'
// #endif
import AppIcon from './AppIcon.vue'
import BottomSheet from './BottomSheet.vue'
import { installedVersion, downloadUpdate, type TransferResult, type AppRelease } from '../services/app-update'

const props = defineProps<{ open: boolean; release: AppRelease | null; reducedMotion: boolean }>()
const emit = defineEmits<{ dismiss: [ignore: boolean] }>()
const sizeLabel = computed(() => ((props.release?.size || 0) / 1048576).toFixed(1) + ' MB')
// Show the first three non-heading lines of the release.
const highlights = computed(() => (props.release?.notes || '').split(/\r?\n/)
  .map(line => line.trim()).filter(line => line && !line.startsWith('#'))
  .slice(0, 3).map(line => line.replace(/^[-*+]\s+/, '').replace(/\*\*|__/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')))
const status = ref('')
function transfer(url: string, size: number, sha256: string): Promise<TransferResult> {
  return new Promise((resolve, reject) => {
    // #ifdef APP-PLUS
    plugin.downloadPackage({ url, size, sha256, complete: result => {
      resolve(result === 'ok' || result === 'storage' ? result : 'failed')
    } })
    // #endif
    // #ifndef APP-PLUS
    reject(new Error('Android only'))
    // #endif
  })
}
async function download() {
  const release = props.release
  if (!release || status.value) return
  const result = await downloadUpdate(release, transfer, source => { status.value = source + ' 下载中…' })
  status.value = ''
  if (result === 'ok') {
    if (props.open && props.release === release) emit('dismiss', false)
    uni.showModal({
      title: '安装包已校验', content: '请在系统下载列表中打开 ' + release.apk + ' 完成安装。',
      confirmText: '查看下载', cancelText: '稍后',
      success: res => {
        // #ifdef APP-PLUS
        if (res.confirm && !plugin.openDownloads()) uni.showToast({ title: '请在文件管理中查看下载', icon: 'none' })
        // #endif
      }
    })
  } else {
    uni.showModal({ title: result === 'storage' ? '保存失败' : '下载失败', showCancel: false,
      content: result === 'storage' ? '请检查存储空间后重试。' : '两个下载源均未能提供完整安装包，请稍后重试。' })
  }
}
</script>

<style scoped>
.release-heading { display:flex; align-items:center; gap:13px; margin:0 0 10px; }
.release-mark { display:grid; place-items:center; flex:none; width:50px; height:50px; border-radius:16px; background:#edf3f8; }
.release-version { display:grid; gap:2px; min-width:0; }
.release-title { color:#284460; font-size:21px; font-weight:650; line-height:1.3; overflow-wrap:anywhere; }
.release-meta { color:#61768b; font-size:12px; }
.release-notes { display:grid; gap:4px; padding:9px 16px; margin-bottom:10px; border-radius:12px; background:#f6f8fc; }
.release-notes text { display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:2; overflow:hidden; overflow-wrap:anywhere; color:#435970; font-size:13px; line-height:1.5; }
.release .primary-button { width:100%; }
.release-source-hint { display:block; margin-top:5px; color:#687a8d; font-size:11px; line-height:1.45; text-align:center; }
.release-actions { display:flex; gap:6px; margin-top:2px; }
.release-actions button { display:flex; align-items:center; justify-content:center; flex:1; min-height:44px; border-radius:12px; color:#536d86; font-size:13px; }
</style>
