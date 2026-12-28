import { useAcceptRequest, useDropRequest, useGoalRequests } from '../../api/hooks/sharedGoals'
import type { GoalRequest } from '../../api/types'
import { Avatar } from '../../components/Avatar'
import { BonusBadge } from '../../components/BonusBadge'
import { Button } from '../../components/Button'
import { ErrorText } from '../../components/States'
import { formatDate } from '../../lib/format'

/** Proposals to do a goal together: those to answer first, then the user's own. */
export function GoalRequests() {
  const requests = useGoalRequests()
  if (!requests.data?.length) return null
  const sorted = [...requests.data].sort((a, b) => Number(b.incoming) - Number(a.incoming))
  return (
    <ul aria-label="Requests to do a goal together" className="mb-3 flex flex-col gap-pack">
      {sorted.map((q) => (
        <li key={q.id} className="rounded-card bg-aqua p-5 text-onyx">
          <Request request={q} />
        </li>
      ))}
    </ul>
  )
}

function Request({ request: q }: { request: GoalRequest }) {
  const accept = useAcceptRequest()
  const drop = useDropRequest()
  const busy = accept.isPending || drop.isPending
  const name = q.person.display_name
  const says =
    q.kind === 'invite'
      ? q.incoming
        ? `${name} invites you to do this goal together`
        : `You invited ${name}`
      : q.incoming
        ? `${name} wants to do your goal together`
        : `You asked ${name} to do this goal together`
  const facts = [
    q.goal.points > 0 ? `${q.goal.points_each} pts each, not ${q.goal.points}` : 'No points',
    q.goal.target_date ? `by ${formatDate(q.goal.target_date)}` : '',
  ].filter(Boolean)
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <Avatar name={name} url={q.person.avatar_url} size="size-11 text-body border-[1.5px] border-onyx" />
        <p className="min-w-0 flex-1 text-body font-semibold wrap-break-word">{says}</p>
      </div>
      <div className="flex items-start gap-2">
        <p className="w-0 flex-1 text-goal-sm font-extrabold wrap-break-word">{q.goal.title}</p>
        {q.goal.points > 0 ? <BonusBadge /> : null}
      </div>
      <p className="text-body font-medium opacity-72">{facts.join(' · ')}</p>
      <div className="flex flex-wrap gap-2">
        {q.incoming ? (
          <>
            <Button onClick={() => accept.mutate(q.id)} loading={accept.isPending} disabled={busy}>
              Do it together
            </Button>
            <Button variant="secondary" onClick={() => drop.mutate(q.id)} loading={drop.isPending} disabled={busy}>
              Decline
            </Button>
          </>
        ) : (
          <Button variant="secondary" onClick={() => drop.mutate(q.id)} loading={drop.isPending}>
            Take back
          </Button>
        )}
      </div>
      <ErrorText error={accept.error ?? drop.error} />
    </div>
  )
}
