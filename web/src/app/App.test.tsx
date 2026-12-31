import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it } from 'vitest'
import { request } from '../api/client'
import { setLang } from '../lib/i18n'
import { mockFetch } from '../test/fetch'
import { App } from './App'

afterEach(() => setLang('en'))

it('changes the language of the page at once, remembers it and tells the server', async () => {
  const api = mockFetch({ 'GET /api/config': { body: { dev_login_enabled: false, google_client_id: '' } } })
  render(<App />)
  await screen.findByRole('button', { name: 'Sign in' })
  await userEvent.click(screen.getByRole('button', { name: 'Українська' }))

  expect(await screen.findByRole('button', { name: 'Увійти' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Sign in' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Українська' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('button', { name: 'Українська' })).toHaveFocus()
  expect(document.documentElement.lang).toBe('uk')
  expect(localStorage.getItem('transformator.lang')).toBe('uk')

  await request('/api/config', { auth: false })
  expect(new Headers(api.mock.lastCall?.[1]?.headers).get('Accept-Language')).toBe('uk')
})
