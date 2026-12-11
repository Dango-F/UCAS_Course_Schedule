import { CALENDAR_ROW_HEIGHT, calendarRowTop } from '../components/calendar-geometry.js'
import { clockMinutes, layoutTiles, type Period, type Tile } from './schedule'

const SECTION_CARD_INSET = 1

type Group = ReturnType<typeof layoutTiles>[number]
export type GridCard = {
  group: Group
  tiles: Tile[]
  top: number
  height: number
  lane: number
  lanes: number
}

export function layoutWeekGrid(groupsByDay: Group[][], periods: Period[]) {
  const times = groupsByDay.flatMap(groups => groups.flatMap(group => group.tiles))
    .flatMap(tile => tile.meeting.time ? [tile.meeting.time] : [])
  const anchors: { minute: number; y: number }[] = []
  const rows = [...periods].sort((a, b) => a.section - b.section)
  const gridBottom = Math.max(844, calendarRowTop(rows[rows.length - 1]?.section ?? 13) + CALENDAR_ROW_HEIGHT)
  for (const [index, period] of rows.entries()) {
    const start = clockMinutes(period.start), end = clockMinutes(period.end)
    if (start === undefined || end === undefined || end <= start) continue
    if (start < (anchors[anchors.length - 1]?.minute ?? -1)) continue
    const top = calendarRowTop(period.section), bottom = top + CALENDAR_ROW_HEIGHT
    const next = rows[index + 1]
    // Reserve a few pixels for short gaps in sessions with contiguous rows.
    const nextStart = clockMinutes(next?.start)
    const gap = nextStart !== undefined && nextStart > end && calendarRowTop(next.section) === bottom ? 3 : 0
    anchors.push({ minute: start, y: top }, { minute: end, y: bottom - gap })
  }
  if (!anchors.length) anchors.push({ minute: 0, y: 0 }, { minute: 1439, y: gridBottom })
  const first = anchors[0], last = anchors[anchors.length - 1]
  const extraScale = 1 // one CSS pixel per minute outside teaching hours
  const early = times.filter(time => clockMinutes(time.start)! < first.minute).sort((a, b) => a.start.localeCompare(b.start))[0]
  const late = times.filter(time => clockMinutes(time.end)! > last.minute).sort((a, b) => b.end.localeCompare(a.end))[0]
  const gridLeading = early ? Math.ceil((first.minute - clockMinutes(early.start)!) * extraScale) : 0
  const gridTrailing = late ? Math.ceil((clockMinutes(late.end)! - last.minute) * extraScale) : 0
  function at(minute: number): number {
    if (minute < first.minute) return first.y + (minute - first.minute) * extraScale
    if (minute > last.minute) return last.y + (minute - last.minute) * extraScale
    const next = anchors.findIndex(anchor => anchor.minute >= minute)
    if (next <= 0) return first.y
    const a = anchors[next - 1], b = anchors[next]
    return a.y + (b.y - a.y) * (minute - a.minute) / (b.minute - a.minute)
  }
  const gridByDay = groupsByDay.map(groups => groups.flatMap(group => {
    const timed = group.tiles.filter(tile => tile.meeting.time)
    const regular = timed.length ? layoutTiles(group.tiles.filter(tile => !tile.meeting.time)) : [group]
    const cards = regular.map(slot => ({
      tiles: slot.tiles, top: calendarRowTop(slot.start) + SECTION_CARD_INSET,
      height: calendarRowTop(slot.end) - calendarRowTop(slot.start) + CALENDAR_ROW_HEIGHT - SECTION_CARD_INSET * 2,
    }))
    for (const tile of timed) {
      const time = tile.meeting.time!
      const top = at(clockMinutes(time.start)!), bottom = at(clockMinutes(time.end)!)
      cards.push({ tiles: [tile], top, height: Math.max(3, bottom - top) })
    }
    const laneEnds: number[] = []
    const placed = cards.sort((a, b) => a.top - b.top).map(card => {
      const available = laneEnds.findIndex(end => end <= card.top)
      const lane = available < 0 ? laneEnds.length : available
      laneEnds[lane] = card.top + card.height
      return { ...card, lane }
    })
    return placed.map((card): GridCard => ({ ...card, top: card.top + gridLeading, group, lanes: laneEnds.length }))
  }))
  return {
    gridByDay, gridLeading, gridHeight: gridLeading + gridBottom + gridTrailing,
    gridEarlyTime: early?.start, gridLateTime: late?.end,
  }
}
