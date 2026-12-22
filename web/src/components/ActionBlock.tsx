import { Plus } from 'lucide-react'
import { cn } from '../lib/cn'

type Props = { label: string; tone: 'lime' | 'onyx'; loading?: boolean; onClick: () => void }

/**
 * The full-width block that adds something. What follows overlaps its bottom
 * edge: wrap it in <div className="relative -mt-overlap">.
 */
export function ActionBlock({ label, tone, loading, onClick }: Props) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={loading}
      className={cn(
        'flex w-full items-center justify-between rounded-t-card pt-[11px] pr-3 pb-[calc(11px+var(--spacing-overlap))] pl-5 text-[18px] font-bold',
        tone === 'lime' ? 'bg-lime text-onyx' : 'bg-onyx text-white',
      )}
    >
      {label}
      <span
        aria-hidden="true"
        className={cn(
          'flex size-[46px] items-center justify-center rounded-full',
          tone === 'lime' ? 'bg-onyx text-white' : 'bg-lime text-onyx',
        )}
      >
        {loading ? (
          <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
        ) : (
          <Plus size={20} />
        )}
      </span>
    </button>
  )
}
