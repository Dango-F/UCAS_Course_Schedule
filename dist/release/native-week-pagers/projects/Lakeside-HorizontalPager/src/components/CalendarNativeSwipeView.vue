<template>
  <view id="calendar-native-root" class="calendar-native"
    :week-content="nativePages" :change:week-content="nativeSwipe.setContent"
    :data-interactive="interactive ? 'true' : 'false'" :data-glass-enabled="glassEnabled" :data-total-weeks="maxWeek" :data-today-week="todayWeek" :data-epoch-monday="epochMonday" :data-view-mode="viewMode" :data-current-week="week" :data-view-revision="viewRevision"
    :data-quiet="reducedMotion" :data-visible="visible ? 'true' : 'false'"
    :detail-week="prepareDetailWeek" :change:detail-week="nativeSwipe.waitForDetail"
    :grid-add-dismissal="gridAddDismissal" :change:grid-add-dismissal="nativeSwipe.dismissGridAdd"
    :pager-command="command" :change:pager-command="nativeSwipe.positionPager"
    :settled-week="settledWeek" :change:settled-week="nativeSwipe.syncSettledWeek">
    <view class="week-pager">
      <view class="week-strip" :data-origin="week">
        <view v-for="weekPanel in panels" :key="weekPanel.week" class="week-page"
          :style="{ left: ((weekPanel.week - week) * 100) + '%' }" >
          <view v-if="weekPanel && preparedViews[weekPanel.week]" class="week-panel-content"
            :data-week="weekPanel.week" :data-calendar-panel="preparedViews[weekPanel.week].active === viewMode ? 'ready' : 'pending'">
            <view v-if="preparedViews[weekPanel.week].grid" class="week-view-layer week-grid-layer"
              :inert="preparedViews[weekPanel.week].active !== 'grid' || undefined"
              :aria-hidden="preparedViews[weekPanel.week].active !== 'grid' ? 'true' : undefined"
              :data-calendar-view="preparedViews[weekPanel.week].active === 'grid' ? 'active' : 'cached'">
              <CalendarWeekPanel :key="weekPanel.week"
                :week-panel="weekPanel" :today-iso="todayIso" :focused-day-iso="focusedDayIso"
                @day="$emit('day', $event)" @group="$emit('group', $event)"
                @empty="$emit('empty')" @demo="$emit('demo')" />
            </view>
            <view v-if="preparedViews[weekPanel.week].list" class="week-view-layer week-list-layer"
              :inert="preparedViews[weekPanel.week].active !== 'list' || undefined"
              :aria-hidden="preparedViews[weekPanel.week].active !== 'list' ? 'true' : undefined"
              :data-calendar-view="preparedViews[weekPanel.week].active === 'list' ? 'active' : 'cached'">
              <CalendarWeekList :key="weekPanel.week"
                :week-panel="weekPanel" :today-iso="todayIso" :focused-day-iso="focusedDayIso"
                @day="$emit('day', $event)" @group="$emit('group', $event)"
                @empty="$emit('empty')" @demo="$emit('demo')" />
            </view>
          </view>
        </view>
      </view>
    </view>
  </view>
</template>

<script lang="ts">
import { computed, defineComponent, onBeforeUnmount, ref, shallowRef, watch, type PropType } from 'vue'
import { hasTileConflict, teachingWeek, type Schedule } from '../domain/schedule'
import { weekJumpPages } from './native-week-jump'
import { updateWeekLayer } from '../uni_modules/native-week-layer'
import CalendarWeekPanel from './CalendarWeekPanel.vue'
import CalendarWeekList from './CalendarWeekList.vue'
import type { GridSlot } from '../domain/grid-edit'
import { nativeWeekData } from '../domain/native-week-data'
import { useScheduleStore } from '../stores/schedule'
import { getWeekPanel } from '../domain/calendar-view'
import { createCalendarViewPreparation, type PreparedWeekViews } from './calendar-view-preparation'
export default defineComponent({
  components: { CalendarWeekPanel, CalendarWeekList },
  props: {
    week: { type: Number, required: true },
    schedule: { type: Object as PropType<Schedule>, required: true },
    viewMode: { type: String as PropType<'grid' | 'list'>, default: 'grid' },
    gridAddDismissal: { type: Number, default: 0 },
    prepareDetailWeek: { type: Number, default: 0 },
    interactive: { type: Boolean, default: true },
    visible: { type: Boolean, default: true },
    glassEnabled: { type: Boolean, default: true },
    reducedMotion: Boolean,
    todayIso: { type: String, required: true },
    focusedDayIso: { type: String, required: true }
  },
  emits: ['first-draw', 'input-ready','grid-edit', 'prepare-grid-add', 'prepare-detail', 'week', 'day', 'group', 'empty', 'demo'],
  setup(props, { emit }) {
    const nearbyViews = shallowRef<PreparedWeekViews>({})
    const approach = shallowRef<number[]>([])
    const preparedViews = computed(() => {
      const views = { ...nearbyViews.value }
      const mode = props.viewMode
      for (const week of approach.value) {
        views[week] ??= { active: mode, grid: mode === 'grid', list: mode === 'list' }
      }
      return views
    })
    const viewRevision = ref(0)
    const store = useScheduleStore()
    const maxWeek = computed(() => store.calendarWeekCount)
    const panels = computed(() => Object.keys(preparedViews.value).map(Number).sort((a,b)=>a-b).map(w=>getWeekPanel(props.schedule,w)))
    const nativePages = computed(() => panels.value.map(panel =>
      nativeWeekData(panel, props.schedule, store, props.viewMode, props.todayIso, props.focusedDayIso)))
    function nativeAction({ week, id }: { week: number; id: number }) {
      const panel = getWeekPanel(props.schedule, week)
      if (id === -1) emit('empty')
      else if (id === -2) emit('demo')
      else if (id >= 10) {
        const groups = panel.groupsByDay.flat()
        const index = id - 10
        const card = index >= groups.length ? panel.gridByDay.flat()[index - groups.length] : undefined
        const group = card && hasTileConflict(card.group.tiles) ? card.group : card ? { ...card.group, tiles: card.tiles } : groups[index]
        if (group) emit('group', group)
      } else if (panel.days[id]) emit('day', panel.days[id])
    }
    const preparation = createCalendarViewPreparation(views => { nearbyViews.value = views })
    const systemReduced = ref(false)
    const settledWeek = ref(props.week)
    const quiet = computed(() => props.reducedMotion || systemReduced.value)
    const command = shallowRef({ week: props.week, smooth: false, quiet: quiet.value, revision: 0, approach: [] as number[] })
    watch(quiet, value => {
      approach.value = []
      command.value = { week: props.week, smooth: false, quiet: value, revision: command.value.revision + 1, approach: [] }
    })
    let reportedWeek: number | undefined
    let releaseToken = 0
    watch(() => props.week, (week, previous) => {
      const adjacent = Math.abs(week - previous) === 1 && !quiet.value
      if (week !== reportedWeek) {
        const path = weekJumpPages(previous, week, quiet.value)
        approach.value = path
        command.value = { week, smooth: !quiet.value, quiet: quiet.value, revision: command.value.revision + 1, approach: path }
      }
      reportedWeek = undefined
      if (adjacent) preparation.holdFarWeek({ week, token: ++releaseToken, duration: 450 })
    }, { flush: 'sync' })
    watch([() => props.week, () => props.viewMode, maxWeek, quiet], ([week, mode, max, quiet]) => {
      const available: number[] = []
      for (let w = Math.max(1, week - 1); w <= Math.min(max, week + 1); w++) available.push(w)
      viewRevision.value = preparation.sync(week, mode, available, !quiet)
    }, { immediate: true })
    onBeforeUnmount(() => preparation.dispose())
    function onPagerPosition(detail: { week: number; revision: number; settled: boolean }) {
      if (detail.revision !== command.value.revision || !Number.isSafeInteger(detail.week)
        || detail.week < 1 || detail.week > maxWeek.value) return
      if (detail.week !== props.week) {
        reportedWeek = detail.week
        emit('week', detail.week)
      }
      if (detail.settled) {
        approach.value = []
        preparation.weekSettled({ week: detail.week, token: releaseToken })
        settledWeek.value = detail.week
      }
    }
    function setSystemReduced(value: boolean) { systemReduced.value = value }
    return { nativePages, nativeAction, todayWeek: computed(() => teachingWeek(props.schedule.semester.monday, new Date(props.todayIso + "T12:00:00+08:00"))), epochMonday: computed(() => Date.parse(props.schedule.semester.monday) / 86400000), maxWeek, panels, preparedViews, viewRevision, command, settledWeek,
      onPagerPosition, setSystemReduced, onListMotionSettled: preparation.settle }
  },
  methods: {
    nativeInputReady() { this.$emit('input-ready') },
    firstNativeDraw() { this.$emit('first-draw') },
    sendWeekLayer(data: string) { updateWeekLayer(data) },
    prepareDetail(week: number) { this.$emit('prepare-detail', week) },
    onGridEdit(slot: GridSlot) { this.$emit('grid-edit', slot) },
    prepareGridAdd() { this.$emit('prepare-grid-add') }
  }
})
</script>

<script module="nativeSwipe" lang="renderjs">
import { bindAndroidWeekLayer } from './native-week-layer.js'
import { bindSwiperGridGestures } from './swiper-grid-gestures.js'
import { observeCalendarListMotion } from './calendar-list-motion.js'
import { whenViewIdle } from './view-idle.js'

export default {
  beforeUnmount() {
    this.stopDetailWait?.()
    this.pager?.destroy()
    this.grid?.destroy()
    this.stopListMotion?.()
    this.preference?.removeEventListener?.('change', this.onPreference)
  },
  methods: {
    setContent(pages) {
      this.nativePages = pages
      this.pager?.content(pages)
    },
    positionPager(command, previous, owner, instance) {
      if (!command) return
      // Bind once so an interrupted drag retains its visual position across Vue updates.
      if (!this.pager) this.pager = bindAndroidWeekLayer(instance.$el, detail => owner.callMethod('onPagerPosition', detail), data => owner.callMethod('sendWeekLayer',data), () => this.grid, () => owner.callMethod('firstNativeDraw'), (week,id) => owner.callMethod('nativeAction',{week,id}), () => owner.callMethod('nativeInputReady'))
      if(this.nativePages)this.pager.content(this.nativePages)
      this.pager.position(command)
    },
    waitForDetail(week, previous, owner, instance) {
      this.stopDetailWait?.()
      if (week) this.stopDetailWait = whenViewIdle(instance.$el, 120, () => owner.callMethod('prepareDetail', week))
    },
    dismissGridAdd() { this.grid?.dismissGridAdd() },
    syncSettledWeek(week, previous, owner, instance) {
      // The binding identifies the actual <view>. On App, mounted().$el can be a comment.
      const root = instance.$el
      if (!this.grid) {
        this.grid = bindSwiperGridGestures(root, slot => owner.callMethod('onGridEdit', slot),
          () => owner.callMethod('prepareGridAdd'))
        this.stopListMotion = observeCalendarListMotion(root, change => owner.callMethod('onListMotionSettled', change))
        this.preference = root.ownerDocument.defaultView.matchMedia('(prefers-reduced-motion: reduce)')
        this.onPreference = () => owner.callMethod('setSystemReduced', this.preference.matches)
        this.preference.addEventListener?.('change', this.onPreference)
        if (this.preference.matches) this.onPreference()
      }

    }
  }
}
</script>

<style scoped>
.calendar-native { position:relative; flex:1; min-height:0; height:0; overflow:hidden; background:#fff; touch-action:manipulation; }
.week-pager { display:flex; width:100%; height:100%; overflow-x:auto; overflow-y:hidden; overflow-anchor:none; overscroll-behavior-x:contain; scroll-snap-type:x mandatory; scrollbar-width:none; }
.week-pager::-webkit-scrollbar { display:none; }
.week-strip { display:flex; flex:0 0 100%; min-width:0; height:100%; }
.week-pager, .week-page, .week-pager :deep(.scroll-viewport) { touch-action:pan-y pinch-zoom; }
.week-page { flex:0 0 100%; min-width:0; height:100%; scroll-snap-align:start; scroll-snap-stop:always; contain:layout paint style; }
.week-panel-content { position:relative; width:100%; height:100%; content-visibility:auto; }
.week-view-layer { position:absolute; inset:0; }
/* Hide the cached layer as a unit. Android WebView 99 can retain inherited
   visibility:hidden on previously animated cards after their layer reopens. */
.week-view-layer[data-calendar-view="cached"] { display:none; pointer-events:none; }
.week-panel-content[data-list-animating] > .week-view-layer { display:block; }
.week-panel-content[data-list-animating] > .week-list-layer[data-calendar-view="cached"] { opacity:0; }
/* A cold view can arrive in a later App WebView patch. Keep the source painted until then. */
.week-panel-content[data-list-preparing="list"] > .week-grid-layer,
.week-panel-content[data-list-preparing="grid"] > .week-list-layer { display:block; }
.week-panel-content[data-list-preparing="list"] > .week-list-layer,
.week-panel-content[data-list-preparing="grid"] > .week-grid-layer { display:none; }
.calendar-native :deep(.calendar-body) { -webkit-user-select:none; user-select:none; -webkit-touch-callout:none; }
.calendar-native :deep(.grid-drag-selection) { position:absolute; z-index:4; width:calc(100% / 7 - 2px); min-width:0; box-sizing:border-box; border:2px solid #527da8; border-radius:8px; display:flex; flex-direction:column; align-items:stretch; background:#edf5fc; color:#315d89; pointer-events:auto; touch-action:none; box-shadow:0 2px 8px #36557230; }
.calendar-native :deep(.grid-drag-selection.is-pending) { pointer-events:none; }
.calendar-native :deep(.grid-drag-selection [data-grid-action]) { appearance:none; border:0; background:transparent; color:inherit; font:inherit; margin:0; padding:0; cursor:pointer; }
.calendar-native :deep(.grid-drag-selection .grid-drag-handle) { flex:0 0 13px; font-size:15px; line-height:13px; }
.calendar-native :deep(.grid-drag-selection .grid-drag-edit) { flex:1; display:flex; flex-direction:column; justify-content:center; align-items:center; font-size:11px; line-height:13px; font-weight:600; }
.calendar-native :deep(.grid-drag-caption) { font-size:9px; font-weight:400; }
.calendar-native :deep(.grid-drag-choices) { width:calc(100% / 7); z-index:5; height:auto!important; min-height:54px; }
.calendar-native :deep(.grid-drag-selection .grid-drag-choice) { background:#edf5fc; font-size:10px; line-height:1.3; padding:6px 2px; border-bottom:1px solid #c1d2e2; }
.week-pager { display:block; overflow:clip; scroll-snap-type:none; }
.week-strip { position:relative; width:100%; display:block; will-change:transform; }
.week-page { position:absolute; top:0; width:100%; scroll-snap-align:none; }
.week-panel-content { content-visibility:visible; }
/* #ifdef APP-PLUS */
.calendar-native:not(.native-has-drawn) .week-pager,
.calendar-native:not(.native-week-clear) .week-pager { opacity:0; }
/* #endif */
</style>
