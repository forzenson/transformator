import type { GoalStatus } from '../api/types'
import { cn } from '../lib/cn'
import { statusLabel } from '../lib/format'

const styles: Record<GoalStatus, string> = {
  active: 'bg-blue-50 text-blue-700',
  done: 'bg-emerald-50 text-emerald-700',
  abandoned: 'bg-slate-100 text-slate-600',
}

export function StatusBadge({ status }: { status: GoalStatus }) {
  return (
    <span className={cn('rounded-full px-2 py-0.5 text-xs font-medium', styles[status])}>{statusLabel[status]}</span>
  )
}
