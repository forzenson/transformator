import { Globe, Lock, Users, type LucideIcon } from 'lucide-react'
import type { Visibility } from '../api/types'
import { visibilities, visibilityOf } from '../lib/visibility'
import { Chip } from './Chip'

const icons: Record<Visibility, LucideIcon> = { everyone: Globe, friends: Users, me: Lock }

type Props = {
  label: string
  value: Visibility
  onChange: (v: Visibility) => void
  /** Who the goal is shared with: they always see it. */
  partner?: string
}

/** Everyone, Friends or Only me, and what the choice means. */
export function VisibilityPicker({ label, value, onChange, partner }: Props) {
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-2">
      <p className="text-body font-semibold">{label}</p>
      <div className="flex flex-wrap gap-1.5">
        {visibilities.map((o) => {
          const Icon = icons[o.value]
          return (
            <Chip
              key={o.value}
              selected={value === o.value}
              onClick={() => onChange(o.value)}
              icon={<Icon aria-hidden="true" size={16} />}
            >
              {o.label}
            </Chip>
          )
        })}
      </div>
      <p className="text-body font-medium opacity-72">
        {partner && value !== 'everyone' ? `${partner} sees it too. ` : ''}
        {partner && value === 'me'
          ? 'Nobody else does. Its points still count in the Rating.'
          : visibilityOf(value).says}
      </p>
    </div>
  )
}
