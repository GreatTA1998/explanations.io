// True when the event passed through an element matching `selector`.
// Uses composedPath(), which is fixed when dispatch starts, so it still works
// when an earlier listener re-renders and detaches event.target (e.g. an icon
// swapped by an {#if} block) before an ancestor's listener runs.
export function eventPassedThrough (event, selector) {
  const path = typeof event?.composedPath === 'function' ? event.composedPath() : []
  if (path.some(node => typeof node?.matches === 'function' && node.matches(selector))) return true
  return Boolean(event?.target?.closest?.(selector))
}
