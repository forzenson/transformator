import { expect, it } from 'vitest'
import { isUsername, usernameIn } from './username'

it('reads a username however it was typed or pasted', () => {
  for (const text of [
    'ann_1',
    ' @Ann_1 ',
    'https://transformator.live/add/ann_1',
    'Add me: https://x.y/add/ann_1?a=b hi',
  ])
    expect(usernameIn(text)).toBe('ann_1')
  expect(isUsername('ann_1')).toBe(true)
  for (const bad of ['', 'ab', 'a b c', 'анна', 'a'.repeat(21)]) expect(isUsername(bad)).toBe(false)
})
