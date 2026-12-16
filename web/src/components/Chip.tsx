import { cn } from '../lib/cn'

export function Chip({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        'shrink-0 rounded-full px-3 py-1.5 text-sm font-medium ring-1 transition',
        selected ? 'bg-brand text-white ring-brand' : 'bg-white text-slate-700 ring-slate-300',
      )}
    >
      {children}
    </button>
  )
}
