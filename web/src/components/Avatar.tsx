import { useState } from 'react'
import { cn } from '../lib/cn'

/** A participant's photo, or their initial in a circle. */
export function Avatar({ name, url, size = 'size-10' }: { name: string; url?: string; size?: string }) {
  // Remember which url failed, so a new one is tried.
  const [broken, setBroken] = useState<string | null>(null)
  if (url && broken !== url) {
    return (
      <img
        src={url}
        alt=""
        referrerPolicy="no-referrer"
        onError={() => setBroken(url)}
        className={cn('shrink-0 rounded-full object-cover', size)}
      />
    )
  }
  return (
    <span
      aria-hidden="true"
      className={cn('flex shrink-0 items-center justify-center rounded-full bg-brand/10 font-semibold text-brand', size)}
    >
      {name.trim().charAt(0).toUpperCase() || '?'}
    </span>
  )
}
