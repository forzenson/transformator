import { expect, it } from 'vitest'
import { formatDate, formatDay } from './format'

it('formats dates in English whatever the browser language', () => {
  expect(formatDate('2026-12-24')).toBe('24 Dec 2026')
  expect(formatDay('2026-12-24T12:00:00Z')).toBe('24 Dec 2026')
})
