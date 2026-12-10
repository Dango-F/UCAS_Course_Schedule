import { createNavigationAnchor } from './navigation-anchor.js'
import { createNavigationVisibility } from './navigation-visibility.js'

export function mountNativeGlassNavigation(root, token, callbacks) {
  const doc = root.ownerDocument, win = doc.defaultView
  const bar = root.querySelector('.glass-bar')
  const anchor = createNavigationAnchor(root)
  const visibility = createNavigationVisibility(root, () => {})
  let config, frame = 0, retry = 0, ready = false, last = ''
  let preparationRetries = 0
  let destroyed = false
  const pointerId = 32767

  function queue() {
    if (!destroyed && !frame) frame = win.requestAnimationFrame(publish)
  }
  // SeekBar bounds follow the scrollable settings viewport, including partial rows.
  function controlBounds() {
    if (!config.controlsOpen || doc.hidden) return []
    const detail = doc.querySelector('.settings-detail')
    if (!detail) return []
    const viewport = detail.querySelector('.scroll-viewport')?.getBoundingClientRect()
    if (!viewport) return []
    return Array.from(detail.querySelectorAll('[data-native-control]')).flatMap(slot => {
      const r = slot.getBoundingClientRect()
      const top = Math.max(r.top, viewport.top, 0)
      const bottom = Math.min(r.bottom, viewport.bottom, win.innerHeight)
      if (!r.width || bottom <= top) return []
      return [{key:slot.dataset.nativeControl, left:r.left, top:r.top, width:r.width, height:r.height,
        clipTop:top-r.top, clipBottom:bottom-r.top}]
    })
  }
  function publish() {
    frame = 0
    if (!config || !root.isConnected) return
    const rect = root.getBoundingClientRect()
    if (!(rect.width > 0 && rect.height > 0)) return
    if (config.controlsOpen && doc.querySelector('.settings-detail.route-moving')) queue()
    const scale = win.devicePixelRatio * (win.visualViewport?.scale || 1)
    const data = JSON.stringify({
      ...config, controls: controlBounds(), token, left: rect.left, top: rect.top, width: rect.width, height: rect.height,
      scale,
      visible: config.visible && !doc.hidden && root.dataset.navIdle !== 'true',
    })
    if (!ready || data !== last) {
      last = data
      callbacks.update(data)
    }
    if (!ready) {
      win.clearTimeout(retry)
      if (!doc.hidden && (config.visible || preparationRetries < 4)) {
        preparationRetries++
        retry = win.setTimeout(queue, 200)
      }
    }
  }

  win.__lakesideNativeGlass = {
    token,
    attached() {
      ready = true
      win.clearTimeout(retry)
      // Updates sent while Android was finding the WebView may have been dropped.
      last = ''
      queue()
    },
    control(key, value, commit) { callbacks.control({key, value, commit}) },
    presented(epoch) { callbacks.presented(epoch) },
    failed() { callbacks.failed() },
    selected(index) { callbacks.select(index) },
    pressed(held) {
      if (!win.PointerEvent) return
      // Use the same idle timer while a finger holds the native glass droplet.
      const event = new win.PointerEvent(held ? 'pointerdown' : 'pointerup', {
        bubbles: true, isPrimary: true, pointerId,
      })
      ;(held ? bar : doc).dispatchEvent(event)
    },
  }
  const changes = new win.MutationObserver(queue)
  changes.observe(root, { attributes: true, attributeFilter: ['style', 'data-nav-idle', 'data-navigation-hidden'] })
  const resize = new win.ResizeObserver(queue)
  resize.observe(root, { box: 'border-box' })
  win.addEventListener('resize', queue)
  win.visualViewport?.addEventListener('resize', queue)
  doc.addEventListener('visibilitychange', queue)
  const settings = root.closest('.phone-canvas')?.querySelector('.settings-page')
  const settingsChanges = new win.MutationObserver(queue)
  function onScroll() { if (config?.controlsOpen) queue() }
  doc.addEventListener('scroll', onScroll, true)
  return {
    configure(next) {
      if (next.controlsOpen !== config?.controlsOpen) {
        settingsChanges.disconnect()
        if (next.controlsOpen && settings) settingsChanges.observe(settings, {subtree:true, childList:true, attributes:true})
      }
      config = next; visibility.configure(next.navVisibility); queue() },
    destroy() {
      destroyed = true
      win.cancelAnimationFrame(frame)
      win.clearTimeout(retry)
      changes.disconnect()
      resize.disconnect()
      settingsChanges.disconnect()
      doc.removeEventListener('scroll', onScroll, true)
      visibility.destroy()
      anchor.destroy()
      win.removeEventListener('resize', queue)
      win.visualViewport?.removeEventListener('resize', queue)
      doc.removeEventListener('visibilitychange', queue)
      if (win.__lakesideNativeGlass?.token === token) delete win.__lakesideNativeGlass
    },
  }
}
