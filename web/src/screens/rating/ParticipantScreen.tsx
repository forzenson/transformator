import { useParams } from 'react-router'
import { RankProgress } from '../../components/Rank'
import { isApiError } from '../../api/client'
import { useMe } from '../../api/hooks/auth'
import { useParticipant, useReact } from '../../api/hooks/rating'
import type { Achievement, ParticipantCard, ReactionKind } from '../../api/types'
import { Avatar } from '../../components/Avatar'
import { PageHeader } from '../../components/PageHeader'
import { ProofView } from '../../components/ProofView'
import { EmptyState, ErrorState, ErrorText, Loading } from '../../components/States'
import { cn } from '../../lib/cn'
import { formatDate, formatDay, plural } from '../../lib/format'

/** One participant's card: place, points, scored goals in progress and achievements. */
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
        <RankProgress points={p.points} />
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
      {p.goals_private && achievements.length === 0 ? (
        <EmptyState title="Achievements are private">{p.display_name} shows only points and place.</EmptyState>
      ) : (
        <>
          <Section title="In progress" items={achievements.filter((a) => a.status === 'active')} ownerId={p.id} />
          <Section
            title={plural(achievements.filter((a) => a.status === 'done').length, 'achievement')}
            items={achievements.filter((a) => a.status === 'done')}
            ownerId={p.id}
            empty="No achievements yet"
          />
        </>
      )}
    </div>
  )
}

function Section({
  title,
  items,
  ownerId,
  empty,
}: {
  title: string
  items: Achievement[]
  ownerId: string
  empty?: string
}) {
  if (items.length === 0 && !empty) return null
  return (
    <section className="flex flex-col gap-3" aria-label={title}>
      <h2 className="font-semibold">{title}</h2>
      {items.length === 0 ? (
        <EmptyState title={empty ?? ''} />
      ) : (
        <ul className="flex flex-col gap-3">
          {items.map((a) => (
            <li key={a.id} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
              <div className="flex items-start justify-between gap-2">
                <p className="font-medium text-slate-900">
                  {a.status === 'done' ? '🏅' : '⏳'} {a.title}
                </p>
                <span className="shrink-0 text-sm font-semibold text-amber-700">{a.points} pts</span>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {[
                  a.category,
                  a.status === 'done'
                    ? a.completed_at
                      ? formatDay(a.completed_at)
                      : ''
                    : a.target_date
                      ? `by ${formatDate(a.target_date)}`
                      : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              {a.proof ? (
                <div className="mt-3">
                  <ProofView goalId={a.id} proof={a.proof} tapToLoad />
                </div>
              ) : null}
              <ReactionBar ownerId={ownerId} achievement={a} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

const reactionLabels: Record<ReactionKind, string> = { up: 'Big up', poop: 'Poop' }
const reactionIcons: Record<ReactionKind, string> = { up: '👍', poop: '💩' }

/** Counts under an achievement; others' achievements take a tap to react. */
function ReactionBar({ ownerId, achievement: a }: { ownerId: string; achievement: Achievement }) {
  const me = useMe()
  const react = useReact(ownerId)
  // Counts only until we know who is looking, and on your own achievements.
  const own = !me.data || me.data.id === ownerId
  return (
    <div className="mt-3 flex flex-col gap-1">
      <div className="flex gap-2">
        {(['up', 'poop'] as const).map((kind) => {
          const mine = a.reactions.mine === kind
          const count = a.reactions[kind]
          const content = (
            <>
              <span aria-hidden="true">{reactionIcons[kind]}</span>
              <span>{count}</span>
            </>
          )
          const look = 'flex min-h-8 items-center gap-1 rounded-full border px-3 text-sm'
          return own ? (
            <span
              key={kind}
              className={cn(look, 'border-slate-200 text-slate-600')}
              aria-label={`${reactionLabels[kind]}: ${count}`}
            >
              {content}
            </span>
          ) : (
            <button
              key={kind}
              type="button"
              aria-pressed={mine}
              aria-label={`${reactionLabels[kind]}: ${count}`}
              disabled={react.isPending}
              onClick={() => react.mutate({ goalId: a.id, kind: mine ? '' : kind })}
              className={cn(
                look,
                'transition disabled:opacity-60',
                mine ? 'border-brand bg-brand/10 font-semibold text-brand' : 'border-slate-300 bg-white text-slate-700',
              )}
            >
              {content}
            </button>
          )
        })}
      </div>
      <ErrorText error={react.error} />
    </div>
  )
}
