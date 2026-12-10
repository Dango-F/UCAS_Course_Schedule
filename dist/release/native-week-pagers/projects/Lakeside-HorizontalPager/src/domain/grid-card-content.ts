import { courseFamilyKey, hasTileConflict, meetingKindLabels, tileTime, type Period, type Tile } from './schedule'
import type { GridCard } from './calendar-grid-layout'

type Preferences = { showTeachers: boolean; showExams: boolean; showSections: boolean }
type DetailRow = { text: string; kind: 'clock' | 'place' | 'extra'; height?: number }

function textUnits(text: string): number {
  return Array.from(text).reduce((width, char) => width + (/[0-9]/.test(char) ? .56
    : /[ .:–-]/.test(char) ? .34 : /[a-z]/i.test(char) ? .72 : 1), 0)
}

function compactPlace(text: string, fits: (text: string) => boolean): string {
  let prefix = ''
  for (const char of text) {
    if (!fits(prefix + char + '…')) break
    prefix += char
  }
  return prefix ? prefix + '…' : ''
}

function wrapPlace(text: string, fits: (text: string) => boolean) {
  const full: string[] = []
  let line = ''
  for (const char of text) {
    if (line && !fits(line + char)) {
      full.push(line)
      line = ''
    }
    line += char
  }
  if (line) full.push(line)
  return { short: full.length <= 1 ? text : compactPlace(text, fits) || full[0], full }
}

function roomLines(place: string, fits: (text: string) => boolean) {
  const compact = place.replace(/\s+/g, '')
  const match = compact.match(/^(.*?楼)[-·:：]?(.*)$/)
    ?? compact.match(/^(教[一二三四五六七八九十]+)[-·:：]?([A-Za-z]?\d.*)$/)
  if (!match) return wrapPlace(compact, fits)
  const teachingBuilding = match[1].match(/^(教[一二三四五六七八九十\d]+)楼?$/)?.[1]
  const fullBuilding = teachingBuilding ? teachingBuilding + '楼' : match[1]
  const shortBuilding = teachingBuilding ?? fullBuilding
  const room = match[2]
  const combined = shortBuilding + room
  const short = [combined, room].find(fits) ?? ''
  const firstLine = fits(fullBuilding) ? fullBuilding : shortBuilding
  if (fits(firstLine) && fits(room)) return { short, full: [firstLine, room] }
  return short ? { short, full: [short] } : wrapPlace(compact, fits)
}

export function gridCardContent(card: Pick<GridCard, 'group' | 'tiles' | 'height' | 'lanes'>, periods: Period[], prefs: Preferences) {
  const families = new Map<string, Tile[]>()
  for (const tile of card.tiles) {
    const key = courseFamilyKey(tile.course)
    const entries = families.get(key)
    if (entries) entries.push(tile)
    else families.set(key, [tile])
  }
  const groups = [...families.values()]
  const split = groups.length > 1
  const kindAccent = card.tiles.some(tile => Boolean(tile.meeting.kind))
  const conflictCount = hasTileConflict(card.group.tiles) ? new Set(card.group.tiles.map(tile => tile.meeting.id)).size : 0
  const badge = conflictCount && card.height >= 100 && card.lanes === 1 ? conflictCount + ' 门冲突' : ''
  const inset = card.height < 23 ? 0 : split ? 2 : 4
  const divider = badge ? 10 : split ? 1 : 0
  const blockHeight = Math.max(0, (card.height - inset * 2 - 2 - Number(kindAccent) - divider) / (split ? 2 : 1))
  const widthUnits = card.lanes === 1 ? 4 : card.lanes === 2 ? 1.7 : 1
  const fits = (text: string) => Boolean(text) && textUnits(text) <= widthUnits
  const titleSize = blockHeight < 32 || card.lanes > 1 ? 9 : 10
  const titlePitch = titleSize === 9 ? 12 : 14
  const maxRows = Math.max(0, Math.floor((blockHeight - titlePitch) / 10))
  const titleUnits = widthUnits * 8 / titleSize

  const entries = groups.map(tiles => {
    const first = tiles[0], title = first.course.name
    const start = Math.min(...tiles.map(tile => tile.start)), end = Math.max(...tiles.map(tile => tile.end))
    const timed = Boolean(first.meeting.time)
    const time = tileTime(periods, { ...first, start, end })
    const place = tiles.map(tile => tile.meeting.location.trim()).find(Boolean) ?? ''
    const teacher = prefs.showTeachers ? first.course.teacher.trim() : ''
    const exam = prefs.showExams ? first.course.exam?.trim() ?? '' : ''
    const kind = first.meeting.kind ? meetingKindLabels[first.meeting.kind] : ''
    const sections = !timed && prefs.showSections ? (start === end ? start + '节' : start + '–' + end + '节') : ''
    const showClock = timed || Boolean(first.meeting.kind)
    const room = roomLines(place, fits)

    // Keep space for the primary details before spending it on extra title rows.
    const startTime = showClock && time.start && fits(time.start) ? time.start : ''
    const endTime = showClock && time.end && fits(time.end) ? time.end : ''
    const roomBudget = Number(room.full.length > 0 && maxRows > 0 && !(timed && startTime && maxRows === 1))
    const longPlace = room.short.endsWith('…') && room.full.length > 1
    const clockBudget = maxRows - roomBudget - Number(longPlace && maxRows >= 4)
    const clock = startTime && clockBudget > 0
      ? [startTime, ...(endTime && clockBudget > 1 ? (clockBudget > 2 ? ['–', endTime] : [endTime]) : [])] : []
    const where = roomBudget ? room.full.slice(0, maxRows - clock.length) : []
    if (where.length && where.length < room.full.length) {
      const last = where.length - 1
      where[last] = last === 0 && room.short ? room.short : compactPlace(room.full.slice(last).join(''), fits) || where[last]
    }
    const primary: DetailRow[] = [
      ...clock.map(text => ({ text, kind: 'clock' as const, height: text === '–' ? 6 : 9 })),
      ...where.map(text => ({ text, kind: 'place' as const })),
    ]
    const titleLimit = Math.min(split ? 2 : 4, Math.ceil(textUnits(title) / titleUnits))
    const titleLines = Math.max(0, Math.min(titleLimit, Math.floor((blockHeight - primary.length * 10) / titlePitch)))
    const extraBudget = Math.max(0, Math.floor((blockHeight - titleLines * titlePitch) / 10) - primary.length)
    const activity: DetailRow = { text: kind, kind: 'extra' }
    const extras: DetailRow[] = [
      { text: sections, kind: 'extra' }, activity, { text: teacher, kind: 'extra' }, { text: exam, kind: 'extra' },
    ]
    const visibleRows = [...primary, ...extras.filter(row => fits(row.text)).slice(0, extraBudget)]
    // Each block keeps its room and any activity type together at the bottom.
    const isFooter = (row: DetailRow) => row.kind === 'place' || row === activity
    const footer = visibleRows.filter(isFooter)
    const body = visibleRows.filter(row => !isFooter(row))
    const rows = [...body, ...footer]
    const detailHeight = rows.reduce((sum, row) => sum + (row.height ?? 10), 0)
    const label = [title, time.start && time.end && time.start + '–' + time.end, place, kind, teacher, exam].filter(Boolean).join('，')
    return { title, titleLines, rows, detailHeight, footerStart: body.length, label }
  })
  return {
    blocks: entries.slice(0, 2), titleSize, titlePitch, blockHeight, badge, inset, kindAccent, conflictCount,
    label: [...entries.map(entry => entry.label), conflictCount && conflictCount + ' 门冲突'].filter(Boolean).join('，'),
  }
}
