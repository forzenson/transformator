import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it } from 'vitest'
import { mockFetch } from '../../test/fetch'
import { userFixture } from '../../test/fixtures'
import { renderApp } from '../../test/renderApp'

it('edits the profile and saves a Garmin key it never shows again', async () => {
  let user = userFixture()
  const fetch = mockFetch({
    'GET /api/me': () => ({ body: user }),
    'PATCH /api/me': (body) => {
      user = { ...user, ...(body as object) }
      return { body: user }
    },
    'PUT /api/me/garmin': () => {
      user = { ...user, garmin: { connected: true, last4: 'WXYZ', set_at: '2026-12-17T10:00:00Z' } }
      return { body: user }
    },
  })

  renderApp('/profile', { token: 't' })
  const city = await screen.findByLabelText('City')
  await userEvent.type(city, 'Kyiv')
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByText('Saved.')).toBeInTheDocument()
  const patch = fetch.mock.calls.find(([, init]) => init?.method === 'PATCH')
  expect(JSON.parse(String(patch?.[1]?.body))).toMatchObject({ city: 'Kyiv' })

  const key = screen.getByLabelText('Personal API key')
  expect(key).toHaveAttribute('type', 'password')
  await userEvent.type(key, 'secret-garmin-key-WXYZ')
  await userEvent.click(screen.getByRole('button', { name: 'Save key' }))
  expect(await screen.findByTestId('garmin-saved')).toHaveTextContent('…WXYZ')
  expect(screen.getByLabelText('Replace the key')).toHaveValue('')
  expect(document.body).not.toHaveTextContent('secret-garmin')
})
