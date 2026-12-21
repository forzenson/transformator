import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it } from 'vitest'
import { mockFetch } from '../../test/fetch'
import { goal } from '../../test/fixtures'
import { renderApp } from '../../test/renderApp'

it('filters by status and by category in separate rows, with the standard categories', async () => {
  mockFetch({
    'GET /api/goals': {
      body: {
        goals: [
          goal({ id: 'g1', title: 'Paint the kitchen', category: 'Household' }),
          goal({ id: 'g2', title: 'Run 5k', category: 'Sport' }),
          goal({ id: 'g3', title: 'Learn chess', category: 'Chess' }),
        ],
      },
    },
    'GET /api/categories': { body: { categories: ['Chess', 'Sport', 'Household'] } },
  })

  renderApp('/goals', { token: 't' })
  const statuses = await screen.findByRole('group', { name: 'Filter by status' })
  const cats = screen.getByRole('group', { name: 'Filter by category' })
  expect(
    within(statuses)
      .getAllByRole('button')
      .map((b) => b.textContent),
  ).toEqual(['Active', 'Done', 'Abandoned', 'All'])
  for (const c of ['Household', 'Career', 'Chess']) {
    expect(await within(cats).findByRole('button', { name: c })).toBeInTheDocument()
  }
  await screen.findByText('Run 5k')

  await userEvent.click(within(cats).getByRole('button', { name: 'Household' }))
  expect(screen.getByText('Paint the kitchen')).toBeInTheDocument()
  expect(screen.queryByText('Run 5k')).not.toBeInTheDocument()
})

it('names the tabs Coach, My Goals, Rating and Profile', async () => {
  mockFetch({ 'GET /api/goals': { body: { goals: [] } }, 'GET /api/categories': { body: { categories: [] } } })
  renderApp('/goals', { token: 't' })
  const nav = await screen.findByRole('navigation', { name: 'Main' })
  expect(
    within(nav)
      .getAllByRole('link')
      .map((l) => l.textContent?.replace(/\W*$/, '').trim()),
  ).toEqual([
    expect.stringContaining('Coach'),
    expect.stringContaining('My Goals'),
    expect.stringContaining('Rating'),
    expect.stringContaining('Profile'),
  ])
})

it('filters goals with and without points, and shows step progress on cards', async () => {
  mockFetch({
    'GET /api/goals': {
      body: {
        goals: [
          goal({ id: 'g1', title: 'Run 10k', points: 40, steps: ['a', 'b', 'c'], steps_done: [true, false, true] }),
          goal({ id: 'g2', title: 'Tidy the garage', points: 0 }),
        ],
      },
    },
    'GET /api/categories': { body: { categories: [] } },
  })
  renderApp('/goals', { token: 't' })
  const pts = await screen.findByRole('group', { name: 'Filter by points' })
  expect(await screen.findByText('2/3 steps')).toBeInTheDocument()
  expect(screen.getByText('Tidy the garage')).toBeInTheDocument()

  await userEvent.click(within(pts).getByRole('button', { name: 'With points' }))
  expect(screen.getByText('Run 10k')).toBeInTheDocument()
  expect(screen.queryByText('Tidy the garage')).not.toBeInTheDocument()

  await userEvent.click(within(pts).getByRole('button', { name: 'Without points' }))
  expect(screen.getByText('Tidy the garage')).toBeInTheDocument()
  expect(screen.queryByText('Run 10k')).not.toBeInTheDocument()
})

it('keeps the points filter in the URL with the other filters', async () => {
  mockFetch({
    'GET /api/goals': {
      body: {
        goals: [
          goal({ id: 'g1', title: 'Run 10k', points: 40, category: 'Sport' }),
          goal({ id: 'g2', title: 'Stretch', points: 0, category: 'Sport' }),
          goal({ id: 'g3', title: 'Old walk', points: 0, category: 'Sport', status: 'done' }),
        ],
      },
    },
    'GET /api/categories': { body: { categories: ['Sport'] } },
  })
  renderApp('/goals?points=without&category=Sport', { token: 't' })
  expect(await screen.findByText('Stretch')).toBeInTheDocument()
  expect(screen.queryByText('Run 10k')).not.toBeInTheDocument()
  await userEvent.click(
    within(screen.getByRole('group', { name: 'Filter by status' })).getByRole('button', { name: 'All' }),
  )
  expect(screen.getByText('Old walk')).toBeInTheDocument()
  expect(screen.getByText('Stretch')).toBeInTheDocument()
  expect(screen.queryByText('Run 10k')).not.toBeInTheDocument()
})
