import type { ComponentProps } from 'react'
import { cn } from '../lib/cn'

type Props = Omit<ComponentProps<'button'>, 'aria-label'> & { label: string }

/** A round outlined button with only an icon; `label` names it. The outline takes the text colour. */
export function IconButton({ label, className, children, type = 'button', ...rest }: Props) {
  return (
    <button
      type={type}
      aria-label={label}
      className={cn(
        'relative inline-flex size-12 shrink-0 items-center justify-center rounded-full border-[1.5px] border-current transition active:scale-95',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  )
}
