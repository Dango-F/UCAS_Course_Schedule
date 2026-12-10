import { createGridGesture, GRID_HOLD_SLOP } from './calendar-grid-gesture.js'

// Ordinary touches stay passive so the WebView can scroll on the compositor.
export function bindSwiperGridGestures(root, submit, prepareEmpty) {
  const grid = createGridGesture(root, captureEdit, submit, prepareEmpty)
  const doc = root.ownerDocument
  let origin, mouseDown = false, suppressClick = false
  let editing = false
  function captureEdit() {
    editing = true
    root.addEventListener('touchmove', moveEdit, { capture: true, passive: false })
  }
  function releaseEdit() {
    editing = false
    root.removeEventListener('touchmove', moveEdit, true)
  }
  function moveEdit(event) {
    if (event.touches.length !== 1) { cancel(); return }
    if (event.cancelable) event.preventDefault()
    event.stopPropagation()
    grid.move(event.touches[0])
  }

  function start(event) {
    if (event.type === 'mousedown') {
      if (event.button !== 0 || event.sourceCapabilities?.firesTouchEvents) return
      mouseDown = true
    } else if (event.touches.length !== 1) { cancel(); return }
    origin = event.touches?.[0] || event
    suppressClick = false
    if (grid.start(event, origin)) captureEdit()
  }
  function move(event) {
    if (!origin || (event.type === 'mousemove' && !mouseDown)) return
    if (editing && event.touches) return
    if (event.touches && event.touches.length !== 1) { cancel(); return }
    const point = event.touches?.[0] || event
    if (Math.max(Math.abs(point.clientX - origin.clientX), Math.abs(point.clientY - origin.clientY)) >= GRID_HOLD_SLOP) suppressClick = true
    if (grid.move(point)) {
      if (event.cancelable) event.preventDefault()
      event.stopPropagation()
    }
  }
  function end(event) {
    if (event.type === 'mouseup' && !mouseDown) return
    releaseEdit()
    if (origin && grid.finish()) {
      suppressClick = true
      if (event.cancelable) event.preventDefault()
    }
    origin = null
    mouseDown = false
  }
  function cancel() {
    releaseEdit()
    grid.reset()
    origin = null
    mouseDown = false
  }
  function click(event) {
    if (event.detail && (suppressClick || grid.suppressClick())) {
      event.preventDefault()
      event.stopPropagation()
    }
  }
  const listeners = [
    [root, 'touchstart', start, true], [root, 'touchmove', move, true],
    [root, 'touchend', end, false], [root, 'touchcancel', cancel, true],
    [root, 'mousedown', start, true], [doc, 'mousemove', move, false],
    [doc, 'mouseup', end, false], [root, 'click', click, false]
  ]
  for (const [el, type, handler, passive] of listeners) el.addEventListener(type, handler, { capture:true, passive })
  return {
    editHit: grid.editHit,
    beginNativeEdit: grid.beginNativeEdit,
    moveNativeEdit(x,y) { grid.move({clientX:x, clientY:y}) },
    endNativeEdit() { releaseEdit(); grid.finish() },
    cancelNativeEdit: cancel,
    dismissGridAdd: grid.dismissGridAdd,
    destroy() {
      releaseEdit()
      for (const [el, type, handler] of listeners) el.removeEventListener(type, handler, true)
      grid.destroy()
    }
  }
}
