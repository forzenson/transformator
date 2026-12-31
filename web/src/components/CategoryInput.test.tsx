import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, expect, it } from 'vitest'
import { createQueryClient } from '../app/queryClient'
import { setLang } from '../lib/i18n'
import { mockFetch } from '../test/fetch'
import { CategoryIcon } from './CategoryIcon'
import { CategoryInput } from './CategoryInput'

afterEach(() => setLang('en'))

it('shows a standard category in the app’s language and keeps its English name', async () => {
  mockFetch({ 'GET /api/categories': { body: { categories: [] } } })
  setLang('ru')
  let kept = ''
  function Form() {
    const [value, setValue] = useState('Finance')
    kept = value
    return <CategoryInput value={value} onChange={setValue} />
  }
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Form />
    </QueryClientProvider>,
  )
  const input = screen.getByRole('combobox')
  expect(input).toHaveValue('Финансы')
  await userEvent.clear(input)
  await userEvent.type(input, 'дом')
  expect(input).toHaveValue('дом')
  expect(kept).toBe('Household')
  // A word that only begins like a standard one is the participant's own.
  await userEvent.type(input, 'ашка')
  expect(input).toHaveValue('домашка')
  expect(kept).toBe('домашка')
})

it('draws the plain icon for any name that is not a standard one', () => {
  const plain = render(<CategoryIcon category="Garden" />).container.innerHTML
  expect(render(<CategoryIcon category="constructor" />).container.innerHTML).toBe(plain)
})
