export function portal(node, name) {
  // find an element with this ID somewhere in the document
  let slot = document.getElementById(name);
  // move this node to that element
  slot?.appendChild(node);

  return {
    destroy() {
      // remove the node when component is destroyed
      node.remove()
    }
  }
}

export function lazyCallable (node, callback) {
  let observer = new IntersectionObserver (
    (entries) => {
      // for some god damn reason the callbacks fire on initialization, even when there is no intersection,
      // so we have to check manually
      for (const entry of entries) {
        if (entry.isIntersecting) {
          callback()
          observer.unobserve(node)
          return
        }
      }
    }, 
    {
      root: null, // use viewport as root
      threshold: 0.2,
      rootMargin: '0px' // shrink/expand the root element's area, not very useful
    }
  )
  
  observer.observe(node)
}

// Events that start inside `node` stop at `node`: listeners on its descendants
// (and on node itself) still run, but ancestors never see them. Use on controls
// that sit on top of a clickable surface (e.g. a video board that plays/pauses
// on click) so neither side has to know about the other.
export const OWNED_EVENTS = ['click', 'keydown']

export function ownEvents (node, events = OWNED_EVENTS) {
  const stop = (event) => event.stopPropagation()
  let current = events
  const add = () => current.forEach(type => node.addEventListener(type, stop))
  const remove = () => current.forEach(type => node.removeEventListener(type, stop))
  add()
  return {
    update (next = OWNED_EVENTS) { remove(); current = next; add() },
    destroy: remove
  }
}
