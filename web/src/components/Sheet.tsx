import { X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { lessMotion } from '../lib/motion'
import { IconButton } from './IconButton'

type Props = {
  open: boolean
  title: string
  onClose: () => void
  children: ReactNode
}

// File inputs are hidden behind a button.
const FOCUSABLE =
  'a[href], button:not(:disabled), input:not(:disabled, [type=file]), select:not(:disabled), textarea:not(:disabled)'

/**
 * Lets the sheet slide away after React has removed it, however that came
 * about: closed, or gone with the screen part that held it. What slides is the
 * removed node itself, out of reach of taps, focus and screen readers.
 */
function SlideAway({ children }: { children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = root.current
    return () => {
      const [backdrop, panel] = (el?.children ?? []) as unknown as HTMLElement[]
      if (!el || !backdrop || !panel?.animate || lessMotion()) return
      const scrolled = panel.scrollTop
      queueMicrotask(() => {
        if (el.isConnected) return // not removed after all
        el.inert = true
        el.ariaHidden = 'true'
        backdrop.style.animation = panel.style.animation = 'none'
        document.body.append(el)
        panel.scrollTop = scrolled
        const how: KeyframeAnimationOptions = { duration: 180, easing: 'ease-in', fill: 'forwards' }
        backdrop.animate({ opacity: [1, 0] }, how)
        const gone = panel.animate({ transform: ['none', 'translateY(100%)'] }, how)
        gone.onfinish = gone.oncancel = () => el.remove()
      })
    }
  }, [])
  return (
    <div ref={root} className="fixed inset-0 z-50 flex items-end justify-center">
      {children}
    </div>
  )
}

/** An aqua bottom sheet over the dimmed screen. Escape, the backdrop or the cross closes it. */
export function Sheet({ open, title, onClose, children }: Props) {
  const panel = useRef<HTMLDivElement>(null)
  // Noted before the content mounts: a field in it may take the focus at once.
  const [was, setWas] = useState<{ open: boolean; opener: Element | null }>({ open: false, opener: null })
  if (was.open !== open) setWas({ open, opener: open ? document.activeElement : null })

  useEffect(() => {
    if (!open) return
    const onKey = (e: globalThis.KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])

  // Focus moves in (unless a field took it) and goes back to the opener after.
  useEffect(() => {
    if (!open) return
    const { opener } = was
    if (!panel.current?.contains(document.activeElement)) panel.current?.focus()
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus()
    }
  }, [open, was])

  function keepFocus(e: KeyboardEvent) {
    if (e.key !== 'Tab') return
    const all = panel.current!.querySelectorAll<HTMLElement>(FOCUSABLE)
    const first = all[0]
    const last = all[all.length - 1]
    const at = document.activeElement
    if (e.shiftKey ? at === first || at === panel.current : at === last) {
      e.preventDefault()
      ;(e.shiftKey ? last : first)?.focus()
    }
  }

  if (!open) return null
  // Outside the screen: one with a view-transition name is its own stacking
  // context, and the tab bar would cover the sheet.
  return createPortal(
    <SlideAway>
      <div className="absolute inset-0 animate-fade-in bg-onyx/60" onClick={onClose} aria-hidden="true" />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        onKeyDown={keepFocus}
        className="relative max-h-[92dvh] w-full max-w-md animate-sheet-up overflow-y-auto rounded-t-sheet bg-aqua px-5 pt-5 pb-[calc(28px+env(safe-area-inset-bottom))] text-onyx focus:outline-none"
      >
        <div className="mb-5 flex items-center justify-between gap-3">
          <h2 className="font-display text-sheet">{title}</h2>
          <IconButton label="Close" onClick={onClose}>
            <X aria-hidden="true" size={20} />
          </IconButton>
        </div>
        {children}
      </div>
    </SlideAway>,
    document.body,
  )
}
