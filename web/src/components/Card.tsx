import type { ComponentProps } from 'react'
import { cn } from '../lib/cn'
import { tones, type Tone } from '../lib/tones'

/** A block of a screen, in one of the card colours. */
export function Card({ tone = 'white', className, ...rest }: ComponentProps<'section'> & { tone?: Tone }) {
  return <section className={cn('rounded-card p-5', tones[tone].card, className)} {...rest} />
}
