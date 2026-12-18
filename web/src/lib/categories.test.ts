import { expect, it } from 'vitest'
import { STANDARD_CATEGORIES, withStandard } from './categories'

it('lists the standard categories, then the participant’s others A–Z, case ignored', () => {
  expect(withStandard(['zumba', 'sport', 'Art'])).toEqual([...STANDARD_CATEGORIES, 'Art', 'zumba'])
  expect(withStandard()).toEqual(STANDARD_CATEGORIES)
  expect(STANDARD_CATEGORIES).toEqual(expect.arrayContaining(['Household', 'Career', 'Education']))
})
