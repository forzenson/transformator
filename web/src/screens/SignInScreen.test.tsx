import { act, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { setLang } from '../lib/i18n'
import { mockFetch } from '../test/fetch'
import { userFixture } from '../test/fixtures'
import { renderApp } from '../test/renderApp'

it('offers Google and hides dev sign-in when the server turns it off', async () => {
  mockFetch({
    'GET /api/config': { body: { google_client_id: 'cid.apps.googleusercontent.com', dev_login_enabled: false } },
  })
  renderApp('/sign-in')
  expect(await screen.findByTestId('google-button')).toBeInTheDocument()
  expect(screen.queryByLabelText('Your name')).not.toBeInTheDocument()
})

it('signs in with the dev form when Google is not configured', async () => {
  mockFetch({
    'GET /api/config': { body: { google_client_id: '', dev_login_enabled: true } },
    'POST /api/auth/dev-login': { body: { token: 't', user: userFixture() } },
    'GET /api/conversations': { body: { conversations: [] } },
  })
  renderApp('/sign-in')
  expect(screen.queryByTestId('google-button')).not.toBeInTheDocument()
  await userEvent.type(await screen.findByLabelText('Your name'), 'Ann')
  await userEvent.click(screen.getByRole('button', { name: 'Continue' }))
  expect(await screen.findByRole('navigation', { name: 'Main' })).toBeInTheDocument()
})

it('signs in with the credential Google hands back', async () => {
  // Stand in for Google's script: the button "click" returns a credential.
  let callback: ((r: { credential: string }) => void) | undefined
  window.google = {
    accounts: {
      id: {
        initialize: (o) => {
          callback = o.callback
        },
        renderButton: (el, o) => {
          el.append(`Google in ${o.locale}`)
        },
      },
    },
  }
  const fetch = mockFetch({
    'GET /api/config': { body: { google_client_id: 'cid', dev_login_enabled: false } },
    'POST /api/auth/google': { body: { token: 't', user: userFixture() } },
    'GET /api/conversations': { body: { conversations: [] } },
  })
  renderApp('/sign-in')
  await screen.findByTestId('google-button')
  await vi.waitFor(() => expect(callback).toBeDefined())
  // The button follows the language, and there is still one.
  await userEvent.click(screen.getByRole('button', { name: 'Українська' }))
  await vi.waitFor(() => expect(screen.getByTestId('google-button').textContent).toBe('Google in uk'))
  act(() => setLang('en'))
  act(() => callback!({ credential: 'id-token' }))
  expect(await screen.findByRole('navigation', { name: 'Main' })).toBeInTheDocument()
  const post = fetch.mock.calls.find(([url]) => String(url).endsWith('/api/auth/google'))
  expect(JSON.parse(String(post?.[1]?.body))).toEqual({ credential: 'id-token' })
  delete window.google
})

it('creates an account with an email and any password, or signs in with one', async () => {
  const fetch = mockFetch({
    'GET /api/config': { body: { google_client_id: 'cid', dev_login_enabled: false } },
    'POST /api/auth/register': { body: { token: 't', user: userFixture() } },
    'GET /api/conversations': { body: { conversations: [] } },
  })
  renderApp('/sign-in')
  await userEvent.click(await screen.findByRole('button', { name: 'New here? Create an account' }))
  await userEvent.type(screen.getByLabelText('Name'), 'Ann')
  await userEvent.type(screen.getByLabelText('Email'), ' ann@example.com ')
  await userEvent.type(screen.getByLabelText('Password'), '1')
  await userEvent.click(screen.getByRole('button', { name: 'Create account' }))
  expect(await screen.findByRole('navigation', { name: 'Main' })).toBeInTheDocument()
  const post = fetch.mock.calls.find(([url]) => String(url).endsWith('/api/auth/register'))
  expect(JSON.parse(String(post?.[1]?.body))).toEqual({ email: 'ann@example.com', password: '1', display_name: 'Ann' })
})

it('shows why an email sign-in failed', async () => {
  mockFetch({
    'GET /api/config': { body: { google_client_id: '', dev_login_enabled: false } },
    'POST /api/auth/login': {
      status: 401,
      body: { error: { code: 'unauthenticated', message: 'wrong email or password' } },
    },
  })
  renderApp('/sign-in')
  await userEvent.type(await screen.findByLabelText('Email'), 'ann@example.com')
  await userEvent.type(screen.getByLabelText('Password'), 'x')
  await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
  expect(await screen.findByText('wrong email or password')).toBeInTheDocument()
  expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument()
})

it('stops a password over 72 bytes before sending it', async () => {
  mockFetch({ 'GET /api/config': { body: { google_client_id: '', dev_login_enabled: false } } })
  renderApp('/sign-in')
  await userEvent.type(await screen.findByLabelText('Email'), 'ann@example.com')
  await userEvent.type(screen.getByLabelText('Password'), 'я'.repeat(37))
  expect(screen.getByRole('button', { name: 'Sign in' })).toBeDisabled()
})

it('shows a new account how the app works once, then goes where it was heading', async () => {
  let created = true
  mockFetch({
    'GET /api/config': { body: { google_client_id: '', dev_login_enabled: true } },
    'POST /api/auth/dev-login': () => ({ body: { token: 't', user: userFixture(), new_user: created } }),
    'GET /api/goals': { body: { goals: [] } },
    'GET /api/categories': { body: { categories: [] } },
  })
  const signIn = async () => {
    const app = renderApp('/sign-in?from=%2Fgoals')
    await userEvent.type(await screen.findByLabelText('Your name'), 'Ann')
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }))
    return app
  }
  const first = await signIn()
  expect(await screen.findByLabelText('How TRANSFORMATOR works')).toHaveAttribute('autoplay')
  await userEvent.click(screen.getByRole('link', { name: 'Skip' }))
  expect(await screen.findByRole('heading', { name: 'My Goals' })).toBeInTheDocument()
  first.unmount()
  localStorage.clear()

  created = false
  await signIn()
  expect(await screen.findByRole('heading', { name: 'My Goals' })).toBeInTheDocument()
  expect(screen.queryByLabelText('How TRANSFORMATOR works')).not.toBeInTheDocument()
})
