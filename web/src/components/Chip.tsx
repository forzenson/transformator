import type { ReactNode } from 'react'
import { cn } from '../lib/cn'

type Props = { selected: boolean; onClick: () => void; icon?: ReactNode; children: string }

/** A choice in a light sheet: filled when selected, outlined otherwise. */
export function Chip({ selected, onClick, icon, children }: Props) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        'inline-flex h-[46px] max-w-full items-center gap-2 rounded-full border-[1.5px] border-onyx text-body font-semibold transition active:scale-97',
        icon ? 'px-3.5' : 'px-4',
        selected ? 'bg-onyx text-white' : 'text-onyx',
      )}
    >
      {icon}
      <span className="truncate">{children}</span>
    </button>
  )
}
