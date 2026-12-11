<template>
  <view class="week-content" :data-week="weekPanel.week">
    <CalendarDayHeading :month="weekPanel.month" :days="weekPanel.days" :today-iso="todayIso" :focused-day-iso="focusedDayIso" @day="$emit('day', $event)" />
    <NativeScrollArea :key="weekPanel.week" class="calendar-scroll">
      <view v-if="!weekPanel.tiles.length" class="empty-state empty-grid-intro">
        <view class="empty-art"><AppIcon name="lake" :size="48" color="#8CA9BF" /><view class="empty-line"/><view class="empty-line short"/></view>
        <text class="empty-title">{{ !store.schedule.meetings.length ? '课表里还没有课程' : '这一周，暂时没有课' }}</text>
        <text class="empty-copy">{{ !store.schedule.meetings.length ? '从教务导入学期课程。' : '试试切换教学周，或查看已有课程的上课周次。' }}</text>
        <button class="primary-button" :class="{ 'empty-return-current': store.schedule.meetings.length > 0 }" @click="$emit('empty')">
          {{ !store.schedule.meetings.length ? '从教务导入' : '回到本周' }}
          <AppIcon name="arrow" :size="18" :color="!store.schedule.meetings.length ? 'white' : '#527DA8'" />
        </button>
        <button v-if="store.scenario === 'empty'" class="empty-demo" @click="$emit('demo')">先看看示例课表</button>
      </view>
      <view class="calendar-body" :data-grid-leading="weekPanel.gridLeading" :style="{ height: weekPanel.gridHeight + 'px', '--grid-leading': weekPanel.gridLeading + 'px' }">
        <view class="grid-surface" aria-hidden="true"><view class="grid-session morning"/><view class="grid-session afternoon"/><view class="grid-session evening"/></view>
        <text v-if="weekPanel.gridEarlyTime" class="extra-grid-clock number">{{ weekPanel.gridEarlyTime }}</text>
        <text v-if="weekPanel.gridLateTime" class="extra-grid-clock number at-end">{{ weekPanel.gridLateTime }}</text>
        <view v-for="period in store.schedule.periods" :key="period.section" class="grid-row" :data-section="period.section" :style="{ top: weekPanel.gridLeading + rowTop(period.section) + 'px', height: rowHeight + 'px' }"><view class="period-label"><text class="period-number number">{{ String(period.section).padStart(2,'0') }}</text><text class="period-time number">{{ period.start }}</text><text class="period-time number">{{ period.end }}</text></view></view>
        <view class="break-row" :style="{ top: weekPanel.gridLeading + 4 * rowHeight + 'px' }"><view class="break-line"/><text>午间 · 慢下来，好好吃饭</text></view>
        <view class="break-row" :style="{ top: weekPanel.gridLeading + 9 * rowHeight + breakHeight + 'px' }"><view class="break-line"/><view class="break-dot"/><text>傍晚 · 留住一刻湖光</text></view>
        <view class="course-layer">
          <view v-for="(cards, dayIndex) in displayColumns" :key="dayIndex" class="course-column">
            <button v-for="card in cards" :key="card.key" class="course-tile" :class="card.classes" :style="card.style" :data-grid-tiles="card.dragTiles" :aria-label="card.label" @click="$emit('group', card.group)">
              <view v-if="card.degree" class="tile-accent"/>
              <template v-for="(block, index) in card.blocks" :key="block.title">
                <text v-if="index && card.badge" class="conflict-badge">{{ card.badge }}</text>
                <view v-else-if="index" class="tile-split-line" />
                <view class="tile-block" :class="{ 'has-footer': block.footerStart < block.rows.length }">
                  <text v-if="block.titleLines" class="tile-name" :style="{ WebkitLineClamp: block.titleLines }">{{ block.title }}</text>
                  <text v-for="(row, rowIndex) in block.rows" :key="rowIndex" class="tile-row"
                    :class="['tile-' + row.kind, { number: row.kind === 'clock', 'tile-footer-start': rowIndex === block.footerStart }]"
                    :style="{ lineHeight: row.height ? row.height + 'px' : undefined }">{{ row.text }}</text>
                </view>
              </template>
              <text v-if="card.blocks.length === 1 && card.badge" class="conflict-badge">{{ card.badge }}</text>
            </button>
          </view>
        </view>
      </view>
      <view class="calendar-footer"><text>{{ store.isDemo ? '示例课程与作息 · 不代表真实教学安排' : '教务导入课表 · 已保存到此设备' }}</text><view class="footer-logo" aria-label="湖畔课表"><AppIcon name="lake" :size="23" color="#8CA9BF" /></view></view>
    </NativeScrollArea>
  </view>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from './AppIcon.vue'
import NativeScrollArea from './NativeScrollArea.vue'
import CalendarDayHeading from './CalendarDayHeading.vue'
import { CALENDAR_ROW_HEIGHT as rowHeight, CALENDAR_BREAK_HEIGHT as breakHeight, calendarRowTop as rowTop } from './calendar-geometry.js'
import { useScheduleStore } from '../stores/schedule'
import { gridCardContent } from '../domain/grid-card-content'
import type { WeekPanel } from '../domain/calendar-view'
const props = defineProps<{ weekPanel: WeekPanel; todayIso: string; focusedDayIso: string }>()
defineEmits(['day', 'group', 'empty', 'demo'])
const store = useScheduleStore()
const dayNames = ['星期一','星期二','星期三','星期四','星期五','星期六','星期日']
// Compute text/style metadata once per content or display-preference change.
// A heading/highlight update must not repeat sets, regexes and label building.
const displayColumns = computed(() => props.weekPanel.gridByDay.map((cards, dayIndex) => cards.map(card => {
  const { group, tiles, top, height, lane, lanes } = card
  const tile = tiles[0]
  const content = gridCardContent(card, store.schedule.periods, store)
  const dragTiles = JSON.stringify(tiles.map(t => ({ id: t.id, name: t.course.name, start: t.start, end: t.end, day: t.meeting.day, time: t.meeting.time })))
  const style = { top: top + 'px', height: height + 'px',
    paddingBlock: `${content.inset + Number(content.kindAccent)}px ${content.inset}px`,
    '--tile-title-size': content.titleSize + 'px', '--tile-title-pitch': content.titlePitch + 'px',
    left: lanes > 1 ? `calc(${lane * 100 / lanes}% + 1px)` : undefined,
    right: lanes > 1 ? `calc(${(lanes - lane - 1) * 100 / lanes}% + 1px)` : undefined }
  return {
    key: tile.id, group: content.conflictCount ? group : { ...group, tiles }, dragTiles, degree: tile.course.isDegreeCourse === true,
    blocks: content.blocks, badge: content.badge, style,
    classes: [tile.course.color, {
      conflict: Boolean(content.conflictCount), 'has-kind': content.kindAccent,
      'split-tile': content.blocks.length > 1, 'narrow-tile': lanes > 1,
    }],
    label: dayNames[dayIndex] + '，' + content.label,
  }
})))

</script>

<style scoped>
.week-content { width:100%; height:100%; display:flex; flex-direction:column; overflow:hidden; background:#fff; contain:layout paint style; }
.calendar-scroll { flex:1; min-height:0; height:0; background:#fff; touch-action:manipulation; }
.calendar-body { position:relative; height:844px; margin-right:8px; }
.grid-row { height:60px; display:flex; position:absolute; width:100%; }
.period-label { width:38px; height:100%; box-sizing:border-box; flex-shrink:0; text-align:center; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:1px; }
.period-number { font-size:11px; line-height:13px; font-weight:500; color:#8392a4; }
.period-time { font-size:8px; line-height:9px; color:#acb6c2; }
.grid-surface { position:absolute; left:38px; right:0; top:var(--grid-leading,0px); bottom:0; pointer-events:none; }
.extra-grid-clock { position:absolute; left:0; top:0; width:38px; text-align:center; color:#8392a4; font-size:8px; }
.extra-grid-clock.at-end { top:auto; bottom:0; }
.grid-session { position:absolute; left:0; right:0; background-image:repeating-linear-gradient(to bottom,transparent 0,transparent 59px,#f0f3f7 59px,#f0f3f7 60px),repeating-linear-gradient(to right,#f1f4f7 0,#f1f4f7 1px,transparent 1px,transparent calc(100% / 7)),linear-gradient(to right,transparent 71.428571%,#fafbfd 71.428571%); }
.grid-session.morning { top:0; height:240px; }
.grid-session.afternoon { top:272px; height:300px; }
.grid-session.evening { top:604px; height:240px; }
.break-row { position:absolute; left:46px; right:0; height:32px; display:flex; align-items:center; gap:7px; color:#a5b0bd; font-size:8px; letter-spacing:.5px; }
.break-dot { width:3px; height:3px; background:#bdcbd7; border-radius:50%; }
.break-line { height:1px; flex:1; background:#f0f3f7; margin-right:4px; }
.course-layer { position:absolute; left:38px; right:0; top:0; bottom:0; display:flex; pointer-events:none; }
.course-column { flex:1; min-width:0; position:relative; }
.course-tile { position:absolute; left:.4px; right:.4px; min-height:0; padding:0 2px; border-radius:7px; display:flex; flex-direction:column; text-align:center; overflow:hidden; pointer-events:auto; border:1px solid #fff6; }
.course-tile.narrow-tile { padding-inline:1px; }
.tile-block { flex:1; min-height:0; width:100%; display:flex; flex-direction:column; }
.split-tile .tile-block:not(.has-footer) { justify-content:center; }
.tile-split-line { height:1px; flex:none; background:currentColor; opacity:.24; }
.tile-accent { position:absolute; left:0; top:4px; width:2px; height:14px; background:currentColor; opacity:.42; border-radius:3px; }
.tile-name { font-size:var(--tile-title-size); font-weight:600; line-height:var(--tile-title-pitch); overflow-wrap:anywhere; word-break:break-all; text-wrap:balance; display:-webkit-box; -webkit-box-orient:vertical; overflow:hidden; flex:none; }
.tile-row { display:block; font-size:8px; line-height:10px; white-space:nowrap; overflow:hidden; flex:none; }
.tile-footer-start { margin-top:auto; }
.tile-place { font-weight:550; }
.tile-extra { opacity:.72; }
.blue { background:#e5eef8; color:#426c96; }
.teal { background:#e5f1ec; color:#4f7c6d; }
.purple { background:#eee9f6; color:#7a659b; }
.apricot { background:#faf0df; color:#a1814e; }
.conflict { border:1px dashed #b18466; }
.conflict-badge { display:block; height:10px; flex:none; font-size:8px; line-height:10px; white-space:nowrap; background:#ffffffb0; border-radius:2px; color:#986448; }
.calendar-footer { text-align:center; padding:22px 0 calc(104px + env(safe-area-inset-bottom)); color:#a3b0bd; font-size:9px; }
.footer-logo { display:flex; align-items:center; justify-content:center; margin-top:7px; opacity:.9; }
.empty-state { min-height:410px; padding:45px 30px; display:flex; flex-direction:column; align-items:center; text-align:center; }
.empty-art { width:106px; height:106px; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:7px; margin-bottom:27px; }
.empty-line { height:2px; width:37px; background:#d6e2ec; border-radius:2px; }.empty-line.short { width:25px; }
.empty-title { font-size:19px; font-weight:600; }.empty-copy { font-size:12px; color:#8b9aaa; line-height:1.8; margin:12px 0 25px; }.empty-return-current { min-height:48px !important; padding:0 12px !important; border-radius:0 !important; background:transparent !important; color:#527DA8 !important; box-shadow:none !important; }.empty-demo { margin-top:10px; min-height:44px; color:#718096; font-size:12px; }

.course-tile.has-kind::before { content:''; position:absolute; inset:0; border-radius:inherit; box-shadow:inset 0 2px currentColor; clip-path:inset(0 0 calc(100% - 3px)); pointer-events:none; }
.empty-grid-intro { min-height:0; padding:12px; }
.empty-grid-intro .empty-art { display:none; }
.empty-grid-intro .empty-copy { margin:4px 0; }
</style>
