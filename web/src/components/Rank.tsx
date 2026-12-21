import { cn } from '../lib/cn'
import { rankFor } from '../lib/rank'

const colors: Record<string, string> = {
  Newbie: 'bg-slate-100 text-slate-700',
  'Cool Guy': 'bg-sky-100 text-sky-800',
  Pro: 'bg-violet-100 text-violet-800',
  Expert: 'bg-amber-100 text-amber-800',
}

/** The rank a number of points earns, as a small badge. */
export function RankBadge({ points, className }: { points: number; className?: string }) {
  const { name } = rankFor(points)
  return (
    <span className={cn('inline-block rounded-full px-2 py-0.5 text-xs font-semibold', colors[name], className)}>
      <span className="sr-only">Rank </span>
      {name}
    </span>
  )
}

/** The rank with a bar to the next one. */
export function RankProgress({ points }: { points: number }) {
  const r = rankFor(points)
  return (
    <div className="flex w-full flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <RankBadge points={points} />
        <span className="text-xs text-slate-500">
          {r.next ? `${r.next.from - Math.max(0, points)} pts to ${r.next.name}` : 'Top rank'}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={r.next ? `Progress to ${r.next.name}` : 'Top rank reached'}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(r.progress * 100)}
        className="h-1.5 overflow-hidden rounded-full bg-slate-100"
      >
        <div className="h-full rounded-full bg-amber-500" style={{ width: `${r.progress * 100}%` }} />
      </div>
    </div>
  )
}
