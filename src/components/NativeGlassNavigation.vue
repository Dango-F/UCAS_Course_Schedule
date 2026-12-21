<template>
  <view id="native-glass-anchor" class="liquid-nav native-glass-anchor" :inert="!visible || undefined"
    :data-navigation-hidden="!visible ? 'true' : undefined"
    :native-config="config" :change:native-config="nativeNav.configure">
    <view class="glass-bar" aria-hidden="true" />
    <button class="glass-wake" :class="{ 'native-wake-pending': !presented }" aria-label="显示导航栏"><view /></button>
  </view>
</template>

<script lang="ts">
import { computed, defineComponent, onBeforeUnmount, ref, watch } from 'vue'
import { failNativeGlass, nativeGlassPresented, sendNativeGlassState } from '../services/native-glass'
import { useAppearanceStore } from '../stores/appearance'
import { NAVIGATION_ITEMS } from './navigation-items'
import { PANEL_EXIT_DURATION } from './panel-slide'

export default defineComponent({
  props: { activeIndex: { type: Number, required: true }, visible: Boolean, launchFade: Boolean, controlsOpen: Boolean, returning: Boolean, reducedMotion: Boolean },
  emits: ['select'],
  setup(props) {
    const appearance = useAppearanceStore()
    const token = 'glass-' + Math.random().toString(36).slice(2)
    let disposed = false
    const epoch = ref(0)
    let deadline: ReturnType<typeof setTimeout> | undefined
    watch(() => props.visible, visible => {
      clearTimeout(deadline)
      // A temporary cover hides the same native bar. Keep it selected until a real failure.
      epoch.value += 1
      if (visible) deadline = setTimeout(failNativeGlass, 1200)
    }, { immediate: true })
    onBeforeUnmount(() => {
      disposed = true
      sendNativeGlassState(JSON.stringify({ token, dispose: true }))
      clearTimeout(deadline)
      nativeGlassPresented.value = false
    })
    return {
      config: computed(() => ({
        token, epoch: epoch.value, activeIndex: props.activeIndex, visible: props.visible, reducedMotion: props.reducedMotion,
        navVisibility: appearance.navVisibility, launchFade: props.launchFade, controlsOpen: props.controlsOpen, returning: props.returning,
        returnDuration: PANEL_EXIT_DURATION,
        blur: appearance.nativeMaterial.blur, tint: appearance.nativeMaterial.tint,
        items: NAVIGATION_ITEMS,
      })),
      publishIfMounted(state: string) { if (!disposed) sendNativeGlassState(state) },
      setControl: appearance.setNativeControl,
      presented: nativeGlassPresented,
      confirmDraw(value: number) {
        if (props.visible && value === epoch.value) {
          clearTimeout(deadline)
          nativeGlassPresented.value = true
        }
      },
    }
  },
  methods: {
    sendState(state: string) { this.publishIfMounted(state) },
    confirmFirstDraw(value: number) { this.confirmDraw(value) },
    selectTab(index: number) {
      if (this.visible && index >= 0 && index < NAVIGATION_ITEMS.length) this.$emit('select', index)
    },
    nativeControl(event: { key: 'blur' | 'tint'; value: number; commit: boolean }) {
      this.setControl(event.key, event.value, event.commit)
    },
    nativeUnavailable: failNativeGlass,
  },
})
</script>

<script module="nativeNav" lang="renderjs">
import { mountNativeGlassNavigation } from './native-glass-navigation.js'
export default {
  mounted() {
    this.bind(this.$ownerInstance)
  },
  beforeUnmount() {
    this.binding?.destroy()
    this.binding = null
  },
  methods: {
    bind(owner) {
      if (this.binding || !owner || !this.config?.token) return
      const root = document.getElementById('native-glass-anchor')
      if (!root?.querySelector('.glass-bar') || !root.closest('.phone-canvas')?.querySelector('.navigation-anchor-heading')) return
      this.binding = mountNativeGlassNavigation(root, this.config.token, {
        update: data => owner.callMethod('sendState', data),
        select: index => owner.callMethod('selectTab', index),
        presented: epoch => owner.callMethod('confirmFirstDraw', epoch),
        control: event => owner.callMethod('nativeControl', event),
        failed: () => owner.callMethod('nativeUnavailable'),
      })
      if (this.config) this.binding.configure(this.config)
    },
    configure(config, previous, owner) {
      this.config = config
      if (this.binding) this.binding.configure(config)
      else this.bind(owner || this.$ownerInstance)
    },
  },
}
</script>

<style scoped src="./glass-navigation.css"></style>
<style scoped>
.native-glass-anchor .glass-bar { pointer-events:none; transition:none; }
.native-glass-anchor .glass-wake { top:10px; }
.native-glass-anchor .glass-wake.native-wake-pending { visibility:hidden; pointer-events:none; }
</style>
