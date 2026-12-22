/** Grows a textarea with its text where the browser has no `field-sizing: content` (Safari before 26). */
export function fitHeight(el: HTMLTextAreaElement | null) {
  if (!el || globalThis.CSS?.supports?.('field-sizing', 'content')) return
  el.style.height = 'auto'
  const border = el.offsetHeight - el.clientHeight
  el.style.height = `${el.scrollHeight + border}px`
}
