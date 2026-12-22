import { cn } from '../lib/cn'
import { CategoryIcon } from './CategoryIcon'

export function CategoryPill({ category, dark }: { category: string; /** On a dark card. */ dark?: boolean }) {
  return (
    <span
      className={cn(
        'inline-flex min-h-8 min-w-0 items-center gap-2 rounded-full px-3 text-body font-bold',
        dark ? 'bg-white text-onyx' : 'bg-onyx text-white',
      )}
    >
      <CategoryIcon category={category} />
      <span className="truncate">{category || 'No category'}</span>
    </span>
  )
}
