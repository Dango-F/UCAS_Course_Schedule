<template>
  <button class="directory-link" :idle-work="prepareWork" :change:idle-work="idleView.configure">
    <AppIcon :name="icon" :size="21" color="#426b8e" />
    <view class="entry-copy">
      <text class="entry-label">{{ label }}</text>
      <text class="entry-description">{{ description }}</text>
    </view>
    <text v-if="value" class="entry-value">{{ value }}</text>
    <view v-if="updateAvailable" class="update-dot" role="img" aria-label="有新版本" :aria-hidden="value ? 'true' : undefined" />
    <AppIcon name="right" :size="15" color="#738da5" />
  </button>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import AppIcon from './AppIcon.vue'
export default defineComponent({
  components: { AppIcon },
  props: {
    icon: { type: String, required: true }, label: { type: String, required: true },
    description: { type: String, required: true }, value: String, updateAvailable: Boolean,
    prepareWork: Object as PropType<{ step: number; quiet: number }>
  },
  emits: ['prepare'],
  methods: { preparedInView(step: number) { this.$emit('prepare', step) } }
})
</script>
<script module="idleView" lang="renderjs">
import { whenViewIdle } from './view-idle.js'
export default {
  beforeUnmount() { this.stopWaiting?.() },
  methods: {
    configure(job, previous, owner, instance) {
      this.stopWaiting?.()
      if (job) this.stopWaiting = whenViewIdle(instance.$el, job.quiet, () => owner.callMethod('preparedInView', job.step))
    }
  }
}
</script>

<style scoped>
.directory-link { position:relative; display:flex; align-items:center; width:100%; min-height:63px; gap:11px; padding:10px 12px; background:#fff; text-align:left; }
.directory-link::after { border:0; }
.entry-copy { flex:1; min-width:0; display:grid; gap:4px; }
.entry-label { color:#203047; font-size:14px; font-weight:650; line-height:1.35; }
.entry-description,.entry-value { color:#5d738b; font-size:11px; line-height:1.45; overflow-wrap:anywhere; }
.entry-value { max-width:32%; text-align:right; }
.update-dot { flex:none; width:6px; height:6px; border-radius:50%; background:#d64b50; }
@media (max-width:374px) { .directory-link { gap:8px; padding-inline:10px; } }
</style>
