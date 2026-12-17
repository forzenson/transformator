import { useParams } from 'react-router'
import { isApiError } from '../../api/client'
import { useParticipant } from '../../api/hooks/rating'
import type { ParticipantCard } from '../../api/types'
import { Avatar } from '../../components/Avatar'
import { PageHeader } from '../../components/PageHeader'
import { EmptyState, ErrorState, Loading } from '../../components/States'
import { formatDay, plural } from '../../lib/format'

/** One participant's card: place, points and finished achievements. */
export function ParticipantScreen() {
  const { userId = '' } = useParams()
  const card = useParticipant(userId)

  return (
    <>
      <PageHeader title={card.data?.participant.display_name ?? 'Participant'} back="/rating" />
      {card.isPending ? (
        <Loading />
      ) : card.isError ? (
        isApiError(card.error, 404) ? (
          <EmptyState title="Participant not found">They may have no goals from the coach yet.</EmptyState>
        ) : (
          <ErrorState error={card.error} onRetry={() => card.refetch()} />
        )
      ) : (
        <Card card={card.data} />
      )}
    </>
  )
}

function Card({ card: { participant: p, achievements } }: { card: ParticipantCard }) {
  return (
    <div className="flex flex-col gap-4 p-4">
      <section className="flex flex-col items-center gap-2 rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
        <Avatar name={p.display_name} url={p.avatar_url} size="size-16 text-2xl" />
        <p className="text-lg font-semibold">{p.display_name}</p>
        <dl className="grid w-full grid-cols-3 text-center">
          <div>
            <dt className="text-xs text-slate-500">Place</dt>
            <dd className="text-lg font-semibold">#{p.rank}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Points</dt>
            <dd className="text-lg font-semibold text-amber-700">{p.points}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">In progress</dt>
            <dd className="text-lg font-semibold">{p.active}</dd>
          </div>
        </dl>
      </section>
      <h2 className="font-semibold">{plural(achievements.length, 'achievement')}</h2>
      {p.goals_private && achievements.length === 0 ? (
        <EmptyState title="Achievements are private">{p.display_name} shows only points and place.</EmptyState>
      ) : achievements.length === 0 ? (
        <EmptyState title="No achievements yet" />
      ) : (
        <ul className="flex flex-col gap-3">
          {achievements.map((a) => (
            <li key={a.id} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
              <div className="flex items-start justify-between gap-2">
                <p className="font-medium text-slate-900">🏅 {a.title}</p>
                <span className="shrink-0 text-sm font-semibold text-amber-700">{a.points} pts</span>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {[a.category, a.completed_at ? formatDay(a.completed_at) : ''].filter(Boolean).join(' · ')}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
