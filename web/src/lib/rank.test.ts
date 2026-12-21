import { expect, it } from 'vitest'
import { rankFor } from './rank'

it('ranks by points at the boundaries', () => {
  const at = (p: number) => rankFor(p).name
  expect([0, 1, 99, 100, 199, 200, 299, 300, 5000, -5].map(at)).toEqual([
    'Newbie',
    'Newbie',
    'Newbie',
    'Cool Guy',
    'Cool Guy',
    'Pro',
    'Pro',
    'Expert',
    'Expert',
    'Newbie',
  ])
})

it('measures the way to the next rank', () => {
  expect(rankFor(50)).toEqual({ name: 'Newbie', next: { name: 'Cool Guy', from: 100 }, progress: 0.5 })
  expect(rankFor(275)).toEqual({ name: 'Pro', next: { name: 'Expert', from: 300 }, progress: 0.75 })
  expect(rankFor(300)).toEqual({ name: 'Expert', progress: 1 })
})
