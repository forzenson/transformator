import { ArrowLeft } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { cn } from '../lib/cn'
import { t } from '../lib/i18n'

type Props = {
  title: string
  subtitle?: ReactNode
  actions?: ReactNode
  /** Where the round back button leads; the title then stands under it. */
  back?: string
  /** The title is something people wrote: a readable face with every alphabet. */
  written?: boolean
}

/** The big title of a screen with a short line under it; takes the canvas's text colour. */
export function ScreenHeader({ title, subtitle, actions, back, written }: Props) {
  const text = (
    <div className="min-w-0">
      <h1 className={written ? 'text-written font-extrabold wrap-break-word' : 'font-display text-screen'}>{title}</h1>
      {subtitle !== undefined ? (
        <p className="mt-1 min-h-[1.45em] text-body font-medium opacity-72">{subtitle}</p>
      ) : null}
    </div>
  )
  return (
    <header
      className={cn(
        'px-1 pb-5',
        back ? 'pt-[calc(16px+env(safe-area-inset-top))]' : 'pt-[calc(32px+env(safe-area-inset-top))]',
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        {back ? <BackLink to={back} /> : text}
        {actions}
      </div>
      {back ? <div className="mt-5">{text}</div> : null}
    </header>
  )
}

export function BackLink({ to }: { to: string }) {
  return (
    <Link
      to={to}
      viewTransition
      aria-label={t('Back')}
      className="inline-flex size-12 shrink-0 items-center justify-center rounded-full border-[1.5px] border-current transition active:scale-95"
    >
      <ArrowLeft aria-hidden="true" size={20} />
    </Link>
  )
}
