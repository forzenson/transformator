import type { ReactNode } from 'react'

type Props = { title: string; subtitle?: ReactNode; actions?: ReactNode }

/** The big title of a screen with a short line under it; takes the canvas's text colour. */
export function ScreenHeader({ title, subtitle, actions }: Props) {
  return (
    <header className="flex items-center justify-between gap-3 px-1 pt-[calc(32px+env(safe-area-inset-top))] pb-5">
      <div className="min-w-0">
        <h1 className="font-display text-screen">{title}</h1>
        <p className="mt-1 min-h-[1.45em] text-body font-medium opacity-72">{subtitle}</p>
      </div>
      {actions}
    </header>
  )
}
