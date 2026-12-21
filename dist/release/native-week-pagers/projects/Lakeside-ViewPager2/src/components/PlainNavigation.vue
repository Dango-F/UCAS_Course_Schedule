<template>
  <view id="plain-nav-root" class="liquid-nav plain-nav" :data-touch-light="navConfig.touchLight" :data-navigation-hidden="!visible ? 'true' : undefined" :inert="!visible ? true : undefined" :aria-hidden="!visible ? 'true' : undefined" :nav-config="navConfig" :change:nav-config="glassNav.configure">
    <view class="glass-bar bottom-navigation" :style="{ '--glass-tab-count':items.length, backgroundColor:'rgba(255,255,255,'+(1-navConfig.clarity/100)+')' }" role="navigation" aria-label="主导航" :aria-hidden="visible ? 'false' : 'true'">

      <view class="glass-light" hidden aria-hidden="true" />
      <view class="glass-selection" aria-hidden="true"><view><view class="plain-sheen" /></view></view>
      <button v-for="(item, index) in items" :key="item.label" class="nav-item" :class="{ active: index === activeIndex }"
        :data-nav-index="index" :aria-label="item.aria" :aria-current="index === activeIndex ? 'page' : undefined" :tabindex="visible ? 0 : -1">
        <AppIcon :name="item.icon" :size="25" color="currentColor" /><text>{{ item.label }}</text>
      </button>
    </view>
    <button class="glass-wake" aria-label="显示导航栏"><view/></button>
  </view>
</template>

<script lang="ts">
import { computed, defineComponent } from 'vue'
import AppIcon from './AppIcon.vue'
import { useAppearanceStore } from '../stores/appearance'
import { NAVIGATION_ITEMS } from './navigation-items'
export default defineComponent({
  components: { AppIcon },
  props: { activeIndex: {type:Number, default:0}, visible: {type:Boolean, default:true}, reducedMotion:Boolean },
  emits:['select'],
  setup(props) {
    const appearance = useAppearanceStore()
    const items = NAVIGATION_ITEMS
    return { items, navConfig:computed(() => ({opticsEnabled:false, activeIndex:props.activeIndex, reducedMotion:props.reducedMotion, clarity:appearance.glassClarity, touchLight:appearance.glassTouchLight, navMotion:appearance.navMotion, qElastic:appearance.qElastic, hopPeak:appearance.navHopPeak, navVisibility:appearance.navVisibility})) }
  },
  methods: { onViewSelect(index:number) { if (this.visible && index >= 0 && index < this.items.length) this.$emit('select', index) } }
})
</script>

<script module="glassNav" lang="renderjs">
import { createGlassNavigation } from './glass-navigation.js'
import { createNavigationAnchor } from './navigation-anchor.js'
import { createNavigationVisibility } from './navigation-visibility.js'
let controller, anchor, visibility, config, readyTimer
export default {
  mounted() {
    controller?.destroy()
    anchor?.destroy()
    visibility?.destroy()
    controller = null
    clearTimeout(readyTimer)
    const owner = this
    const bind = (attempt = 0) => {
      const root = document.getElementById('plain-nav-root')
      if (!root?.querySelector('.glass-selection') || !root.closest('.phone-canvas')?.querySelector('.navigation-anchor-heading') || !config) {
        if (attempt < 30) readyTimer = setTimeout(() => bind(attempt + 1), 16)
        return
      }
      controller = createGlassNavigation(root, config, index => owner.$ownerInstance?.callMethod('onViewSelect', index))
      anchor = createNavigationAnchor(root)
      visibility = createNavigationVisibility(root, () => controller?.suspend(), config.navVisibility)
    }
    bind()
  },
  beforeUnmount() { clearTimeout(readyTimer); visibility?.destroy(); visibility = null; controller?.destroy(); anchor?.destroy(); anchor = null; controller = null; config = null },
  methods: { configure(value) { if (!value) return; config = value; controller?.configure(value); visibility?.configure(value.navVisibility) } }
}
</script>

<style scoped src="./glass-navigation.css"></style>

<style scoped>
.plain-nav { --nav-height:56px; }
.plain-nav .glass-bar { box-shadow:inset 0 0 0 1px rgba(137,153,172,.28),0 4px 16px rgba(38,55,78,.12); }
.plain-nav .glass-selection > view { overflow:hidden; background:rgba(119,141,163,.16); box-shadow:none; backdrop-filter:none; -webkit-backdrop-filter:none; }
.plain-nav .glass-selection > view::before,.plain-nav .glass-selection > view::after,.plain-nav .glass-light { display:none; }
.plain-nav .nav-item { min-height:0; margin:0; }
.plain-sheen { position:absolute; inset:0; pointer-events:none; opacity:0; background:linear-gradient(115deg,transparent 15%,rgba(255,255,255,.88) 46%,transparent 75%); }
.plain-nav[data-touch-light="true"]:not(.is-quiet) .plain-sheen { opacity:var(--glass-press,0); transform:translateX(calc((1 - var(--glass-press,0)) * -35%)); }
@media (prefers-reduced-motion:reduce) { .plain-nav .plain-sheen { display:none; } }
</style>
