import { cn } from '../lib/cn'

export function Chip({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        // A border, not a ring: a ring is drawn outside the box and the
        // scrolling chip rows clip it.
        'shrink-0 rounded-full border px-3 py-[5px] text-sm font-medium transition',
        selected ? 'border-brand bg-brand text-white' : 'border-slate-300 bg-white text-slate-700',
      )}
    >
      {children}
    </button>
  )
}
