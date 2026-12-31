import { useLayoutEffect, useRef } from 'react'
import { LEAVE, leave } from '../lib/leave'
import { dismissToast, useToast, type Toast } from '../lib/toast'
import { t } from '../lib/i18n'

/**
 * The current toast, above the tab bar. The live region is always there, so
 * screen readers announce a toast when it appears.
 */
export function Toaster() {
  const toast = useToast()
  return (
    <div role="status" aria-label={t('Notice')} className="empty:hidden">
      {toast ? <ToastCard toast={toast} /> : null}
    </div>
  )
}

function ToastCard({ toast }: { toast: Toast }) {
  const card = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = card.current
    return () => {
      const at = el?.getBoundingClientRect()
      // Fades where it stood, without holding its place.
      leave(el, () => {
        const { top, left, width } = at!
        Object.assign(el!.style, { animation: 'none', position: 'fixed', margin: 0, zIndex: 20 })
        Object.assign(el!.style, { top: `${top}px`, left: `${left}px`, width: `${width}px` })
        return el!.animate({ opacity: [1, 0] }, LEAVE)
      })
    }
  }, [])
  return (
    <div
      ref={card}
      className="mb-pack flex min-h-14 animate-fade-in items-center gap-3 rounded-card bg-onyx py-1.5 pr-2 pl-5 text-body font-semibold text-white outline-1 -outline-offset-1 outline-white/32"
    >
      <span className="min-w-0 flex-1">{t(toast.text)}</span>
      {toast.action ? (
        <button
          type="button"
          className="min-h-11 rounded-full bg-lime px-4 font-bold text-onyx transition active:scale-97"
          onClick={() => {
            const run = toast.action!.run
            dismissToast()
            run()
          }}
        >
          {t(toast.action.label)}
        </button>
      ) : null}
    </div>
  )
}
