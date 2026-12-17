import { act, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { mockFetch } from '../test/fetch'
import { userFixture } from '../test/fixtures'
import { renderApp } from '../test/renderApp'

it('offers Google and hides dev sign-in when the server turns it off', async () => {
  mockFetch({ 'GET /api/config': { body: { google_client_id: 'cid.apps.googleusercontent.com', dev_login_enabled: false } } })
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
        renderButton: () => {},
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
  act(() => callback!({ credential: 'id-token' }))
  expect(await screen.findByRole('navigation', { name: 'Main' })).toBeInTheDocument()
  const post = fetch.mock.calls.find(([url]) => String(url).endsWith('/api/auth/google'))
  expect(JSON.parse(String(post?.[1]?.body))).toEqual({ credential: 'id-token' })
  delete window.google
})
