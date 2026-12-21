import { Link } from 'react-router'
import type { Goal } from '../api/types'
import { formatDate } from '../lib/format'
import { StatusBadge } from './StatusBadge'

type Props = {
  goal: Goal
  /** Where the card links; omit for a card that does not link. */
  to?: string
}

export function GoalCard({ goal, to }: Props) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <p className="font-medium text-slate-900">{goal.title}</p>
        <StatusBadge status={goal.status} />
      </div>
      {goal.description ? <p className="mt-1 line-clamp-2 text-sm text-slate-600">{goal.description}</p> : null}
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
        {goal.points > 0 ? <span className="font-medium text-amber-700">{goal.points} pts</span> : null}
        {goal.category ? <span>{goal.category}</span> : null}
        {goal.steps.length > 0 ? (
          <span>
            {goal.steps_done.filter(Boolean).length}/{goal.steps.length} steps
          </span>
        ) : null}
        {goal.target_date ? <span>Target {formatDate(goal.target_date)}</span> : null}
        {goal.from_chat ? <span>From chat</span> : null}
      </div>
    </>
  )
  const cls = 'block rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200'
  return to ? (
    <Link to={to} className={cls + ' hover:ring-brand/40'}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  )
}
