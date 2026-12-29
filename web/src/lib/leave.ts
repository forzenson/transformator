import { lessMotion } from './motion'

/** Soft at both ends, a little longer than the way in: a quick start or stop reads as a jump. */
export const LEAVE: KeyframeAnimationOptions = {
  duration: 250,
  easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
  fill: 'forwards',
}

/**
 * Lets an element play a way out after React has removed it, however that came
 * about. Call it from a layout effect's cleanup, while the element is still in
 * place. What plays is the removed node itself, out of reach of taps, focus
 * and screen readers; `play` gets it back on the page and returns its longest
 * animation.
 */
export function leave(el: HTMLElement | null, play: () => Animation) {
  if (!el || typeof el.animate !== 'function' || lessMotion()) return
  queueMicrotask(() => {
    if (el.isConnected) return // not removed after all
    el.inert = true
    el.ariaHidden = 'true'
    document.body.append(el)
    const gone = play()
    gone.onfinish = gone.oncancel = () => el.remove()
  })
}
