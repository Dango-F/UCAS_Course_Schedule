// In app-vue, input, scrolling and compositor animations live in the WebView.
// The service thread's idle time alone cannot tell us whether the view is busy.
export function viewIsMoving(doc) {
  return !!doc.querySelector('#calendar-native-root[data-visible="true"]:is([data-motion-phase="tracking"],[data-motion-phase="settling"]), .slide-detail.route-moving, .sheet-backdrop')
}

export function whenViewIdle(root, quietMs, work) {
  const doc = root.ownerDocument, win = doc.defaultView
  let last = win.performance.now(), touches = 0, timer, idle, stopped = false
  const events = ['touchstart', 'touchend', 'touchcancel', 'pointerdown', 'pointerup', 'scroll', 'wheel', 'keydown', 'visibilitychange']
  function input(event) {
    last = win.performance.now()
    if (event.touches) touches = event.touches.length
    if (event.type === 'visibilitychange' && doc.hidden) touches = 0
  }
  function cancel() {
    stopped = true
    win.clearTimeout(timer)
    if (idle !== undefined) win.cancelIdleCallback(idle)
    for (const type of events) doc.removeEventListener(type, input, true)
  }
  function run(deadline) {
    idle = undefined
    if (stopped || !root.isConnected) { cancel(); return }
    const remaining = quietMs - (win.performance.now() - last)
    if (remaining > 0 || touches || doc.hidden || viewIsMoving(doc) || (deadline && deadline.timeRemaining() < 3)) {
      timer = win.setTimeout(check, Math.max(32, remaining))
      return
    }
    cancel()
    work()
  }
  function check() {
    if (win.requestIdleCallback) idle = win.requestIdleCallback(run)
    else run()
  }
  for (const type of events) doc.addEventListener(type, input, { capture: true, passive: true })
  timer = win.setTimeout(check, quietMs)
  return cancel
}
