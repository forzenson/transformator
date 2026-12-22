import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { mockFetch } from '../../test/fetch'
import { userFixture } from '../../test/fixtures'
import { renderApp } from '../../test/renderApp'

it('makes a key shown once, then shows what the phone sent, and disconnects', async () => {
  const on = { connected: true, set_at: '2026-12-22T10:00:00Z', last_data_at: null }
  let user = userFixture()
  let days: unknown[] = []
  mockFetch({
    'GET /api/me': () => ({ body: user }),
    'GET /api/rating': { body: { participants: [] } },
    'GET /api/me/apple': () => ({ body: { days } }),
    'PUT /api/me/apple': (body) => {
      expect(body).toEqual({ time_zone: expect.any(String) })
      user = userFixture({ apple: on })
      return { body: { user, key: 'tfm_secret' } }
    },
    'DELETE /api/me/apple': () => {
      user = userFixture()
      return { body: user }
    },
  })
  const person = userEvent.setup()
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  const first = renderApp('/profile', { token: 't' })
  await person.click(await screen.findByRole('button', { name: 'Create key' }))
  expect(await screen.findByText('Bearer tfm_secret')).toBeInTheDocument()
  await person.click(screen.getByRole('button', { name: 'Copy Authorization' }))
  expect(await navigator.clipboard.readText()).toBe('Bearer tfm_secret')
  expect(await screen.findByText(/Waiting for the first data/)).toBeInTheDocument()

  days = [{ date: '2026-12-22', steps: 8432, distance_m: 6100, exercise_min: null, energy_kcal: null }]
  await first.queryClient.invalidateQueries({ queryKey: ['apple-days'] })
  expect(await screen.findByTestId('apple-data')).toHaveTextContent('8,432 steps, 6.1 km')
  first.unmount()

  renderApp('/profile', { token: 't' })
  await screen.findByTestId('apple-data')
  expect(document.body).not.toHaveTextContent('tfm_secret')
  await person.click(screen.getByRole('button', { name: 'Disconnect' }))
  expect(await screen.findByRole('button', { name: 'Create key' })).toBeInTheDocument()
  expect(screen.queryByTestId('apple-data')).not.toBeInTheDocument()
})
