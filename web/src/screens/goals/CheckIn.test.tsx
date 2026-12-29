import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import { keys } from '../../api/keys'
import type { Goal } from '../../api/types'
import { localDay } from '../../lib/checkIn'
import { mockFetch } from '../../test/fetch'
import { goal } from '../../test/fixtures'
import { renderApp } from '../../test/renderApp'

afterEach(() => vi.restoreAllMocks())

const late = (over: Partial<Goal> = {}) => goal({ target_date: localDay(-3), points: 25, ...over })

/** A server that keeps the goals; answers change them. */
function serve(goals: Goal[]) {
  const change = (id: string, to: Partial<Goal>) => {
    goals = goals.map((g) => (g.id === id ? { ...g, ...to } : g))
    return { body: goals.find((g) => g.id === id) }
  }
  const routes = Object.fromEntries(
    goals.flatMap(({ id }) => [
      [`GET /api/goals/${id}`, () => ({ body: goals.find((g) => g.id === id) })],
      [`POST /api/goals/${id}/complete`, () => change(id, { status: 'done', expired: false })],
      [
        `POST /api/goals/${id}/extend`,
        () => change(id, { status: 'active', expired: false, target_date: localDay(9), points: 13 }),
      ],
      [`POST /api/goals/${id}/abandon`, () => change(id, { status: 'abandoned' })],
    ]),
  )
  return mockFetch({
    ...routes,
    'GET /api/goals': () => ({ body: { goals } }),
    'GET /api/categories': { body: { categories: [] } },
  })
}

const question = () => screen.findByRole('dialog', { name: 'How did it go?' })
const sentTo = (fetch: ReturnType<typeof mockFetch>, end: string) =>
  fetch.mock.calls.find(([url]) => String(url).endsWith(end))?.[1]?.body

it('asks about each overdue goal in turn and takes a new date or a letting go', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  const fetch = serve([late(), late({ id: 'g2', title: 'Swim' }), goal({ id: 'g3', title: 'Not due' })])
  renderApp('/goals', { token: 't' })

  const first = await question()
  expect(first).toHaveTextContent('Run a 10k')
  await userEvent.click(within(first).getByRole('button', { name: 'Need more time' }))
  const form = await screen.findByRole('dialog', { name: 'Need more time' })
  expect(form).toHaveTextContent('25 becomes 13')
  const date = within(form).getByLabelText('New target date')
  await userEvent.type(date, localDay(9))
  await userEvent.click(within(form).getByRole('button', { name: 'Set new date' }))
  expect(JSON.parse(String(sentTo(fetch, '/g1/extend')))).toEqual({ target_date: localDay(9) })

  await waitFor(async () => expect(await question()).toHaveTextContent('Swim'))
  await userEvent.click(within(await question()).getByRole('button', { name: 'Let it go' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(fetch.mock.calls.some(([url]) => String(url).endsWith('/g2/abandon'))).toBe(true)
})

it('marks an overdue goal done on an earlier day', async () => {
  const fetch = serve([late()])
  renderApp('/goals', { token: 't' })
  await userEvent.click(within(await question()).getByRole('button', { name: 'I did it' }))
  await userEvent.type(screen.getByLabelText('How did you do it?'), 'Ran it')
  const day = screen.getByLabelText('When was it done?')
  expect(day).toHaveValue(localDay())
  await userEvent.clear(day)
  await userEvent.type(day, localDay(-4))
  await userEvent.click(screen.getByRole('button', { name: 'Mark as done' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect((sentTo(fetch, '/complete') as FormData).get('done_on')).toBe(localDay(-4))
})

it('once closed, asks again only the next day', async () => {
  serve([late(), late({ id: 'g2', title: 'Swim' })])
  const first = renderApp('/goals', { token: 't' })
  await userEvent.click(within(await question()).getByRole('button', { name: 'Close' }))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  act(() => void document.dispatchEvent(new Event('visibilitychange')))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  first.unmount()

  const again = renderApp('/goals', { token: 't' })
  await screen.findByRole('link', { name: 'Swim' })
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  again.unmount()

  const asked = JSON.parse(localStorage.getItem('transformator.checked-in')!)
  localStorage.setItem('transformator.checked-in', JSON.stringify({ ...asked, day: localDay(-1) }))
  renderApp('/goals', { token: 't' })
  await question()
})

it('puts overdue goals first, with their badge', async () => {
  serve([goal({ id: 'g3', title: 'Not due' }), late()])
  renderApp('/goals', { token: 't' })
  await userEvent.click(within(await question()).getByRole('button', { name: 'Close' }))
  const cards = screen.getAllByRole('article')
  expect(cards[0]).toHaveTextContent('Run a 10k')
  expect(cards[0]).toHaveTextContent('Checking In')
  expect(cards[1]).not.toHaveTextContent('Checking In')
})

it('brings back a goal that expired unanswered, but not one given up on purpose', async () => {
  const fetch = serve([late({ status: 'abandoned', expired: true }), late({ id: 'g2', status: 'abandoned' })])
  const gone = renderApp('/goals/g2', { token: 't' })
  await screen.findByRole('button', { name: /Delete/ })
  expect(screen.queryByRole('button', { name: 'Need more time' })).not.toBeInTheDocument()
  gone.unmount()

  renderApp('/goals/g1', { token: 't' })
  await userEvent.click(await screen.findByRole('button', { name: 'Need more time' }))
  await userEvent.type(screen.getByLabelText('New target date'), localDay(9))
  await userEvent.click(screen.getByRole('button', { name: 'Set new date' }))
  expect(await screen.findByLabelText('Title')).toBeInTheDocument()
  expect(sentTo(fetch, '/g1/extend')).toBeTruthy()
})

it('leaves the date of a shared goal to its owner', async () => {
  serve([late({ owner: false, partner: { id: 'u2', display_name: 'Bob', avatar_url: '' } })])
  renderApp('/goals', { token: 't' })
  const sheet = await question()
  expect(within(sheet).getByRole('button', { name: 'I did it' })).toBeInTheDocument()
  expect(within(sheet).queryByRole('button', { name: 'Need more time' })).not.toBeInTheDocument()
  expect(within(sheet).queryByRole('button', { name: 'Let it go' })).not.toBeInTheDocument()
})

it('slides one marker between the tabs', async () => {
  serve([])
  renderApp('/goals', { token: 't' })
  const marker = await screen.findByTestId('tab-marker')
  expect(marker).toHaveStyle({ transform: 'translateX(100%)' })
  await userEvent.click(screen.getByRole('link', { name: /Profile/ }))
  await waitFor(() => expect(marker).toHaveStyle({ transform: 'translateX(300%)' }))
  expect(screen.getByTestId('tab-marker')).toBe(marker)
})

it('keeps a half-typed answer when the goal leaves the list, and asks about the next one after', async () => {
  serve([late(), late({ id: 'g2', title: 'Swim' })])
  const { queryClient } = renderApp('/goals', { token: 't' })
  await userEvent.click(within(await question()).getByRole('button', { name: 'I did it' }))
  await userEvent.type(screen.getByLabelText('How did you do it?'), 'Ran it')
  act(() => void queryClient.setQueryData(keys.goals, [late({ id: 'g2', title: 'Swim' })]))
  expect(screen.getByLabelText('How did you do it?')).toHaveValue('Ran it')
  await userEvent.click(screen.getByRole('button', { name: 'Back' }))
  await waitFor(async () => expect(await question()).toHaveTextContent('Swim'))
})

it('moves on from a goal answered elsewhere, and still asks on later visits', async () => {
  serve([late()])
  const { queryClient } = renderApp('/goals', { token: 't' })
  await question()
  act(() => void queryClient.setQueryData(keys.goals, []))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  act(() => void queryClient.setQueryData(keys.goals, [late({ id: 'g2', title: 'Swim' })]))
  act(() => void document.dispatchEvent(new Event('visibilitychange')))
  expect(await question()).toHaveTextContent('Swim')
})

it('never opens over another sheet', async () => {
  serve([goal()])
  const { queryClient } = renderApp('/goals', { token: 't' })
  await screen.findByRole('link', { name: 'Run a 10k' })
  await userEvent.click(screen.getByRole('button', { name: /^Filters/ }))
  act(() => void queryClient.setQueryData(keys.goals, [late()]))
  act(() => void document.dispatchEvent(new Event('visibilitychange')))
  expect(screen.getAllByRole('dialog')).toHaveLength(1)
  expect(screen.getByRole('dialog', { name: 'Filters' })).toBeInTheDocument()
})

it('keeps the focus in the sheet from step to step, with a way back', async () => {
  serve([late()])
  renderApp('/goals', { token: 't' })
  await userEvent.click(within(await question()).getByRole('button', { name: 'Need more time' }))
  expect(screen.getByRole('dialog')).toContainElement(document.activeElement as HTMLElement)
  await userEvent.click(screen.getByRole('button', { name: 'Back' }))
  expect(await question()).toContainElement(document.activeElement as HTMLElement)
})

it('says what each of two keeps after a new date', async () => {
  const bob = { id: 'u2', display_name: 'Bob', avatar_url: '' }
  serve([late({ partner: bob, bonus: true, points: 25, points_each: 38 })])
  renderApp('/goals', { token: 't' })
  await userEvent.click(within(await question()).getByRole('button', { name: 'Need more time' }))
  expect(screen.getByRole('dialog')).toHaveTextContent('38 becomes 20 for each of you')
})

it('does not open the next question over a sheet opened while the list was loading', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  let goals = [late(), late({ id: 'g2', title: 'Swim' })]
  let arrive = () => {}
  let wait: Promise<void> | undefined
  mockFetch({
    'GET /api/goals': async () => {
      await wait
      return { body: { goals } }
    },
    'GET /api/categories': { body: { categories: [] } },
    'POST /api/goals/g1/abandon': () => {
      goals = [{ ...goals[0]!, status: 'abandoned' }, goals[1]!]
      wait = new Promise((r) => (arrive = r))
      return { body: goals[0] }
    },
  })
  renderApp('/goals', { token: 't' })
  await userEvent.click(within(await question()).getByRole('button', { name: 'Let it go' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  await userEvent.click(screen.getByRole('button', { name: /^Filters/ }))
  await act(async () => arrive())
  await waitFor(() => expect(screen.queryByRole('link', { name: 'Run a 10k' })).not.toBeInTheDocument())
  expect(screen.getAllByRole('dialog')).toHaveLength(1)
})

it('keeps a half-typed proof on the goal screen when the date moves meanwhile', async () => {
  serve([late()])
  const { queryClient } = renderApp('/goals/g1', { token: 't' })
  await userEvent.click(within(await question()).getByRole('button', { name: 'Close' }))
  await userEvent.click(await screen.findByRole('button', { name: 'I did it' }))
  await userEvent.type(screen.getByLabelText('How did you do it?'), 'Ran it')
  act(() => void queryClient.setQueryData(keys.goal('g1'), late({ target_date: localDay(9) })))
  expect(screen.getByLabelText('How did you do it?')).toHaveValue('Ran it')
})
