import type { GoalStatus } from '../api/types'
import { statusLabel } from '../lib/format'

export function StatusBadge({ status }: { status: GoalStatus }) {
  return (
    <span className="inline-flex min-h-8 shrink-0 items-center rounded-full border-[1.5px] border-current px-3 text-body font-semibold">
      {statusLabel[status]}
    </span>
  )
}
