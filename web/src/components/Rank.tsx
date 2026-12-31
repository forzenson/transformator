import { cn } from '../lib/cn'
import { rankFor } from '../lib/rank'
import { ProgressBar } from './ProgressBar'
import { t } from '../lib/i18n'

/** The rank a number of points earns, as a small badge. */
export function RankBadge({ points, className }: { points: number; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex h-7 items-center rounded-full bg-lime px-3 font-display text-badge whitespace-nowrap text-onyx',
        className,
      )}
    >
      <span className="sr-only">{t('Rank')} </span>
      {t(rankFor(points).name)}
    </span>
  )
}

/** The rank with a bar to the next one. */
export function RankProgress({ points, dark }: { points: number; /** On a dark card. */ dark?: boolean }) {
  const r = rankFor(points)
  return (
    <div className="flex w-full flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <RankBadge points={points} />
        <span className="text-body font-semibold">
          {r.next
            ? t('{points} pts to {name}', { points: r.next.from - Math.max(0, points), name: t(r.next.name) })
            : t('Top rank')}
        </span>
      </div>
      <ProgressBar
        label={r.next ? t('Progress to {name}', { name: t(r.next.name) }) : t('Top rank reached')}
        value={Math.round(r.progress * 100)}
        max={100}
        dark={dark}
      />
    </div>
  )
}
