import { cn } from '../lib/cn'

/** A participant's initial in a circle. */
export function Avatar({ name, size = 'size-10' }: { name: string; size?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn('flex shrink-0 items-center justify-center rounded-full bg-brand/10 font-semibold text-brand', size)}
    >
      {name.trim().charAt(0).toUpperCase() || '?'}
    </span>
  )
}
