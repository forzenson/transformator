import { expect, it } from 'vitest'
import { cleanUsername, isUsername } from './username'

it('reads a username however it was typed', () => {
  for (const text of ['ann_1', ' @Ann_1 ']) expect(cleanUsername(text)).toBe('ann_1')
  expect(isUsername('ann_1')).toBe(true)
  for (const bad of ['', 'ab', 'a b c', 'анна', 'a'.repeat(21)]) expect(isUsername(bad)).toBe(false)
})
