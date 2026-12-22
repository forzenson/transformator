import { dismissToast, useToast } from '../lib/toast'

/**
 * The current toast, above the tab bar. The live region is always there, so
 * screen readers announce a toast when it appears.
 */
export function Toaster() {
  const toast = useToast()
  return (
    <div role="status" aria-label="Notice" className="empty:hidden">
      {toast ? (
        <div className="mb-pack flex min-h-14 animate-fade-in items-center gap-3 rounded-card bg-onyx py-1.5 pr-2 pl-5 text-body font-semibold text-white outline-1 -outline-offset-1 outline-white/32">
          <span className="min-w-0 flex-1">{toast.text}</span>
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
              {toast.action.label}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
