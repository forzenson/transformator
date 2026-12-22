import type { ComponentProps } from 'react'
import { cn } from '../lib/cn'

const sizes = { sm: 'size-11', md: 'size-12', lg: 'size-13' }

type Props = Omit<ComponentProps<'button'>, 'aria-label'> & { label: string; size?: keyof typeof sizes }

/** A round outlined button with only an icon; `label` names it. The outline takes the text colour. */
export function IconButton({ label, size = 'md', className, children, type = 'button', ...rest }: Props) {
  return (
    <button
      type={type}
      aria-label={label}
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center rounded-full border-[1.5px] border-current transition active:scale-95',
        sizes[size],
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  )
}
