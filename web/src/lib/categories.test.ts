import { expect, it } from 'vitest'
import { categoryKey, categoryLabel, STANDARD_CATEGORIES, withStandard } from './categories'
import { sameCategory } from './goalFilters'
import { categoryTone } from './tones'

it('lists the standard categories, then the participant’s others A–Z, case ignored', () => {
  expect(withStandard(['zumba', 'sport', 'Art'])).toEqual([...STANDARD_CATEGORIES, 'Art', 'zumba'])
  expect(withStandard()).toEqual(STANDARD_CATEGORIES)
  expect(STANDARD_CATEGORIES).toEqual(expect.arrayContaining(['Household', 'Career']))
})

it('knows a standard category in any language and with any apostrophe', () => {
  for (const typed of ["Здоров'я", 'здоров’я', 'Здоровʼя ', 'Здоровье', 'health'])
    expect(categoryKey(typed)).toBe('Health')
  expect(categoryKey('Garden')).toBe('Garden')
  // One kept in another language still reads, looks and filters as the standard one.
  expect(categoryLabel('Спорт')).toBe('Sport')
  expect(categoryTone('Спорт')).toBe(categoryTone('Sport'))
  expect(sameCategory('Спорт', 'Sport')).toBe(true)
  expect(withStandard(['Спорт'])).toEqual(STANDARD_CATEGORIES)
})

it('gives any other name the plain colour, whatever it is', () => {
  expect(categoryTone('Garden')).toBe('white')
  expect(categoryTone('constructor')).toBe('white')
})
