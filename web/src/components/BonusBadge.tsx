import { cn } from '../lib/cn'
import { t } from '../lib/i18n'

/** Doing a goal together gives each of the two 1.5 times its points. `onDark`: for an onyx or crimson card. */
export function BonusBadge({ onDark }: { onDark?: boolean }) {
  return (
    <span
      role="img"
      aria-label={t('1.5 times the points for doing it together')}
      className={cn(
        'shrink-0 rounded-full px-2.5 py-1.5 font-display text-badge whitespace-nowrap',
        onDark ? 'bg-lime text-onyx' : 'bg-onyx text-lime',
      )}
    >
      ×1.5
    </span>
  )
}
