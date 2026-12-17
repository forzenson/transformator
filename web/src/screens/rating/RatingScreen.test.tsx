import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it } from 'vitest'
import { mockFetch } from '../../test/fetch'
import { userFixture } from '../../test/fixtures'
import { renderApp } from '../../test/renderApp'

it('ranks participants and opens a card with their achievements', async () => {
  mockFetch({
    'GET /api/me': { body: userFixture({ id: 'u2', display_name: 'Bob' }) },
    'GET /api/rating': {
      body: {
        participants: [
          { id: 'u1', display_name: 'Ann', avatar_url: '', rank: 1, points: 80, completed: 2, active: 1 },
          { id: 'u2', display_name: 'Bob', avatar_url: '', rank: 2, points: 30, completed: 1, active: 0 },
        ],
      },
    },
    'GET /api/rating/u1': {
      body: {
        participant: { id: 'u1', display_name: 'Ann', avatar_url: '', rank: 1, points: 80, completed: 2, active: 1 },
        achievements: [
          { id: 'g1', title: 'Read 3 books', category: 'Learning', points: 30, completed_at: '2026-12-10T10:00:00Z' },
          { id: 'g2', title: 'Run a 10k', category: 'Health', points: 50, completed_at: '2026-12-01T10:00:00Z' },
        ],
      },
    },
  })

  renderApp('/rating', { token: 't' })
  const rows = await screen.findAllByRole('listitem')
  expect(rows).toHaveLength(2)
  expect(within(rows[0]!).getByText('Ann')).toBeInTheDocument()
  expect(within(rows[0]!).getByLabelText('Place 1')).toBeInTheDocument()
  expect(await within(rows[1]!).findByText('(you)')).toBeInTheDocument()

  await userEvent.click(within(rows[0]!).getByRole('link'))
  expect(await screen.findByText('🏅 Read 3 books')).toBeInTheDocument()
  expect(screen.getByText('🏅 Run a 10k')).toBeInTheDocument()
  expect(screen.getByRole('navigation', { name: 'Main' })).toHaveTextContent('Rating')
  expect(screen.getByRole('navigation', { name: 'Main' })).not.toHaveTextContent('Folders')
})
