import { Link } from 'react-router'
import { RankBadge } from '../../components/Rank'
import { useMe } from '../../api/hooks/auth'
import { useRating } from '../../api/hooks/rating'
import type { Participant } from '../../api/types'
import { Avatar } from '../../components/Avatar'
import { PageHeader } from '../../components/PageHeader'
import { EmptyState, ErrorState, Loading } from '../../components/States'
import { cn } from '../../lib/cn'
import { plural } from '../../lib/format'

const medals: Record<number, string> = { 1: '🥇', 2: '🥈', 3: '🥉' }

/** Every participant with a scored goal, ranked by the points of their done goals. */
export function RatingScreen() {
  const rating = useRating()
  const me = useMe()

  return (
    <>
      <PageHeader title="Rating" />
      <div className="p-4">
        {rating.isPending ? (
          <Loading />
        ) : rating.isError ? (
          <ErrorState error={rating.error} onRetry={() => rating.refetch()} />
        ) : rating.data.length === 0 ? (
          <EmptyState title="No one is rated yet">Set a goal with the Coach and finish it to earn points.</EmptyState>
        ) : (
          <ol className="flex flex-col gap-3">
            {rating.data.map((p) => (
              <li key={p.id}>
                <ParticipantRow participant={p} isMe={p.id === me.data?.id} />
              </li>
            ))}
          </ol>
        )}
      </div>
    </>
  )
}

function ParticipantRow({ participant: p, isMe }: { participant: Participant; isMe: boolean }) {
  return (
    <Link
      to={`/rating/${p.id}`}
      className={cn(
        'flex items-center gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 hover:ring-brand/40',
        isMe ? 'ring-brand' : 'ring-slate-200',
      )}
    >
      <span className="w-8 text-center text-lg font-semibold text-slate-500">
        <span className="sr-only">Place {p.rank}</span>
        <span aria-hidden="true">{medals[p.rank] ?? p.rank}</span>
      </span>
      <Avatar name={p.display_name} url={p.avatar_url} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium text-slate-900">
          {p.display_name}
          {isMe ? <span className="ml-1 text-xs font-normal text-brand">(you)</span> : null}
        </p>
        <RankBadge points={p.points} className="mt-0.5" />
        <p className="text-xs text-slate-500">
          {plural(p.completed, 'achievement')} · {p.active} in progress
        </p>
      </div>
      <span className="text-right">
        <span className="block text-lg font-semibold text-amber-700">{p.points}</span>
        <span className="text-xs text-slate-500">pts</span>
      </span>
    </Link>
  )
}
