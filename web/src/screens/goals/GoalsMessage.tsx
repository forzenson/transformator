import type { ReactNode } from 'react'

type Props = {
  title: string
  children?: ReactNode
  action?: { label: string; run: () => void }
  loading?: boolean
  alert?: boolean
}

/** What stands in the list's place when there are no cards to show. */
export function GoalsMessage({ title, children, action, loading, alert }: Props) {
  return (
    <div
      role={loading ? 'status' : alert ? 'alert' : undefined}
      className="flex min-h-48 flex-col items-start justify-end gap-2 rounded-card bg-white p-5 text-onyx"
    >
      <p className="font-display text-section">{title}</p>
      {children ? <p className="text-body font-medium opacity-72">{children}</p> : null}
      {action ? (
        <button
          type="button"
          onClick={action.run}
          className="mt-2 h-[58px] w-full rounded-full bg-onyx text-action font-bold text-white transition active:scale-97"
        >
          {action.label}
        </button>
      ) : null}
    </div>
  )
}
