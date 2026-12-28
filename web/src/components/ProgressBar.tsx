import { cn } from '../lib/cn'

type Props = { label: string; value: number; max: number; /** On a dark card. */ dark?: boolean; className?: string }

export function ProgressBar({ label, value, max, dark, className }: Props) {
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      className={cn('h-3 overflow-hidden rounded-full', dark ? 'bg-white/25' : 'bg-onyx/18', className)}
    >
      <div
        className={cn('h-full rounded-full transition-[width] duration-250 ease-out', dark ? 'bg-lime' : 'bg-onyx')}
        style={{ width: `${max > 0 ? (value / max) * 100 : 0}%` }}
      />
    </div>
  )
}
