import { act, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import { setLang } from '../../lib/i18n'
import { dismissToast, showToast } from '../../lib/toast'
import { mockFetch } from '../../test/fetch'
import { userFixture } from '../../test/fixtures'
import { renderApp } from '../../test/renderApp'

// jsdom cannot draw pictures; the resize itself is plain canvas code.
const resized = new Blob(['jpeg'], { type: 'image/jpeg' })
vi.mock('../../lib/avatar', () => ({ squareJpeg: async () => resized }))

afterEach(() => setLang('en'))

it('edits the profile and saves a Garmin key it never shows again', async () => {
  let user = userFixture()
  const fetch = mockFetch({
    'GET /api/me': () => ({ body: user }),
    'PATCH /api/me': (body) => {
      user = { ...user, ...(body as object) }
      return { body: user }
    },
    'GET /api/me/garmin/activity': {
      body: {
        from: '2026-11-20',
        to: '2026-12-17',
        activities: [{ activityType: 'running' }, { activityType: 'running' }, { activityType: 'lap_swimming' }],
        daily_steps: [{ totalSteps: 8000 }, { totalSteps: 10000 }],
      },
    },
    'PUT /api/me/garmin': () => {
      user = { ...user, garmin: { connected: true, last4: 'WXYZ', set_at: '2026-12-17T10:00:00Z', rejected: false } }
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
  const seen = await screen.findByTestId('garmin-activity')
  expect(seen).toHaveTextContent('3 activities since 20 Nov 2026: running ×2, lap swimming ×1')
  expect(seen).toHaveTextContent('9,000 steps a day')
})

it('says when Garmin refused the saved key', async () => {
  mockFetch({
    'GET /api/me': { body: userFixture({ garmin: { connected: true, last4: 'WXYZ', set_at: null, rejected: true } }) },
  })
  renderApp('/profile', { token: 't' })
  expect(await screen.findByRole('alert')).toHaveTextContent('Garmin refused this key')
  expect(screen.queryByTestId('garmin-activity')).not.toBeInTheDocument()
})

it('reloads the profile when Garmin refuses the key on reading', async () => {
  let rejected = false
  let activityCalls = 0
  mockFetch({
    'GET /api/me': () => ({
      body: userFixture({ garmin: { connected: true, last4: 'WXYZ', set_at: null, rejected } }),
    }),
    'GET /api/me/garmin/activity': () => {
      activityCalls++
      rejected = true
      return { status: 409, body: { error: { code: 'garmin_rejected', message: 'refused' } } }
    },
  })
  renderApp('/profile', { token: 't' })
  expect(await screen.findByText(/Garmin refused this key/)).toBeInTheDocument()
  expect(screen.queryByTestId('garmin-activity')).not.toBeInTheDocument()
  expect(activityCalls).toBe(1)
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
  await userEvent.selectOptions(screen.getByLabelText('Gender'), 'female')
  await userEvent.click(screen.getByRole('button', { name: 'Only me' }))
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByText('Saved.')).toBeInTheDocument()
  const patch = fetch.mock.calls.find(([, init]) => init?.method === 'PATCH')
  expect(JSON.parse(String(patch?.[1]?.body))).toMatchObject({
    age: 34,
    height_cm: 168,
    weight_kg: null,
    sex: 'female',
    goal_visibility: 'me',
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

it('opens How it works with the video from the Profile', async () => {
  mockFetch({ 'GET /api/me': { body: userFixture() } })
  renderApp('/profile', { token: 't' })
  await userEvent.click(await screen.findByRole('link', { name: 'How it works' }))
  expect(await screen.findByLabelText('How TRANSFORMATOR works')).toHaveAttribute(
    'src',
    expect.stringMatching(/^\/how-it-works\.mp4/),
  )
  // The Profile tab stays lit.
  expect(screen.getByTestId('tab-marker')).toHaveStyle({ transform: 'translateX(300%)' })
})

it('shows my rank and the way to the next one', async () => {
  mockFetch({
    'GET /api/me': { body: userFixture({ id: 'u1' }) },
    'GET /api/rating': {
      body: {
        participants: [
          {
            id: 'u2',
            display_name: 'Bob',
            avatar_url: '',
            rank: 1,
            points: 350,
            completed: 9,
            active: 0,
          },
          {
            id: 'u1',
            display_name: 'Ann',
            avatar_url: '',
            rank: 2,
            points: 130,
            completed: 3,
            active: 0,
          },
        ],
      },
    },
  })
  renderApp('/profile', { token: 't' })
  const rank = await screen.findByRole('region', { name: 'My rank' })
  expect(within(rank).getByText('Cool Guy')).toHaveTextContent('Rank Cool Guy')
  expect(rank).toHaveTextContent('70 pts to Pro')
  expect(within(rank).getByRole('progressbar', { name: 'Progress to Pro' })).toHaveAttribute('aria-valuenow', '30')
})

it('starts as a Newbie with no points in the Rating', async () => {
  mockFetch({
    'GET /api/me': { body: userFixture({ id: 'u9' }) },
    'GET /api/rating': { body: { participants: [] } },
  })
  renderApp('/profile', { token: 't' })
  const rank = await screen.findByRole('region', { name: 'My rank' })
  expect(within(rank).getByText('Newbie')).toHaveTextContent('Rank Newbie')
  expect(rank).toHaveTextContent('100 pts to Cool Guy')
})

it('changes the language of the whole screen and keeps what is typed', async () => {
  mockFetch({ 'GET /api/me': { body: userFixture() } })
  renderApp('/profile', { token: 't' })
  await userEvent.type(await screen.findByLabelText('City'), 'Kyiv')
  await userEvent.type(screen.getByLabelText('Personal API key'), 'half a key')
  act(() => showToast({ text: 'Chat moved to Recently deleted', action: { label: 'Undo', run: () => {} } }))
  await userEvent.click(screen.getByRole('button', { name: 'Русский' }))

  expect(screen.getByLabelText('Город')).toHaveValue('Kyiv')
  expect(screen.getByLabelText('Личный API-ключ')).toHaveValue('half a key')
  expect(screen.getByRole('button', { name: 'Вернуть' })).toBeInTheDocument()
  act(dismissToast)
  // The layout around the screen follows: its tab bar and the title.
  expect(screen.getByRole('link', { name: /Мои цели/ })).toBeInTheDocument()
  expect(screen.getByRole('heading', { level: 1, name: 'Профиль' })).toBeInTheDocument()
  expect(screen.queryByText(/^(Save|Language|Friends|Sign out|My Goals|Upload photo)$/)).not.toBeInTheDocument()
})
