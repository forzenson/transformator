import type { ReactNode } from 'react'
import { Button } from './Button'

type Props = {
  title: string
  children?: ReactNode
  action?: { label: string; run: () => void } | ReactNode
  role?: 'status' | 'alert'
}

const isRun = (a: Props['action']): a is { label: string; run: () => void } =>
  typeof a === 'object' && a !== null && 'run' in a

/** What stands in the content's place when there is none: empty, loading or failed. */
export function MessageCard({ title, children, action, role }: Props) {
  return (
    <div
      role={role}
      className="flex min-h-48 flex-col items-start justify-end gap-2 rounded-card bg-white p-5 text-onyx"
    >
      <p className="font-display text-section">{title}</p>
      {children ? <p className="text-body font-medium opacity-72">{children}</p> : null}
      {isRun(action) ? (
        <Button block className="mt-2" onClick={action.run}>
          {action.label}
        </Button>
      ) : (
        action
      )}
    </div>
  )
}
