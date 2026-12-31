import type { Key } from './i18n'

/** Ranks by points: each starts at `from`; the last has no ceiling. */
export const RANKS = [
  { name: 'Newbie', from: 0 },
  { name: 'Cool Guy', from: 100 },
  { name: 'Pro', from: 200 },
  { name: 'Expert', from: 300 },
] as const satisfies { name: Key; from: number }[]

export type Rank = {
  name: Key
  /** The next rank and the points it starts at; absent at the top. */
  next?: { name: Key; from: number }
  /** How far from this rank to the next, 0–1; 1 at the top. */
  progress: number
}

export function rankFor(points: number): Rank {
  const p = Math.max(0, points)
  let i = RANKS.length - 1
  while (i > 0 && p < RANKS[i]!.from) i--
  const cur = RANKS[i]!
  const next = RANKS[i + 1]
  if (!next) return { name: cur.name, progress: 1 }
  return {
    name: cur.name,
    next: { name: next.name, from: next.from },
    progress: (p - cur.from) / (next.from - cur.from),
  }
}
