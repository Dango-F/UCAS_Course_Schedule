<template>
  <view :id="name + '-slide-' + epoch" class="slide-detail" :data-route-phase="phase"
    :class="{ 'route-moving': phase === 'entering' || phase === 'leaving', 'route-leaving': phase === 'leaving' }"
    :style="panelSlideStyle"
    :inert="phase === 'leaving' || phase === 'idle' ? true : undefined" :aria-hidden="phase === 'idle' ? 'true' : undefined"
    :slide-motion="{ phase, epoch, enterDuration: SETTINGS_ROUTE_DURATION, exitDuration }" :change:slide-motion="slideView.prepare"
    @animationend.self="onAnimationEnd">
    <slot />
  </view>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import { panelSlideStyle } from './panel-slide'
import { SETTINGS_ROUTE_DURATION, type SlidePhase } from './settings-route'

export default defineComponent({
  props: {
    name: { type: String, required: true },
    epoch: { type: Number, required: true },
    phase: { type: String as PropType<SlidePhase>, required: true },
    exitDuration: { type: Number, required: true }
  },
  emits: ['settled', 'running'],
  methods: {
    viewStarted(state: { epoch: number; phase: SlidePhase }) { this.$emit('running', state.epoch, state.phase) },
    viewFinished(state: { epoch: number; phase: SlidePhase }) { this.$emit('settled', state.epoch, state.phase) }
  },
  setup(props, { emit }) {
    function onAnimationEnd(event: AnimationEvent) {
      const target = event.target as HTMLElement | null
      if (target?.id !== props.name + '-slide-' + props.epoch || target.dataset?.routePhase !== props.phase) return
      if (event.animationName !== (props.phase === 'leaving' ? 'panel-return' : 'editor-reveal')) return
      emit('settled', props.epoch, props.phase)
    }
    return { SETTINGS_ROUTE_DURATION, panelSlideStyle, onAnimationEnd }
  }
})
</script>

<script module="slideView" lang="renderjs">
import { createPanelSlide, createSurfaceMotion, SURFACE_ENTER_EASING } from './surface-motion.js'
import { PANEL_EXIT_EASING, PANEL_OFFSET, panelSlideTransform } from './panel-slide'

export default {
  beforeUnmount() {
    this.reduce?.removeEventListener?.('change', this.onPreference)
    this.slide?.cancel()
    this.fade?.cancel()
  },
  methods: {
    prepare(state, previous, owner, instance) {
      if (!state) return
      const { phase, epoch, enterDuration, exitDuration } = state
      const surface = instance.$el
      const leaving = phase === 'leaving'
      const targetOpacity = leaving ? 0 : 1
      const easing = leaving ? PANEL_EXIT_EASING : SURFACE_ENTER_EASING
      if (surface.animate) {
        if (this.slide && previous?.phase === phase && previous.epoch === epoch) return
        delete surface.dataset.slideExited
        if (!this.slide) {
          this.slide = createPanelSlide(surface)
          this.fade = createSurfaceMotion(surface, 'opacity', String, 1)
          this.reduce = surface.ownerDocument.defaultView.matchMedia('(prefers-reduced-motion: reduce)')
          this.onPreference = event => {
            if (event.matches) { this.slide.finish(); this.fade.finish() }
          }
          this.reduce.addEventListener?.('change', this.onPreference)
        }
        surface.dataset.slideDriver = 'native'
        if (phase === 'idle' || phase === 'open') {
          this.slide.play(phase === 'idle' ? 1 : 0, 0)
          this.fade.play(1, 0)
          return
        }
        if (phase !== 'entering' && phase !== 'leaving') return
        const quiet = surface.closest('.reduced-motion') || this.reduce.matches
        const target = leaving ? 1 : 0
        const opacityDistance = Math.abs(targetOpacity - this.fade.value())
        const remaining = Math.max(Math.abs(target - this.slide.value()), opacityDistance)
        const duration = quiet ? 0 : remaining * (leaving ? exitDuration : enterDuration)
        owner.callMethod('viewStarted', {epoch, phase})
        const finish = () => {
          if (!surface.isConnected) return
          // Stop presenting the last frame while the app bridge settles the route.
          if (leaving) surface.dataset.slideExited = 'true'
          owner.callMethod('viewFinished', {epoch, phase})
        }
        // A fresh entrance only translates. A return (or interrupted return)
        // also blends the live pages, keeping the last visible frame continuous.
        this.slide.play(target, duration, easing, opacityDistance ? undefined : finish)
        this.fade.play(targetOpacity, duration, easing, opacityDistance ? finish : undefined)
        return
      }
      if (previous?.phase === phase && previous.epoch === epoch) return
      const style = surface.style
      if (phase === 'idle' || phase === 'open') { style.removeProperty('animation'); return }
      let from = leaving ? 0 : 1
      let fromOpacity = 1
      if (style.animationName) {
        // Read the presented translation only when reversing a CSS animation.
        const presented = getComputedStyle(surface)
        const matrix = presented.transform
        fromOpacity = Number(presented.opacity)
        if (matrix !== 'none') {
          const values = matrix.slice(matrix.indexOf('(') + 1, -1).split(',')
          from = Number(values[values.length === 16 ? 12 : 4]) / PANEL_OFFSET
        }
      }
      const distance = Math.max(Math.abs((leaving ? 1 : 0) - from), Math.abs(targetOpacity - fromOpacity))
      const duration = distance * (leaving ? exitDuration : enterDuration)
      style.setProperty('--panel-slide-start', panelSlideTransform(from))
      style.setProperty('--panel-slide-start-opacity', String(fromOpacity))
      style.animation = `${leaving ? 'panel-return' : 'editor-reveal'} ${duration}ms ${easing} both`
    }
  }
}
</script>

<style scoped>
.slide-detail { transform:translate3d(var(--panel-offset),0,0); }
.slide-detail[data-route-phase="open"],.slide-detail.route-leaving { transform:translate3d(0,0,0); }
.slide-detail.route-moving { will-change:transform; }
.slide-detail.route-leaving { pointer-events:none; }
.slide-detail.route-leaving[data-slide-exited="true"] { visibility:hidden; }
.reduced-motion .slide-detail { animation-duration:.001ms !important; }
@media (prefers-reduced-motion:reduce) { .slide-detail { animation-duration:.001ms !important; } }
</style>
