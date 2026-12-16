import { screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { mockFetch } from '../../test/fetch'
import { goal } from '../../test/fixtures'
import { renderApp } from '../../test/renderApp'

it('says the link no longer works when the share was revoked', async () => {
  mockFetch({
    'GET /api/public/shares/gone': {
      status: 404,
      body: { error: { code: 'not_found', message: 'this link was revoked or never existed' } },
    },
  })
  renderApp('/s/gone')
  expect(await screen.findByText('This link no longer works')).toBeInTheDocument()
  expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument()
})

it('shows a shared folder read-only, without signing in', async () => {
  mockFetch({
    'GET /api/public/shares/ok': {
      body: {
        kind: 'folder',
        owner: 'Alex',
        folder: { id: 'f1', name: 'Health', goal_count: 1, created_at: '2026-12-16T10:00:00Z' },
        goals: [goal()],
      },
    },
  })
  renderApp('/s/ok')
  expect(await screen.findByText('Alex')).toBeInTheDocument()
  expect(screen.getByText(/Health/)).toBeInTheDocument()
  expect(screen.getByText('Run a 10k').closest('a')).toBeNull()
})
