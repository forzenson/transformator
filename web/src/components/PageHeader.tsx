import type { ReactNode } from 'react'
import { Link } from 'react-router'

type Props = { title: string; back?: string; actions?: ReactNode }

/** Sticky top bar of a screen, below the status bar. */
export function PageHeader({ title, back, actions }: Props) {
  return (
    <header className="sticky top-0 z-10 flex min-h-14 items-center gap-2 border-b border-slate-200 bg-white/95 px-4 pt-[env(safe-area-inset-top)] backdrop-blur">
      {back ? (
        <Link to={back} className="-ml-2 rounded-lg px-2 py-1 text-brand" aria-label="Back">
          ‹ Back
        </Link>
      ) : null}
      <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{title}</h1>
      {actions}
    </header>
  )
}
