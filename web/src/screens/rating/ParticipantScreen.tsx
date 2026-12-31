import type { ReactNode } from 'react'
import { Award, createLucideIcon, Eye, Hourglass, ThumbsUp, Users, type LucideIcon } from 'lucide-react'
import { Link, useLocation, useParams } from 'react-router'
import { RankProgress } from '../../components/Rank'
import { isApiError } from '../../api/client'
import { useMe } from '../../api/hooks/auth'
import { useAskToJoin } from '../../api/hooks/sharedGoals'
import { useParticipant, useReact } from '../../api/hooks/rating'
import type { Achievement, ParticipantCard, ReactionKind } from '../../api/types'
import { Avatar } from '../../components/Avatar'
import { BonusBadge } from '../../components/BonusBadge'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { RelationAction } from '../friends/RelationAction'
import { CategoryIcon } from '../../components/CategoryIcon'
import { Screen } from '../../components/Screen'
import { ScreenHeader } from '../../components/ScreenHeader'
import { ProofView } from '../../components/ProofView'
import { EmptyState, ErrorState, ErrorText, Loading } from '../../components/States'
import { cn } from '../../lib/cn'
import { formatDate, formatDay } from '../../lib/format'
import { visibilityOf } from '../../lib/visibility'
import { categoryLabel } from '../../lib/categories'
import { plural, t, type Key } from '../../lib/i18n'

/** One participant's card: place, points, scored goals in progress and achievements. */
export function ParticipantScreen() {
  const { userId = '' } = useParams()
  const card = useParticipant(userId)
  const back = (useLocation().state as { back?: string } | null)?.back ?? '/rating'

  return (
    <Screen tone="lime">
      <ScreenHeader title={card.data?.participant.display_name ?? t('Participant')} back={back} written />
      {card.isPending ? (
        <Loading />
      ) : card.isError ? (
        isApiError(card.error, 404) ? (
          <EmptyState title={t('Participant not found')}>{t('They may have no goals from the coach yet.')}</EmptyState>
        ) : (
          <ErrorState error={card.error} onRetry={() => card.refetch()} />
        )
      ) : (
        <ParticipantView card={card.data} />
      )}
    </Screen>
  )
}

function Fact({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <dt className="text-label font-semibold opacity-72">{label}</dt>
      <dd className="font-display text-figure-sm">{value}</dd>
    </div>
  )
}

function ParticipantView({ card: { participant: p, relation, achievements } }: { card: ParticipantCard }) {
  const active = achievements.filter((a) => a.status === 'active')
  const done = achievements.filter((a) => a.status === 'done')
  const hidden = p.active + p.completed - achievements.length
  return (
    <div className="flex flex-col gap-pack">
      <Card tone="onyx" className="flex flex-col gap-6">
        <Avatar name={p.display_name} url={p.avatar_url} size="size-20 text-section" />
        <dl className="grid grid-cols-3 gap-2">
          <Fact label={t('Place')} value={p.rank || '–'} />
          <Fact label={t('Points')} value={p.points} />
          <Fact label={t('In progress')} value={p.active} />
        </dl>
        <RankProgress points={p.points} dark />
        {relation && relation !== 'self' ? <RelationAction person={p} relation={relation} variant="secondary" /> : null}
      </Card>
      {achievements.length === 0 && p.active + p.completed > 0 ? (
        <EmptyState title={t('Goals are hidden')}>
          {t('You see {name}’s points and place, but not the goals.', { name: p.display_name })}
        </EmptyState>
      ) : (
        <>
          <Section title={t('In progress')} items={active} ownerId={p.id} />
          {done.length > 0 || p.completed === 0 ? (
            <Section
              title={plural(done.length, 'achievement')}
              items={done}
              ownerId={p.id}
              empty={t('No achievements yet')}
            />
          ) : null}
          {hidden > 0 ? (
            <p className="px-1 pt-2 text-body font-semibold">
              {t('{goals} you cannot see. The points count them too.', { goals: plural(hidden, 'more goal') })}
            </p>
          ) : null}
        </>
      )}
    </div>
  )
}

/** On a shared goal it is the choice of whoever made it, who may not be the one on this card. */
const visibleTo = ({ visibility, partner }: Achievement) =>
  t(
    !partner
      ? visibilityOf(visibility).label
      : visibility === 'me'
        ? 'Only the two of you'
        : 'Friends of whoever made it',
  )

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
    <section className="flex flex-col gap-3 pt-4" aria-label={title}>
      <h2 className="px-1 font-display text-section">{title}</h2>
      {items.length === 0 ? (
        <EmptyState title={empty ?? ''} />
      ) : (
        <ul className="flex flex-col gap-pack">
          {items.map((a) => (
            <li key={a.id} className="rounded-card bg-white p-5">
              <div className="flex items-center gap-2">
                <CategoryIcon category={a.category} />
                <span className="w-0 flex-1 truncate text-body font-semibold">
                  {categoryLabel(a.category) || t('No category')}
                </span>
                {a.bonus ? <BonusBadge /> : null}
                <span className="rounded-full bg-lime px-3 py-1.5 font-display text-badge whitespace-nowrap">
                  {t('{points} pts', { points: a.points })}
                </span>
              </div>
              <p className="mt-3 text-goal-sm font-extrabold wrap-break-word">{a.title}</p>
              <p className="mt-2 flex items-center gap-2 text-body font-medium opacity-72">
                {a.status === 'done' ? (
                  <Award aria-hidden="true" size={16} className="shrink-0" />
                ) : (
                  <Hourglass aria-hidden="true" size={16} className="shrink-0" />
                )}
                {a.status === 'done'
                  ? a.completed_at
                    ? t('Done {date}', { date: formatDay(a.completed_at) })
                    : t('Done')
                  : a.target_date
                    ? t('In progress, by {date}', { date: formatDate(a.target_date) })
                    : t('In progress')}
              </p>
              {a.partner ? (
                <p className="mt-1 flex items-center gap-2 text-body font-medium opacity-72">
                  <Users aria-hidden="true" size={16} className="shrink-0" />
                  <span className="min-w-0 wrap-break-word">
                    {t('Together with {name}', { name: a.partner.display_name })}
                  </span>
                </p>
              ) : null}
              {a.visibility !== 'everyone' ? (
                <p className="mt-1 flex items-center gap-2 text-body font-medium opacity-72">
                  <Eye aria-hidden="true" size={16} className="shrink-0" />
                  {t('Visible to: {label}', { label: visibleTo(a) })}
                </p>
              ) : null}
              {a.proof ? (
                <div className="mt-3">
                  <ProofView goalId={a.id} proof={a.proof} by={ownerId} tapToLoad />
                </div>
              ) : null}
              <ReactionBar ownerId={ownerId} achievement={a} />
              <Join achievement={a} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** Proposes to do someone's goal together, or says where that stands. */
function Join({ achievement: a }: { achievement: Achievement }) {
  const ask = useAskToJoin()
  if (!a.join) return null
  return (
    <div className="mt-4 flex flex-col items-start gap-2">
      {a.join === 'open' ? (
        <Button
          variant="secondary"
          aria-label={t('Do “{title}” together', { title: a.title })}
          loading={ask.isPending}
          onClick={() => ask.mutate(a.id)}
        >
          <Users aria-hidden="true" size={18} />
          {t('Do it together')}
        </Button>
      ) : (
        <p className="text-body font-semibold">
          {a.join === 'asked'
            ? t('You asked to do it together. Waiting for an answer.')
            : t('You are invited to join. ')}
          {a.join === 'invited' ? (
            <Link to="/goals" className="underline underline-offset-4">
              {t('Answer in My Goals')}
            </Link>
          ) : null}
        </p>
      )}
      <ErrorText error={ask.error} />
    </div>
  )
}

const reactionLabels: Record<ReactionKind, Key> = { up: 'Big up', poop: 'Poop' }
// Not in the icon set; drawn in its style.
const Poop = createLucideIcon('poop', [
  [
    'path',
    {
      d: 'M6 20h12a3 3 0 0 0 1.3-5.7A3 3 0 0 0 16.6 10 3.2 3.2 0 0 0 14 5.6C13.9 4 12.9 3 11.4 2.6c.3 1.6-.4 2.5-1.7 3A3.2 3.2 0 0 0 7.4 10a3 3 0 0 0-2.7 4.3A3 3 0 0 0 6 20Z',
      key: 'pile',
    },
  ],
  ['path', { d: 'M9.8 12h.01M14.2 12h.01', key: 'eyes' }],
  ['path', { d: 'M9.5 15.5c1.5 1.3 3.5 1.3 5 0', key: 'smile' }],
])
const reactionIcons: Record<ReactionKind, LucideIcon> = { up: ThumbsUp, poop: Poop }

/** Counts under an achievement; others' achievements take a tap to react. */
function ReactionBar({ ownerId, achievement: a }: { ownerId: string; achievement: Achievement }) {
  const me = useMe()
  const react = useReact(ownerId)
  // Counts only until we know who is looking, and on your own achievements.
  const own = !me.data || me.data.id === ownerId || me.data.id === a.partner?.id
  return (
    <div className="mt-4 flex flex-col gap-2">
      <div className="flex gap-2">
        {(['up', 'poop'] as const).map((kind) => {
          const mine = a.reactions.mine === kind
          const count = a.reactions[kind]
          const Icon = reactionIcons[kind]
          const content = (
            <>
              <Icon aria-hidden="true" size={20} />
              <span>{count}</span>
            </>
          )
          const look = 'flex min-h-11 items-center gap-2 rounded-full px-4 text-body font-bold'
          return own ? (
            <span key={kind} className={cn(look, 'bg-onyx/10')} aria-label={`${t(reactionLabels[kind])}: ${count}`}>
              {content}
            </span>
          ) : (
            <button
              key={kind}
              type="button"
              aria-pressed={mine}
              aria-label={`${t(reactionLabels[kind])}: ${count}`}
              disabled={react.isPending}
              onClick={() => react.mutate({ goalId: a.id, kind: mine ? '' : kind })}
              className={cn(
                look,
                'border-[1.5px] border-onyx transition active:scale-95 disabled:opacity-60',
                mine && 'bg-onyx text-lime',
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
