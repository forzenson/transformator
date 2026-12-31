import { Link } from 'react-router'
import { useMe } from '../../api/hooks/auth'
import { useRating } from '../../api/hooks/rating'
import type { Participant } from '../../api/types'
import { Avatar } from '../../components/Avatar'
import { RankBadge } from '../../components/Rank'
import { Screen } from '../../components/Screen'
import { ScreenHeader } from '../../components/ScreenHeader'
import { EmptyState, ErrorState, Loading } from '../../components/States'
import { cn } from '../../lib/cn'
import { plural, t } from '../../lib/i18n'

/** Every participant with a scored goal, ranked by the points of their done goals. */
export function RatingScreen() {
  const rating = useRating()
  const me = useMe()

  return (
    <Screen tone="lime">
      <ScreenHeader title={t('Rating')} subtitle={rating.data ? plural(rating.data.length, 'participant') : null} />
      {rating.isPending ? (
        <Loading />
      ) : rating.isError ? (
        <ErrorState error={rating.error} onRetry={() => rating.refetch()} />
      ) : rating.data.length === 0 ? (
        <EmptyState title={t('No one is rated yet')}>
          {t('Set a goal with the Coach and finish it to earn points.')}
        </EmptyState>
      ) : (
        <ol className="flex flex-wrap gap-pack">
          {rating.data.map((p, i) => {
            const isMe = p.id === me.data?.id
            return i < 3 ? (
              <li key={p.id} className={i === 0 ? 'w-full' : 'min-w-0 flex-[1_1_calc(50%-4px)]'}>
                <TopCard participant={p} isMe={isMe} first={i === 0} />
              </li>
            ) : (
              <li key={p.id} className="w-full">
                <Row participant={p} isMe={isMe} />
              </li>
            )
          })}
        </ol>
      )}
    </Screen>
  )
}

type Props = { participant: Participant; isMe: boolean }

function Name({ participant: p, isMe, className }: Props & { className?: string }) {
  return (
    <p className={cn('flex gap-1 font-extrabold', className)}>
      <span className="truncate">{p.display_name}</span>
      {isMe ? <span className="shrink-0 font-semibold"> {t('(you)')}</span> : null}
    </p>
  )
}

const summary = (p: Participant) => `${plural(p.completed, 'achievement')} · ${t('{n} in progress', { n: p.active })}`

/** One of the first three: the leader across the whole width in onyx, the next two side by side. */
function TopCard({ participant: p, isMe, first }: Props & { first: boolean }) {
  return (
    <Link
      to={`/rating/${p.id}`}
      viewTransition
      className={cn(
        'flex h-full flex-col gap-4 rounded-card transition active:scale-[0.99]',
        first ? 'bg-onyx p-5 text-white' : 'bg-white p-4 text-onyx',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span className={cn('font-display', first ? 'text-[104px] leading-[0.8] text-lime' : 'text-figure')}>
          <span className="sr-only">{t('Place {rank}', { rank: p.rank })}</span>
          <span aria-hidden="true">{p.rank}</span>
        </span>
        <Avatar
          name={p.display_name}
          url={p.avatar_url}
          size={first ? 'size-20 text-section' : 'size-12 text-goal-sm'}
        />
      </div>
      <div className="min-w-0">
        <Name participant={p} isMe={isMe} className={first ? 'text-goal' : 'text-action'} />
        <p className="mt-0.5 text-label font-medium opacity-72">{summary(p)}</p>
      </div>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
        <span className="font-display text-count">
          {p.points} <span className="text-badge">{t('pts', { n: p.points })}</span>
        </span>
        <RankBadge points={p.points} />
      </div>
    </Link>
  )
}

function Row({ participant: p, isMe }: Props) {
  return (
    <Link
      to={`/rating/${p.id}`}
      viewTransition
      className="flex items-center gap-3 rounded-card bg-white p-3.5 text-onyx transition active:scale-[0.99]"
    >
      <span className="min-w-8 text-center font-display text-section">
        <span className="sr-only">{t('Place {rank}', { rank: p.rank })}</span>
        <span aria-hidden="true">{p.rank}</span>
      </span>
      <Avatar name={p.display_name} url={p.avatar_url} size="size-11 text-action" />
      <div className="min-w-0 flex-1">
        <Name participant={p} isMe={isMe} className="text-action" />
        <p className="text-label font-medium opacity-72">{summary(p)}</p>
      </div>
      <div className="flex flex-col items-end gap-1.5">
        <span className="font-display text-section whitespace-nowrap">
          {p.points} <span className="text-badge">{t('pts', { n: p.points })}</span>
        </span>
        <RankBadge points={p.points} />
      </div>
    </Link>
  )
}
