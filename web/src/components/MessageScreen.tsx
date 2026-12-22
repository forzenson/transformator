import type { ReactNode } from 'react'

/** A page outside the tabs with nothing but a message. */
export function MessageScreen({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-full max-w-md flex-col justify-center gap-pack bg-onyx p-gutter">{children}</div>
  )
}
