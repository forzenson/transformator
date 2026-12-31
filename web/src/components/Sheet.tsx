import { X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { LEAVE, leave } from '../lib/leave'
import { noteSheet, topSheet } from '../lib/openSheets'
import { IconButton } from './IconButton'
import { t } from '../lib/i18n'

type Props = {
  open: boolean
  title: string
  /** What the sheet shows, when that changes while it is open: a new page starts at its top. */
  page?: string
  /** Tells this sheet from others in lib/openSheets. */
  token?: object
  onClose: () => void
  children: ReactNode
}

// File inputs are hidden behind a button.
const FOCUSABLE =
  'a[href], button:not(:disabled), input:not(:disabled, [type=file]), select:not(:disabled), textarea:not(:disabled)'

/** Slides the sheet away once it is removed: closed, or gone with the screen part that held it. */
function SlideAway({ children }: { children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = root.current
    return () => {
      const [backdrop, panel] = (el?.children ?? []) as unknown as HTMLElement[]
      const scrolled = panel?.scrollTop ?? 0
      leave(el, () => {
        backdrop!.style.animation = panel!.style.animation = 'none'
        panel!.scrollTop = scrolled
        backdrop!.animate({ opacity: [1, 0] }, LEAVE)
        return panel!.animate({ transform: ['none', 'translateY(100%)'] }, LEAVE)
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
export function Sheet({ open, title, page, token, onClose, children }: Props) {
  const panel = useRef<HTMLDivElement>(null)
  // Noted before the content mounts: a field in it may take the focus at once.
  const [was, setWas] = useState<{ open: boolean; opener: Element | null }>({ open: false, opener: null })
  if (was.open !== open) setWas({ open, opener: open ? document.activeElement : null })

  const [own] = useState(() => ({}))
  const me = token ?? own
  useEffect(() => {
    if (!open) return
    return noteSheet(me)
  }, [open, me])

  useEffect(() => {
    if (!open) return
    const onKey = (e: globalThis.KeyboardEvent) => e.key === 'Escape' && topSheet() === me && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, me, onClose])

  // Focus moves in (unless a field took it) and goes back to the opener after.
  useEffect(() => {
    if (!open) return
    const { opener } = was
    if (!panel.current?.contains(document.activeElement)) panel.current?.focus()
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus()
    }
  }, [open, was])

  // The button that led to the new page is gone, and the focus with it.
  useEffect(() => {
    const el = panel.current
    if (!el) return
    el.scrollTop = 0
    if (!el.contains(document.activeElement)) el.focus()
  }, [page])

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
          <h2 className="font-display text-sheet max-[359px]:text-[36px]">{title}</h2>
          <IconButton label={t('Close')} onClick={onClose}>
            <X aria-hidden="true" size={20} />
          </IconButton>
        </div>
        {children}
      </div>
    </SlideAway>,
    document.body,
  )
}
