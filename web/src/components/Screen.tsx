import type { CSSProperties, ReactNode } from 'react'
import { cn } from '../lib/cn'
import type { Tone } from '../lib/tones'

const canvas: Record<Tone, string> = {
  onyx: 'bg-onyx text-white',
  lime: 'bg-lime text-onyx',
  aqua: 'bg-aqua text-onyx',
  teal: 'bg-teal text-white',
  crimson: 'bg-crimson text-white',
  white: 'bg-white text-onyx',
}

type Props = {
  tone: Tone
  /** Fills the window exactly instead of growing with its content (a chat scrolls inside). */
  fill?: boolean
  /** A wider column on large screens. */
  wide?: boolean
  style?: CSSProperties
  children: ReactNode
}

/** A signed-in screen: its canvas colour edge to edge, the content in a centred column clear of the tab bar. */
export function Screen({ tone, fill, wide, style, children }: Props) {
  return (
    <div
      style={style}
      className={cn(
        'pb-[calc(var(--spacing-nav)+32px+var(--toast,0px)+env(safe-area-inset-bottom))]',
        fill ? 'h-full' : 'min-h-full',
        canvas[tone],
      )}
    >
      <div className={cn('mx-auto max-w-md px-gutter', wide && 'md:max-w-3xl', fill && 'flex h-full flex-col')}>
        {children}
      </div>
    </div>
  )
}
