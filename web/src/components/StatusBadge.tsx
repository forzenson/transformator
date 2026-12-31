import type { Goal } from '../api/types'
import { checkingIn } from '../lib/checkIn'
import { cn } from '../lib/cn'
import { statusLabel } from '../lib/format'
import { t } from '../lib/i18n'

/** The goal's status; Checking In once its date has passed without an answer. */
export function StatusBadge({ goal, small }: { goal: Goal; small?: boolean }) {
  const late = checkingIn(goal)
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center rounded-full border-[1.5px] font-semibold whitespace-nowrap',
        small ? 'min-h-7 px-2.5 text-label' : 'min-h-8 px-3 text-body',
        late ? 'border-onyx bg-onyx text-white' : 'border-current',
      )}
    >
      {late ? t('Checking In') : t(statusLabel[goal.status])}
    </span>
  )
}
