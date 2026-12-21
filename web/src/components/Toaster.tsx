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
        <div className="mx-3 mb-2 flex items-center gap-3 rounded-xl bg-slate-900 px-4 py-2.5 text-sm text-white shadow-lg">
          <span className="min-w-0 flex-1">{toast.text}</span>
          {toast.action ? (
            <button
              type="button"
              className="min-h-9 rounded-lg px-2 font-semibold text-indigo-300 hover:bg-white/10"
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
