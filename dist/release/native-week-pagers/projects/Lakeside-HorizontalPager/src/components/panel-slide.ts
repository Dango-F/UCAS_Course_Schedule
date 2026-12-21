export const PANEL_ENTER_DURATION = 250
export const PANEL_EXIT_DURATION = PANEL_ENTER_DURATION
export const PANEL_OFFSET = 14

// At this short distance, a zero-speed exit looks stationary at both ends.
export const PANEL_EXIT_EASING = 'cubic-bezier(.28,.30,.65,.75)'

export function panelSlideTransform(fraction: number) {
  return `translate3d(${PANEL_OFFSET * fraction}px,0,0)`
}

// CSS uses the same endpoints before renderjs attaches and on older WebViews.
export const panelSlideStyle = {
  '--panel-offset': `${PANEL_OFFSET}px`,
  '--panel-enter-duration': `${PANEL_ENTER_DURATION}ms`
}
