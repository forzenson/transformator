import type { ComponentProps } from 'react'
import { cn } from '../lib/cn'

type Variant = 'primary' | 'answer' | 'secondary' | 'danger' | 'ghost'

const variants: Record<Variant, string> = {
  primary: 'bg-onyx text-white',
  // One of several equal answers: none looks chosen.
  answer: 'border-[1.5px] border-onyx bg-lime text-onyx',
  secondary: 'border-[1.5px] border-current',
  danger: 'border-[1.5px] border-crimson text-crimson',
  ghost: 'underline underline-offset-4',
}

type Props = ComponentProps<'button'> & {
  variant?: Variant
  block?: boolean
  loading?: boolean
}

export function Button({
  variant = 'primary',
  block,
  loading,
  className,
  disabled,
  children,
  type = 'button',
  ...rest
}: Props) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-full font-bold transition active:scale-97 disabled:cursor-not-allowed disabled:opacity-50',
        variants[variant],
        block ? 'min-h-[58px] w-full px-5 text-action' : 'min-h-[46px] px-4 text-body',
        className,
      )}
      {...rest}
    >
      {loading ? (
        <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
      ) : null}
      {children}
    </button>
  )
}
