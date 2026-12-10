// A drag has one horizontal owner. The browser can still pan the inner list
// vertically and handle non-touch navigation through the scroll container.
export function bindWeekPager(root, notify) {
  const viewport = root.querySelector('.week-pager')
  const strip = viewport.querySelector('.week-strip')
  let week = 1, width = 0, revision = 0, quiet = false
  let gesture, release, scrollTimer
  let lastDragEnd = -Infinity
  const flickWindowMs = 100

  function clampWeek(value) {
    return Math.max(1, Math.min(strip.children.length, value))
  }
  function shift(x) { return 'translate3d(' + x + 'px,0,0)' }
  function visualLeft(anchor) {
    if (!release && !strip.style.transform) return anchor
    const transform = getComputedStyle(strip).transform
    return anchor - (transform === 'none' ? 0 : new DOMMatrixReadOnly(transform).m41)
  }
  function stop() {
    clearTimeout(scrollTimer)
    if (release) {
      release.cancel()
      release = undefined
    }
    strip.style.transition = 'none'
  }
  function settle(target, smooth, report) {
    const anchor = viewport.scrollLeft
    const from = visualLeft(anchor)
    stop()
    gesture = undefined
    week = clampWeek(target)
    const left = (week - 1) * width
    viewport.style.scrollSnapType = 'none'
    const delta = left - from
    function done() {
      release = undefined
      strip.style.transform = ''
      viewport.scrollLeft = left
      viewport.style.scrollSnapType = ''
      strip.style.willChange = ''
      root.dataset.motionPhase = 'idle'
      notify({ week, revision, settled: true })
    }
    if (!smooth || quiet || Math.abs(delta) < 1) { done(); return }
    root.dataset.motionPhase = 'settling'
    if (report) notify({ week, revision, settled: false })
    const duration = Math.max(90, Math.min(230, 235 * Math.sqrt(Math.abs(delta) / width)))
    // Keep the scroll origin fixed until landing, even if another drag
    // interrupts this one. Only the compositor transform changes mid-flight.
    strip.style.transform = shift(anchor - left)
    const animation = strip.animate([{ transform: shift(anchor - from) }, { transform: shift(anchor - left) }],
      { duration, easing: 'cubic-bezier(.18,.68,.3,1)' })
    animation.startTime = document.timeline.currentTime
    release = animation
    animation.onfinish = () => { if (animation === release) done() }
  }
  function position(command) {
    revision = command.revision
    quiet = command.quiet
    width = viewport.getBoundingClientRect().width
    if (width) settle(command.week, command.smooth, false)
    else week = command.week
  }
  function start(e) {
    if (e.pointerType === 'mouse') return
    if (!e.isPrimary) { if (gesture) settle(week, true, false); return }
    if (!width) return
    const anchor = viewport.scrollLeft
    const left = visualLeft(anchor)
    const interrupted = !!release
    stop()
    viewport.style.scrollSnapType = 'none'
    strip.style.transform = shift(anchor - left)
    const now = performance.now()
    gesture = { id: e.pointerId, x: e.clientX, y: e.clientY, left, anchor, interrupted,
      continuous: interrupted || now - lastDragEnd < 300,
      samples: [{ x: e.clientX, time: e.timeStamp }], lastMotion: -Infinity, velocity: 0, dragging: false,
      lastPage: (strip.children.length - 1) * width }
  }
  function sampleMotion(g, x, time) {
    const samples = g.samples
    const last = samples[samples.length - 1]
    const cutoff = time - flickWindowMs
    // Retain the segment crossing the window boundary even on sparse input.
    while (samples.length > 1 && samples[1].time <= cutoff) samples.shift()
    samples.push({ x, time })
    if (x !== last.x) {
      const first = samples[0], next = samples[1]
      const start = Math.max(first.time, cutoff)
      const fraction = (start - first.time) / Math.max(1, next.time - first.time)
      const startX = first.x + fraction * (next.x - first.x)
      g.velocity = (startX - x) / Math.max(1, time - start)
      g.lastMotion = time
    }
    return time - last.time
  }
  function move(e) {
    const g = gesture
    if (!g || e.pointerId !== g.id) return
    const dx = e.clientX - g.x
    const firstMove = !g.dragging
    if (firstMove) {
      if (Math.abs(dx) < 4 || Math.abs(dx) <= Math.abs(e.clientY - g.y)) return
      if (root.querySelector('.grid-drag-selection')) { settle(week, true, false); return }
      g.dragging = true
      strip.style.willChange = 'transform'
      root.dataset.motionPhase = 'tracking'
      viewport.setPointerCapture(e.pointerId)
    }
    const dt = sampleMotion(g, e.clientX, e.timeStamp)
    if (!g.continuous && !firstMove) {
      // After initial contact, let the compositor pace an isolated drag.
      strip.style.transition = 'transform ' + Math.min(36, Math.max(12, dt)) + 'ms linear'
    }
    // Commit the latest input before paint, including when up arrives in
    // the same frame or another finger-down interrupts the release.
    const left = Math.max(0, Math.min(g.lastPage, g.left - dx))
    strip.style.transform = shift(g.anchor - left)
  }
  function end(e) {
    const g = gesture
    if (!g || e.pointerId !== g.id) return
    const dx = g.x - e.clientX
    // A busy view can deliver the first significant displacement on up.
    // Keep tap, vertical pan, long-press editing and cancellation independent.
    if (!g.dragging && e.type === 'pointerup' && Math.abs(dx) >= 18 &&
        Math.abs(dx) > Math.abs(e.clientY - g.y) && !root.querySelector('.grid-drag-selection')) {
      g.dragging = true
    }
    if (!g.dragging && !g.interrupted) {
      gesture = undefined
      strip.style.transform = ''
      viewport.style.scrollSnapType = ''
      return
    }
    if (g.dragging) lastDragEnd = performance.now()
    // Lift-off can carry a final displacement or repeat the last coordinate.
    // A brief duplicate preserves the flick; holding still expires it.
    if (e.type === 'pointerup') sampleMotion(g, e.clientX, e.timeStamp)
    const flick = e.timeStamp - g.lastMotion < flickWindowMs && Math.sign(dx) * g.velocity >= .4
    const advance = g.dragging && e.type !== 'pointercancel' &&
      (Math.abs(dx) >= width * .45 || (Math.abs(dx) >= 18 && flick))
    settle(week + (advance ? Math.sign(dx) : 0), true, true)
  }
  function scroll() {
    if (gesture || release || !width) return
    const actual = clampWeek(Math.round(viewport.scrollLeft / width) + 1)
    if (actual === week) return
    clearTimeout(scrollTimer)
    scrollTimer = setTimeout(() => {
      if (!gesture && !release) settle(Math.round(viewport.scrollLeft / width) + 1, false, true)
    }, 80)
  }
  const observer = new ResizeObserver(() => {
    if (viewport.getBoundingClientRect().width !== width) position({ week, revision, quiet, smooth:false })
  })
  observer.observe(viewport)
  const events = { pointerdown:start, pointermove:move, pointerup:end, pointercancel:end, scroll }
  for (const [type, handler] of Object.entries(events)) viewport.addEventListener(type, handler, { passive:true })
  function destroy() {
    stop()
    observer.disconnect()
    for (const [type, handler] of Object.entries(events)) viewport.removeEventListener(type, handler)
  }
  return { position, destroy }
}
