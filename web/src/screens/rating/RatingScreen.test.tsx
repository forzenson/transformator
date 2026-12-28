import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it } from 'vitest'
import { mockFetch } from '../../test/fetch'
import { userFixture } from '../../test/fixtures'
import { renderApp } from '../../test/renderApp'

const none = { up: 0, poop: 0, mine: '' as const }

it('ranks participants and opens a card with their achievements', async () => {
  mockFetch({
    'GET /api/me': { body: userFixture({ id: 'u2', display_name: 'Bob' }) },
    'GET /api/rating': {
      body: {
        participants: [
          {
            id: 'u1',
            display_name: 'Ann',
            avatar_url: '',
            rank: 1,
            points: 80,
            completed: 2,
            active: 1,
          },
          {
            id: 'u2',
            display_name: 'Bob',
            avatar_url: '',
            rank: 2,
            points: 30,
            completed: 1,
            active: 0,
          },
        ],
      },
    },
    'GET /api/rating/u1': {
      body: {
        participant: {
          id: 'u1',
          display_name: 'Ann',
          avatar_url: '',
          rank: 1,
          points: 80,
          completed: 2,
          active: 1,
        },
        achievements: [
          {
            id: 'g1',
            title: 'Read 3 books',
            category: 'Learning',
            visibility: 'everyone',
            bonus: false,
            points: 30,
            status: 'done',
            target_date: null,
            completed_at: '2026-12-10T10:00:00Z',
            reactions: none,
            proof: null,
          },
          {
            id: 'g2',
            title: 'Run a 10k',
            category: 'Health',
            visibility: 'everyone',
            bonus: false,
            points: 50,
            status: 'active',
            target_date: '2027-03-01',
            completed_at: null,
            reactions: none,
            proof: null,
          },
        ],
      },
    },
  })

  renderApp('/rating', { token: 't' })
  const rows = await screen.findAllByRole('listitem')
  expect(rows).toHaveLength(2)
  expect(within(rows[0]!).getByText('Ann')).toBeInTheDocument()
  expect(within(rows[0]!).getByText('Place 1')).toBeInTheDocument()
  expect(within(rows[0]!).getByText('Newbie')).toHaveTextContent('Rank Newbie')
  expect(await within(rows[1]!).findByText('(you)')).toBeInTheDocument()

  await userEvent.click(within(rows[0]!).getByRole('link'))
  const done = await screen.findByRole('region', { name: '1 achievement' })
  expect(screen.getByRole('progressbar', { name: 'Progress to Cool Guy' })).toHaveAttribute('aria-valuenow', '80')
  expect(screen.getByText('20 pts to Cool Guy')).toBeInTheDocument()
  expect(within(done).getByText('Read 3 books')).toBeInTheDocument()
  const inProgress = screen.getByRole('region', { name: 'In progress' })
  expect(within(inProgress).getByText('Run a 10k')).toBeInTheDocument()
  expect(within(inProgress).getByText('In progress, by 1 Mar 2027')).toBeInTheDocument()
  expect(screen.getByRole('navigation', { name: 'Main' })).toHaveTextContent('Rating')
  expect(screen.getByRole('navigation', { name: 'Main' })).not.toHaveTextContent('Folders')
})

it('says so when a participant hides all their goals', async () => {
  const ann = {
    id: 'u1',
    display_name: 'Ann',
    avatar_url: '',
    rank: 1,
    points: 80,
    completed: 2,
    active: 1,
  }
  mockFetch({
    'GET /api/me': { body: userFixture({ id: 'u2', display_name: 'Bob' }) },
    'GET /api/rating/u1': { body: { participant: ann, achievements: [] } },
  })

  renderApp('/rating/u1', { token: 't' })
  expect(await screen.findByText('Goals are hidden')).toBeInTheDocument()
  expect(screen.getByText('80')).toBeInTheDocument()
})

it('counts the goals a participant hides, next to those they show', async () => {
  const ann = { id: 'u1', display_name: 'Ann', avatar_url: '', rank: 1, points: 80, completed: 2, active: 1 }
  const shown = {
    id: 'g1',
    title: 'Run',
    category: '',
    points: 40,
    bonus: false,
    visibility: 'everyone',
    status: 'active',
    target_date: null,
    completed_at: null,
    reactions: { up: 0, poop: 0, mine: '' },
    proof: null,
    partner: null,
    join: '',
  }
  mockFetch({
    'GET /api/me': { body: userFixture({ id: 'u2' }) },
    'GET /api/rating/u1': { body: { participant: ann, relation: 'none', achievements: [shown] } },
  })
  renderApp('/rating/u1', { token: 't' })
  expect(await screen.findByText(/^2 more goals/)).toBeInTheDocument()
  expect(screen.queryByText('No achievements yet')).not.toBeInTheDocument()
})

it("gives, switches and takes back a reaction on someone else's achievement", async () => {
  const ann = {
    id: 'u1',
    display_name: 'Ann',
    avatar_url: '',
    rank: 1,
    points: 30,
    completed: 1,
    active: 0,
  }
  let reactions = { up: 2, poop: 0, mine: '' as '' | 'up' | 'poop' }
  const sent: unknown[] = []
  mockFetch({
    'GET /api/me': { body: userFixture({ id: 'u2', display_name: 'Bob' }) },
    'GET /api/rating/u1': () => ({
      body: {
        participant: ann,
        achievements: [
          {
            id: 'g1',
            title: 'Read 3 books',
            category: '',
            visibility: 'everyone',
            bonus: false,
            points: 30,
            status: 'active',
            target_date: null,
            completed_at: null,
            reactions,
            proof: null,
          },
        ],
      },
    }),
    'PUT /api/achievements/g1/reaction': (body) => {
      sent.push(body)
      const kind = (body as { kind: '' | 'up' | 'poop' }).kind
      const base = { up: 2, poop: 0 }
      reactions = { up: base.up + (kind === 'up' ? 1 : 0), poop: base.poop + (kind === 'poop' ? 1 : 0), mine: kind }
      return { body: reactions }
    },
  })

  renderApp('/rating/u1', { token: 't' })
  await userEvent.click(await screen.findByRole('button', { name: 'Big up: 2' }))
  expect(await screen.findByRole('button', { name: 'Big up: 3' })).toHaveAttribute('aria-pressed', 'true')
  await userEvent.click(screen.getByRole('button', { name: 'Poop: 0' }))
  expect(await screen.findByRole('button', { name: 'Poop: 1' })).toHaveAttribute('aria-pressed', 'true')
  await userEvent.click(screen.getByRole('button', { name: 'Poop: 1' }))
  expect(await screen.findByRole('button', { name: 'Poop: 0' })).toHaveAttribute('aria-pressed', 'false')
  expect(sent).toEqual([{ kind: 'up' }, { kind: 'poop' }, { kind: '' }])
})

it('shows reaction counts on your own achievements without buttons', async () => {
  const me = {
    id: 'u1',
    display_name: 'Ann',
    avatar_url: '',
    rank: 1,
    points: 30,
    completed: 1,
    active: 0,
  }
  const fetch = mockFetch({
    'GET /api/me': { body: userFixture({ id: 'u1' }) },
    'GET /api/rating/u1': {
      body: {
        participant: me,
        achievements: [
          {
            id: 'g1',
            title: 'Read',
            category: '',
            visibility: 'everyone',
            bonus: false,
            points: 30,
            status: 'done',
            target_date: null,
            completed_at: null,
            reactions: { up: 4, poop: 1, mine: '' },
            proof: null,
          },
        ],
      },
    },
  })

  renderApp('/rating/u1', { token: 't' })
  expect(await screen.findByLabelText('Big up: 4')).toBeInTheDocument()
  // Only once /api/me says who is looking do others get buttons.
  await waitFor(() => expect(fetch.mock.calls.some(([url]) => String(url) === '/api/me')).toBe(true))
  await act(async () => {})
  expect(screen.getByLabelText('Poop: 1')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Big up/ })).not.toBeInTheDocument()
})
