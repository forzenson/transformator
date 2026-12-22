import { act, fireEvent, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it } from 'vitest'
import type { Goal } from '../../api/types'
import { mockFetch } from '../../test/fetch'
import { goal } from '../../test/fixtures'
import { renderApp } from '../../test/renderApp'

const serve = (goals: Goal[], categories: string[] = []) =>
  mockFetch({ 'GET /api/goals': { body: { goals } }, 'GET /api/categories': { body: { categories } } })

const three = [
  goal({ id: 'g1', title: 'Paint the kitchen', category: 'Household', points: 0 }),
  goal({ id: 'g2', title: 'Run 5k', category: 'Sport', points: 40 }),
  goal({ id: 'g3', title: 'Learn chess', category: 'Chess', points: 20, status: 'done' }),
]

const openFilters = async () => {
  await userEvent.click(await screen.findByRole('button', { name: /^Filters/ }))
  const sheet = within(screen.getByRole('dialog', { name: 'Filters' }))
  return {
    ...sheet,
    pick: (group: string, name: string) =>
      userEvent.click(within(sheet.getByRole('group', { name: group })).getByRole('button', { name })),
  }
}
const titles = () => screen.queryAllByRole('article').map((a) => within(a).getByRole('heading').textContent)

it('shows active goals by default and applies the sheet only on Show goals', async () => {
  serve(three, ['Chess'])
  const { router } = renderApp('/goals', { token: 't' })
  await screen.findByText('Run 5k')
  expect(titles()).toEqual(['Paint the kitchen', 'Run 5k'])

  let sheet = await openFilters()
  expect(within(sheet.getByRole('group', { name: 'Category' })).getByRole('button', { name: 'Chess' })).toBeVisible()
  await sheet.pick('Status', 'All')
  await userEvent.click(sheet.getByRole('button', { name: 'Close' }))
  expect(titles()).toEqual(['Paint the kitchen', 'Run 5k'])

  // The choice that was not applied is forgotten.
  sheet = await openFilters()
  expect(sheet.getByRole('button', { name: 'Active' })).toHaveAttribute('aria-pressed', 'true')
  await sheet.pick('Status', 'All')
  await sheet.pick('Category', 'Sport')
  await sheet.pick('Category', 'Chess')
  await userEvent.click(sheet.getByRole('button', { name: 'Show goals' }))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(titles()).toEqual(['Run 5k', 'Learn chess'])
  expect(router.state.location.search).toBe('?status=all&category=Sport&category=Chess')
})

it('counts the applied filters and removes them one by one', async () => {
  serve(three)
  renderApp('/goals?status=all&points=with&category=Sport', { token: 't' })
  await screen.findByText('Run 5k')
  expect(titles()).toEqual(['Run 5k'])
  expect(screen.getByRole('button', { name: 'Filters, 3 applied' })).toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'Remove filter Sport' }))
  expect(titles()).toEqual(['Run 5k', 'Learn chess'])
  await userEvent.click(screen.getByRole('button', { name: 'Remove filter With points' }))
  expect(titles()).toHaveLength(3)
  await userEvent.click(screen.getByRole('button', { name: 'Remove filter All statuses' }))
  expect(titles()).toEqual(['Paint the kitchen', 'Run 5k'])
  expect(screen.getByRole('button', { name: 'Filters' })).toBeInTheDocument()
  expect(screen.queryByRole('list', { name: 'Applied filters' })).not.toBeInTheDocument()
})

it('offers to reset filters that match nothing', async () => {
  serve(three)
  renderApp('/goals?points=without&category=Sport', { token: 't' })
  await userEvent.click(await screen.findByRole('button', { name: 'Reset filters' }))
  expect(titles()).toEqual(['Paint the kitchen', 'Run 5k'])
})

it('resets the choices in the sheet to the defaults', async () => {
  serve(three)
  renderApp('/goals?status=done&points=with&category=Chess', { token: 't' })
  const sheet = await openFilters()
  await userEvent.click(sheet.getByRole('button', { name: 'Reset' }))
  for (const name of ['Active', 'Any', 'Every category']) {
    expect(sheet.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true')
  }
  await userEvent.click(sheet.getByRole('button', { name: 'Show goals' }))
  expect(titles()).toEqual(['Paint the kitchen', 'Run 5k'])
})

it('expands the only goal into tiles, leaving out what it does not have', async () => {
  serve([goal({ points: 40, target_date: '2027-01-17', steps: ['a', 'b', 'c'], steps_done: [true, false, true] })])
  const { unmount } = renderApp('/goals', { token: 't' })
  expect(await screen.findByRole('region', { name: 'Points' })).toHaveTextContent('40')
  expect(screen.getByRole('region', { name: 'Target' })).toHaveTextContent('17 Jan')
  expect(screen.getByRole('region', { name: 'Target' })).toHaveTextContent('2027')
  expect(screen.getByRole('img', { name: '2 of 3 steps done' })).toBeInTheDocument()
  expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
  unmount()

  serve([
    goal({
      points: 0,
      target_date: null,
      steps: ['a', 'b', 'c', 'd', 'e'],
      steps_done: [true, false, false, false, false],
    }),
  ])
  renderApp('/goals', { token: 't' })
  expect(await screen.findByRole('progressbar', { name: 'Steps done' })).toHaveAttribute('aria-valuenow', '1')
  expect(screen.queryByRole('region', { name: 'Points' })).not.toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Target' })).not.toBeInTheDocument()
})

it('keeps focus in the sheet and gives it back when it closes', async () => {
  serve(three)
  renderApp('/goals', { token: 't' })
  const sheet = await openFilters()
  expect(screen.getByRole('dialog')).toHaveFocus()
  await userEvent.tab({ shift: true })
  expect(sheet.getByRole('button', { name: 'Show goals' })).toHaveFocus()
  await userEvent.tab()
  expect(sheet.getByRole('button', { name: 'Close' })).toHaveFocus()
  await userEvent.keyboard('{Escape}')
  expect(screen.getByRole('button', { name: 'Filters' })).toHaveFocus()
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

it('shows how far a goal is and what it is worth on its card', async () => {
  serve([
    goal({ id: 'g1', title: 'Run 5k', points: 40, steps: ['A', 'B', 'C'], steps_done: [true, true, false] }),
    goal({ id: 'g2', title: 'Paint', points: 0, steps: [], steps_done: [] }),
  ])
  renderApp('/goals', { token: 't' })
  const card = within((await screen.findByText('Run 5k')).closest('article')!)
  expect(card.getByRole('img', { name: '2 of 3 steps done' })).toBeInTheDocument()
  expect(card.getByText('40 pts')).toBeInTheDocument()
  const plain = within(screen.getByText('Paint').closest('article')!)
  expect(plain.queryByRole('img')).not.toBeInTheDocument()
  expect(plain.queryByText(/pts/)).not.toBeInTheDocument()
})

it('opens each screen at its top and returns to the same place on back', async () => {
  serve([goal({ id: 'g1', title: 'Run 5k' }), goal({ id: 'g2', title: 'Paint' })])
  const { router } = renderApp('/goals', { token: 't' })
  await screen.findByText('Run 5k')
  const main = screen.getByRole('main')
  main.scrollTop = 500
  fireEvent.scroll(main)
  await act(() => router.navigate('/goals?status=all'))
  expect(main.scrollTop).toBe(500)
  // The filter changed without a scroll after it: the place is still known.
  await act(() => router.navigate('/profile'))
  expect(main.scrollTop).toBe(0)
  await act(() => router.navigate(-1))
  expect(main.scrollTop).toBe(500)
})

it('opens a new chat with the coach from Add goal, or says why it cannot', async () => {
  const goals = { 'GET /api/goals': { body: { goals: [] } }, 'GET /api/categories': { body: { categories: [] } } }
  mockFetch({ ...goals, 'POST /api/conversations': { status: 500, body: { error: { code: 'x', message: 'down' } } } })
  const { router } = renderApp('/goals', { token: 't' })
  await userEvent.click(await screen.findByRole('button', { name: /Add goal/ }))
  expect(await screen.findByRole('alert')).toHaveTextContent('down')

  mockFetch({
    ...goals,
    'POST /api/conversations': { body: { id: 'c9', title: '', created_at: '2026-12-22T10:00:00Z' } },
    'GET /api/conversations/c9/messages': { body: { messages: [] } },
  })
  await userEvent.click(screen.getByRole('button', { name: /Add goal/ }))
  expect(await screen.findByLabelText('Message')).toBeInTheDocument()
  expect(router.state.location.pathname).toBe('/chat/c9')
})

it('gives the focus back to the filter icon', async () => {
  serve(three)
  renderApp('/goals', { token: 't' })
  const icon = await screen.findByRole('button', { name: 'Filters' })
  await userEvent.click(icon)
  expect(screen.getByRole('dialog', { name: 'Filters' })).toBeInTheDocument()
  await userEvent.keyboard('{Escape}')
  expect(icon).toHaveFocus()
})

it('keeps the older chats in the list after Add goal', async () => {
  const chat = (id: string, title: string) => ({ id, title, created_at: '2026-12-22T10:00:00Z' })
  let chats = [chat('c1', 'Old chat')]
  mockFetch({
    'GET /api/goals': { body: { goals: [] } },
    'GET /api/categories': { body: { categories: [] } },
    'GET /api/conversations': () => ({ body: { conversations: chats } }),
    'POST /api/conversations': () => {
      chats = [chat('c9', ''), ...chats]
      return { body: chats[0] }
    },
  })
  renderApp('/goals', { token: 't' })
  await userEvent.click(await screen.findByRole('button', { name: /Add goal/ }))
  await screen.findByLabelText('Message')
  await userEvent.click(screen.getByRole('link', { name: 'Back' }))
  expect(await screen.findByText('Old chat')).toBeInTheDocument()
})
