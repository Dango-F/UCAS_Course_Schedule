<template>
  <view :class="[exitEpoch < 0 ? 'parked-sheet-backdrop' : 'sheet-backdrop', { 'panel-motion': panelMotion, suspended }]"
    :inert="exitEpoch < 0 || suspended || undefined" :aria-hidden="exitEpoch < 0 || suspended ? 'true' : undefined"
    :data-sheet-epoch="exitEpoch" :exit-epoch="exitEpoch" :change:exit-epoch="sheetView.setExit"
    @click="$emit('close')" @touchmove.stop.prevent>
    <view class="sheet-scrim" aria-hidden="true" />
    <slot />
  </view>
</template>
<script lang="ts">
import { defineComponent } from 'vue'

export default defineComponent({
  props: { exitEpoch: { type: Number, required: true }, panelMotion: Boolean, suspended: Boolean },
  emits: ['close', 'finished'],
  methods: {
    finishClose(epoch: number) { this.$emit('finished', epoch) }
  }
})
</script>
<script module="sheetView" lang="renderjs">
import { createSurfaceMotion, SURFACE_ENTER_EASING, SURFACE_EXIT_EASING } from './surface-motion.js'
import { PANEL_ENTER_DURATION, PANEL_EXIT_DURATION, PANEL_EXIT_EASING, PANEL_OFFSET } from './panel-slide'

function ignoreExitClick(event) { event.stopPropagation() }
function remainingDuration(full, closing, offset, opacity) {
  // Panel translation and scrim opacity use different easings. Give them one
  // finish time, long enough for the one farther from its destination.
  const remaining = closing ? Math.max(1 - offset, opacity) : Math.max(offset, 1 - opacity)
  return full * Math.max(0, Math.min(1, remaining))
}
export default {
  mounted() {
    const epoch = this.$el?.dataset?.sheetEpoch
    if (epoch != null && this.$ownerInstance && this.sheetEpoch == null) this.setExit(Number(epoch), null, this.$ownerInstance, this)
  },
  beforeUnmount() {
    this.reduce?.removeEventListener?.('change', this.onPreference)
    this.waitForSheet?.disconnect()
    this.sheetSlide?.cancel()
    this.shade?.cancel()
    this.slotFade?.cancel()
    clearTimeout(this.exitFallback)
  },
  methods: {
    syncGridSelection(backdrop, closing, duration, easing) {
      if (!backdrop.classList.contains('grid-add-sheet')) return
      const slot = backdrop.ownerDocument.querySelector('#calendar-native-root .grid-drag-selection.is-pending')
      if (!slot) return
      // Run in the same WebView frame as the sheet. The bridge clears the
      // gesture state only after the final frame, which can arrive later.
      const opacity = closing ? 0 : 1
      if (slot.animate) {
        if (!closing && !this.slotFade) return
        const current = Number(getComputedStyle(slot).opacity)
        this.slotFade?.cancel()
        this.slotFade = createSurfaceMotion(slot, 'opacity', String, current)
        this.slotFade.play(opacity, duration, easing)
      } else {
        slot.style.transition = 'opacity ' + duration + 'ms ' + easing
        slot.style.opacity = String(opacity)
      }
    },
    setExit(epoch, previous, owner, instance) {
      const backdrop = instance.$el
      const sheet = backdrop?.querySelector?.('[data-sheet-id]')
      const scrim = backdrop?.querySelector?.('.sheet-scrim')
      if (!backdrop?.querySelector || this.sheetEpoch === epoch) return
      const panelMotion = backdrop.classList.contains('panel-motion')
      // Blend the sheet and scrim as one layer so their closing frames reveal
      // the live timetable together, including when an entrance is reversed.
      const fadeLayer = panelMotion ? backdrop : scrim
      this.waitForSheet?.disconnect()
      if (epoch < 0) {
        this.sheetEpoch = epoch
        clearTimeout(this.exitFallback)
        if (sheet) sheet.onanimationend = null
        this.cssFinish = null
        this.sheetSlide?.play(1, 0)
        this.shade?.play(0, 0)
        backdrop.removeEventListener('click', ignoreExitClick, true)
        backdrop.removeAttribute('data-exiting')
        backdrop.removeAttribute('data-sheet-driver')
        sheet?.style.removeProperty('--sheet-start-transform')
        fadeLayer?.style.removeProperty('--sheet-start-opacity')
        return
      }
      if (!sheet || !scrim) {
        this.waitForSheet = new MutationObserver(() => this.setExit(epoch, previous, owner, instance))
        this.waitForSheet.observe(backdrop, {childList:true, subtree:true})
        return
      }
      this.sheetEpoch = epoch
      if (!this.reduce) {
        this.reduce = backdrop.ownerDocument.defaultView.matchMedia('(prefers-reduced-motion: reduce)')
        this.onPreference = event => {
          if (!event.matches) return
          this.shade?.finish()
          this.slotFade?.finish()
          this.sheetSlide?.finish()
          this.cssFinish?.()
        }
        this.reduce.addEventListener?.('change', this.onPreference)
      }
      const baseDuration = panelMotion ? (epoch ? PANEL_EXIT_DURATION : PANEL_ENTER_DURATION) : Number(sheet.dataset.motionDuration)
      const fullDuration = this.reduce.matches || backdrop.classList.contains('no-motion') ? 0 : baseDuration
      const exitEasing = panelMotion ? PANEL_EXIT_EASING : SURFACE_EXIT_EASING
      const easing = epoch ? exitEasing : SURFACE_ENTER_EASING
      if (sheet.animate) {
        if (!this.sheetSlide) {
          const translate = panelMotion ? y => `translate3d(0,${y * PANEL_OFFSET}px,0)` : y => `translate3d(0,${y * 100}%,0)`
          this.sheetSlide = createSurfaceMotion(sheet, 'transform', translate, 1)
          this.shade = createSurfaceMotion(fadeLayer, 'opacity', String, 0)
        }
        backdrop.dataset.sheetDriver = 'native'
        if (epoch) {
          backdrop.dataset.exiting = String(epoch)
          backdrop.addEventListener('click', ignoreExitClick, true)
        } else {
          backdrop.removeAttribute('data-exiting')
          backdrop.removeEventListener('click', ignoreExitClick, true)
        }
        const duration = remainingDuration(fullDuration, epoch, this.sheetSlide.value(), this.shade.value())
        this.syncGridSelection(backdrop, epoch, duration, easing)
        let pending = 2
        const finished = () => {
          if (--pending === 0 && epoch && backdrop.isConnected && this.sheetEpoch === epoch) owner.callMethod('finishClose', epoch)
        }
        this.shade.play(epoch ? 0 : 1, duration, panelMotion ? easing : 'ease', finished)
        this.sheetSlide.play(epoch ? 1 : 0, duration, easing, finished)
        return
      }
      clearTimeout(this.exitFallback)
      sheet.onanimationend = null
      this.cssFinish = null
      if (panelMotion && !fullDuration) {
        this.syncGridSelection(backdrop, epoch, 0, easing)
        // A zero-duration CSS animation can still present its first keyframe
        // until the next paint. Apply the resting style directly instead.
        backdrop.dataset.sheetDriver = 'instant'
        backdrop.removeAttribute('data-exiting')
        backdrop.removeEventListener('click', ignoreExitClick, true)
        if (epoch) owner.callMethod('finishClose', epoch)
        return
      }
      let duration = fullDuration
      // A tap or a reopen can interrupt the other animation between two frames.
      if (backdrop.dataset.sheetDriver === 'css') {
        const opacity = getComputedStyle(fadeLayer).opacity
        const transform = getComputedStyle(sheet).transform
        if (Number(opacity) > 0 && Number(opacity) < 1) {
          const rect = sheet.getBoundingClientRect()
          if (rect.height) {
            const offset = (rect.bottom - backdrop.getBoundingClientRect().bottom) / (panelMotion ? PANEL_OFFSET : rect.height)
            duration = remainingDuration(fullDuration, epoch, offset, Number(opacity))
          }
        }
        fadeLayer.style.setProperty('--sheet-start-opacity', opacity)
        sheet.style.setProperty('--sheet-start-transform', transform)
      }
      this.syncGridSelection(backdrop, epoch, duration, easing)
      backdrop.style.setProperty('--sheet-duration', duration + 'ms')
      if (panelMotion) sheet.style.setProperty('--sheet-offset', PANEL_OFFSET + 'px')
      backdrop.style.setProperty('--sheet-easing', easing)
      backdrop.dataset.sheetDriver = 'css'
      if (epoch && !duration) { owner.callMethod('finishClose', epoch); return }
      if (!epoch) {
        backdrop.removeEventListener('click', ignoreExitClick, true)
        backdrop.removeAttribute('data-exiting')
        return
      }
      backdrop.dataset.exiting = String(epoch)
      backdrop.addEventListener('click', ignoreExitClick, true)
      const finish = () => {
        if (backdrop.isConnected === false || backdrop.dataset.exiting !== String(epoch)) return
        clearTimeout(this.exitFallback)
        sheet.onanimationend = null
        this.cssFinish = null
        owner.callMethod('finishClose', epoch)
      }
      this.cssFinish = finish
      sheet.onanimationend = event => {
        if (event.target === sheet && event.animationName.startsWith('exit')) finish()
      }
      // Some WebViews drop animationend in the background. If the view is
      // still animating on resume, wait for its timeline before removing it.
      this.exitFallback = setTimeout(() => {
        const exit = sheet.getAnimations?.().find(animation => animation.animationName?.startsWith('exit'))
        if (exit?.finished) exit.finished.then(finish, finish)
        else finish()
      }, 1500)
    }
  }
}
</script>
