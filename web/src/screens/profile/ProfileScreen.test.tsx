import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { mockFetch } from '../../test/fetch'
import { userFixture } from '../../test/fixtures'
import { renderApp } from '../../test/renderApp'

// jsdom cannot draw pictures; the resize itself is plain canvas code.
const resized = new Blob(['jpeg'], { type: 'image/jpeg' })
vi.mock('../../lib/avatar', () => ({ squareJpeg: async () => resized }))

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

it('saves body details and private goals, and clears a number', async () => {
  let user = userFixture({ weight_kg: 70 })
  const fetch = mockFetch({
    'GET /api/me': () => ({ body: user }),
    'PATCH /api/me': (body) => {
      user = { ...user, ...(body as object) }
      return { body: user }
    },
  })

  renderApp('/profile', { token: 't' })
  await userEvent.type(await screen.findByLabelText('Age'), '34')
  await userEvent.type(screen.getByLabelText('Height, cm'), '168')
  await userEvent.clear(screen.getByLabelText('Weight, kg'))
  await userEvent.selectOptions(screen.getByLabelText('Sex'), 'female')
  await userEvent.click(screen.getByRole('radio', { name: /Private/ }))
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByText('Saved.')).toBeInTheDocument()
  const patch = fetch.mock.calls.find(([, init]) => init?.method === 'PATCH')
  expect(JSON.parse(String(patch?.[1]?.body))).toMatchObject({
    age: 34,
    height_cm: 168,
    weight_kg: null,
    sex: 'female',
    goals_public: false,
  })
})

it('uploads a resized photo and can remove it', async () => {
  let user = userFixture()
  const fetch = mockFetch({
    'GET /api/me': () => ({ body: user }),
    'PUT /api/me/avatar': () => {
      user = { ...user, custom_avatar: true, avatar_url: '/api/avatars/u1/1' }
      return { body: user }
    },
    'DELETE /api/me/avatar': () => {
      user = { ...user, custom_avatar: false, avatar_url: '' }
      return { body: user }
    },
  })

  renderApp('/profile', { token: 't' })
  const file = new File(['raw'], 'me.png', { type: 'image/png' })
  await userEvent.upload(await screen.findByLabelText('Photo'), file)
  expect(await screen.findByRole('button', { name: 'Change photo' })).toBeInTheDocument()
  const put = fetch.mock.calls.find(([, init]) => init?.method === 'PUT')
  expect(put?.[1]?.body).toBe(resized)
  expect(new Headers(put?.[1]?.headers).get('Content-Type')).toBe('image/jpeg')

  await userEvent.click(screen.getByRole('button', { name: 'Remove' }))
  expect(await screen.findByRole('button', { name: 'Upload photo' })).toBeInTheDocument()
})
