import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it } from 'vitest'
import type { Goal } from '../../api/types'
import { mockFetch } from '../../test/fetch'
import { goal, userFixture } from '../../test/fixtures'
import { renderApp } from '../../test/renderApp'

const bob = { id: 'u2', display_name: 'Bob', avatar_url: '' }
const subject = {
  id: 'g1',
  title: 'Run a 10k',
  category: 'Sport',
  visibility: 'everyone',
  points: 25,
  points_each: 38,
  target_date: null,
}

it('answers a request to do a goal together', async () => {
  let requests: unknown[] = [
    { id: 'q2', kind: 'invite', incoming: false, person: bob, goal: { ...subject, id: 'g2', title: 'Swim' } },
    { id: 'q1', kind: 'ask', incoming: true, person: bob, goal: subject },
  ]
  let mine: Goal[] = []
  const shared = goal({ partner: bob, points: 25, points_each: 38 })
  mockFetch({
    'GET /api/goals': () => ({ body: { goals: mine } }),
    'GET /api/categories': { body: { categories: [] } },
    'GET /api/goal-requests': () => ({ body: { requests } }),
    'POST /api/goal-requests/q1/accept': () => {
      requests = requests.slice(0, 1)
      mine = [shared]
      return { body: shared }
    },
  })
  renderApp('/goals', { token: 't' })
  const list = await screen.findByRole('list', { name: 'Requests to do a goal together' })
  const [first, second] = within(list).getAllByRole('listitem')
  // The one to answer comes first; the user's own can only be taken back.
  expect(first).toHaveTextContent('Bob wants to do your goal together')
  expect(first).toHaveTextContent('38 pts each, not 25')
  expect(within(second!).getAllByRole('button')).toHaveLength(1)
  expect(screen.getByRole('link', { name: /My Goals.*1 to answer/ })).toBeInTheDocument()

  await userEvent.click(within(first!).getByRole('button', { name: 'Do it together' }))
  expect(await screen.findByText('With Bob')).toBeInTheDocument()
  expect(screen.queryByText('Bob wants to do your goal together')).not.toBeInTheDocument()
})

it('asks to join someone’s goal from the Rating', async () => {
  let join = 'open'
  const card = () => ({
    participant: { ...bob, rank: 1, points: 0, completed: 0, active: 1 },
    achievements: [
      {
        ...subject,
        status: 'active',
        completed_at: null,
        reactions: { up: 0, poop: 0, mine: '' },
        proof: null,
        partner: null,
        join,
      },
    ],
  })
  mockFetch({
    'GET /api/me': { body: userFixture() },
    'GET /api/rating/u2': () => ({ body: card() }),
    'GET /api/goal-requests': { body: { requests: [] } },
    'POST /api/goals/g1/join': () => {
      join = 'asked'
      return { status: 204 }
    },
  })
  renderApp('/rating/u2', { token: 't' })
  await userEvent.click(await screen.findByRole('button', { name: 'Do “Run a 10k” together' }))
  expect(await screen.findByText(/You asked to do it together/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Do “Run a 10k” together' })).not.toBeInTheDocument()
})
