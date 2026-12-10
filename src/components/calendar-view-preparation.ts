export type CalendarViewMode = 'grid' | 'list'
type ViewChange = { week: number; mode: CalendarViewMode; revision: number }
export type PreparedWeekView = { active: CalendarViewMode; grid: boolean; list: boolean }
export type PreparedWeekViews = Record<number, PreparedWeekView>

// Only the current week may retain both views. Neighbours switch one at a time
// after the current Vue update has had a chance to reach the screen.
export function createCalendarViewPreparation(publish: (views: PreparedWeekViews) => void) {
  let views: PreparedWeekViews = {}
  let timer: ReturnType<typeof setTimeout> | undefined
  let fallback: ReturnType<typeof setTimeout> | undefined
  let queue: number[] = []
  let currentWeek = 0
  let targetMode: CalendarViewMode = 'grid'
  let revision = 0
  let waitingForMotion = false
  let release: { week: number; token: number } | undefined
  let releaseFallback: ReturnType<typeof setTimeout> | undefined
  let deferredWindow: number[] | undefined
  let disposed = false
  const single = (mode: CalendarViewMode): PreparedWeekView => ({ active: mode, grid: mode === 'grid', list: mode === 'list' })

  function scheduleNext() {
    if (disposed || timer !== undefined || !queue.length) return
    if ((waitingForMotion || release?.week === currentWeek) && Math.abs(queue[0] - currentWeek) > 1) return
    timer = setTimeout(() => {
      timer = undefined
      const week = queue.shift()
      if (week === undefined) return
      views = { ...views, [week]: single(targetMode) }
      publish(views)
      scheduleNext()
    }, 48)
  }

  function weekSettled(change: { week: number; token: number }) {
    if (!release || release.week !== change.week || release.token !== change.token) return
    release = undefined
    clearTimeout(releaseFallback)
    if (deferredWindow) {
      const available = deferredWindow
      deferredWindow = undefined
      if (available.length === Object.keys(views).length && available.every(week => views[week]?.active === targetMode)) return
      sync(currentWeek, targetMode, available)
      return
    }
    scheduleNext()
  }

  function holdFarWeek(change: { week: number; token: number; duration: number }) {
    clearTimeout(releaseFallback)
    release = change
    // A backgrounded view can miss the last animation callback.
    releaseFallback = setTimeout(() => weekSettled(change), change.duration + 100)
  }

  function settle(change: ViewChange) {
    if (!waitingForMotion || change.revision !== revision || change.week !== currentWeek || change.mode !== targetMode) return
    clearTimeout(fallback)
    waitingForMotion = false
    scheduleNext()
  }

  function sync(current: number, mode: CalendarViewMode, available: number[], animate = true) {
    if (disposed) return revision
    clearTimeout(timer)
    timer = undefined
    const firstLoad = currentWeek === 0
    deferredWindow = undefined
    if (release && (release.week !== current || !animate || mode !== targetMode)) {
      clearTimeout(releaseFallback)
      release = undefined
    }
    // On an ordinary one-week release both visible pages and their immediate
    // neighbours already exist. Keep the old far page until the track stops.
    if (release?.week === current && mode === targetMode && animate &&
      available.filter(week => Math.abs(week - current) <= 1).every(week => views[week]?.active === mode) &&
      !Object.values(views).some(view => view.grid && view.list) && !waitingForMotion) {
      currentWeek = current
      // Keep one already-built page on the trailing edge for a reversal.
      // It is evicted on further travel, a mode change or an external jump.
      const trailing = Object.keys(views).map(Number).find(week =>
        !available.includes(week) && Math.abs(week - current) === 3)
      deferredWindow = trailing === undefined ? available : [...available, trailing]
      queue = []
      return revision
    }
    if (current !== currentWeek || mode !== targetMode || !animate) {
      clearTimeout(fallback)
      waitingForMotion = animate && current === currentWeek && mode !== targetMode
      if (waitingForMotion) {
        const change = { week: current, mode, revision: ++revision }
        // Recover the distant swipe slots if the WebView never delivers completion.
        fallback = setTimeout(() => settle(change), 1500)
      }
    }
    const changedWeek = currentWeek !== current
    currentWeek = current
    targetMode = mode
    const next: PreparedWeekViews = {}
    for (const week of available) {
      const previous = views[week]
      // The built-in swiper can expose the adjacent slot on the very next
      // gesture, even immediately after a distant picker jump.
      if (firstLoad || (changedWeek && Math.abs(week - current) <= 1 && !previous)) next[week] = single(mode)
      else if (previous) next[week] = week === current ? previous : single(previous.active)
    }
    if (available.includes(current)) next[current] = { ...(next[current] || single(mode)), active: mode, [mode]: true }
    views = next
    queue = available.filter(week => week !== current && views[week]?.active !== mode)
      .sort((a, b) => Math.abs(a - current) - Math.abs(b - current) || a - b)
    publish(views)
    scheduleNext()
    return revision
  }

  function dispose() {
    disposed = true
    clearTimeout(timer)
    clearTimeout(fallback)
    clearTimeout(releaseFallback)
    queue = []
  }
  return { sync, settle, holdFarWeek, weekSettled, dispose }
}
