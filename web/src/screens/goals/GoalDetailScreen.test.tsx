import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import type { Goal } from '../../api/types'
import { mockFetch } from '../../test/fetch'
import { goal as goalFixture } from '../../test/fixtures'
import { renderApp } from '../../test/renderApp'

// jsdom cannot draw pictures; the scaling itself is plain canvas code.
const scaled = new Blob(['jpeg'], { type: 'image/jpeg' })
vi.mock('../../lib/avatar', () => ({ scaledJpeg: async () => scaled, squareJpeg: async () => scaled }))

it('marks a goal done only with a proof, then shows it read only', async () => {
  let g: Goal = goalFixture()
  const fetch = mockFetch({
    'GET /api/goals/g1': () => ({ body: g }),
    'GET /api/goals': () => ({ body: { goals: [g] } }),
    'GET /api/categories': { body: { categories: [] } },
    'POST /api/goals/g1/complete': () => {
      g = {
        ...g,
        status: 'done',
        completed_at: '2026-12-17T10:00:00Z',
        proof: { text: 'Ran 10.2 km', has_photo: true },
      }
      return { body: g }
    },
    'GET /api/goals/g1/proof/photo': { body: {} },
  })
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:proof', revokeObjectURL: () => {} }))

  renderApp('/goals/g1', { token: 't' })
  await userEvent.click(await screen.findByRole('button', { name: 'Mark as done' }))
  const submit = screen.getAllByRole('button', { name: 'Mark as done' }).at(-1)!
  expect(submit).toBeDisabled()
  await userEvent.type(screen.getByLabelText('How did you do it?'), 'Ran 10.2 km')
  await userEvent.upload(screen.getByLabelText('Proof photo'), new File(['raw'], 'p.png', { type: 'image/png' }))
  await userEvent.click(submit)

  expect(await screen.findByTestId('proof')).toHaveTextContent('Ran 10.2 km')
  expect(screen.queryByLabelText('Title')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Abandon' })).not.toBeInTheDocument()
  const sent = fetch.mock.calls.find(([url]) => String(url).endsWith('/complete'))?.[1]?.body as FormData
  expect(sent.get('text')).toBe('Ran 10.2 km')
  expect(sent.get('photo')).toBeInstanceOf(Blob)
})

it('abandons a goal after asking', async () => {
  let g: Goal = goalFixture()
  mockFetch({
    'GET /api/goals/g1': () => ({ body: g }),
    'GET /api/goals': () => ({ body: { goals: [g] } }),
    'GET /api/categories': { body: { categories: [] } },
    'POST /api/goals/g1/abandon': () => {
      g = { ...g, status: 'abandoned' }
      return { body: g }
    },
  })
  vi.spyOn(window, 'confirm').mockReturnValue(true)

  renderApp('/goals/g1', { token: 't' })
  await userEvent.click(await screen.findByRole('button', { name: 'Abandon' }))
  expect(await screen.findByText(/Abandoned: no points/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Mark as done' })).not.toBeInTheDocument()
})

it('shows the coach’s first steps apart from the description', async () => {
  const g = goalFixture({ description: 'Get fit for summer.', steps: ['Buy shoes.', 'Run 2 km on Monday.'] })
  mockFetch({
    'GET /api/goals/g1': { body: g },
    'GET /api/goals': { body: { goals: [g] } },
    'GET /api/categories': { body: { categories: [] } },
  })
  renderApp('/goals/g1', { token: 't' })
  const steps = await screen.findByRole('list', { name: 'First steps' })
  expect([...steps.querySelectorAll('li')].map((li) => li.textContent)).toEqual([
    'Step 1. Buy shoes.',
    'Step 2. Run 2 km on Monday.',
  ])
})
