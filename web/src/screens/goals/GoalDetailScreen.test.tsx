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

it('shows a finished goal’s steps with their ticks', async () => {
  const g = goalFixture({
    status: 'done',
    completed_at: '2026-12-17T10:00:00Z',
    description: 'Get fit for summer.',
    steps: ['Buy shoes.', 'Run 2 km on Monday.'],
    steps_done: [true, false],
  })
  mockFetch({
    'GET /api/goals/g1': { body: g },
    'GET /api/goals': { body: { goals: [g] } },
    'GET /api/categories': { body: { categories: [] } },
  })
  renderApp('/goals/g1', { token: 't' })
  const steps = await screen.findByRole('list', { name: 'Steps' })
  expect([...steps.querySelectorAll('li')].map((li) => li.textContent)).toEqual([
    '☑ Step 1. Buy shoes.',
    '☐ Step 2. Run 2 km on Monday.',
  ])
  expect(screen.getByRole('progressbar', { name: 'Steps done' })).toHaveAttribute('aria-valuenow', '1')
  expect(screen.queryByLabelText('Step 1')).not.toBeInTheDocument()
})

it('ticks a step at once and keeps the rest of the form', async () => {
  let g: Goal = goalFixture({ steps: ['Buy shoes.', 'Run 2 km.'], steps_done: [false, false], points: 30 })
  const patches: unknown[] = []
  mockFetch({
    'GET /api/goals/g1': () => ({ body: g }),
    'GET /api/goals': () => ({ body: { goals: [g] } }),
    'GET /api/categories': { body: { categories: [] } },
    'PATCH /api/goals/g1': (raw) => {
      const body = raw as Record<string, unknown>
      patches.push(body)
      g = { ...g, ...body, updated_at: new Date().toISOString() }
      return { body: g }
    },
  })
  renderApp('/goals/g1', { token: 't' })
  const title = await screen.findByLabelText('Title')
  await userEvent.type(title, ' fast')
  await userEvent.click(screen.getByRole('checkbox', { name: 'Step 1 done' }))
  await vi.waitFor(() => expect(patches).toEqual([{ steps_done: [true, false] }]))
  expect(screen.getByRole('progressbar', { name: 'Steps done' })).toHaveAttribute('aria-valuenow', '1')
  expect(screen.getByLabelText('Title')).toHaveValue(g.title + ' fast')
})

it('edits, adds and removes steps, saved with Save, without asking about points', async () => {
  let g: Goal = goalFixture({ steps: ['Buy shoes.', 'Run 2 km.'], steps_done: [true, false], points: 30 })
  const patches: Record<string, unknown>[] = []
  mockFetch({
    'GET /api/goals/g1': () => ({ body: g }),
    'GET /api/goals': () => ({ body: { goals: [g] } }),
    'GET /api/categories': { body: { categories: [] } },
    'PATCH /api/goals/g1': (raw) => {
      const body = raw as Record<string, unknown>
      patches.push(body)
      g = { ...g, ...body }
      return { body: g }
    },
  })
  const confirm = vi.spyOn(window, 'confirm')
  renderApp('/goals/g1', { token: 't' })
  const second = await screen.findByLabelText('Step 2')
  await userEvent.clear(second)
  await userEvent.type(second, 'Run 5 km.')
  // A tick while the texts are being edited waits for Save.
  await userEvent.click(screen.getByRole('checkbox', { name: 'Step 2 done' }))
  await userEvent.click(screen.getByRole('button', { name: 'Remove step 1' }))
  // Focus moves to what is now step 1, not onto another Remove button.
  expect(screen.getByLabelText('Step 1')).toHaveFocus()
  await userEvent.click(screen.getByRole('button', { name: '+ Add step' }))
  expect(screen.getByLabelText('Step 2')).toHaveFocus()
  await userEvent.keyboard('  Run 10 km.  ')
  await userEvent.click(screen.getByRole('button', { name: '+ Add step' }))
  expect(patches).toEqual([])
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))

  expect(await screen.findByRole('heading', { name: 'My Goals' })).toBeInTheDocument()
  expect(patches).toHaveLength(1)
  // Only the steps: untouched fields are not sent, so they can't drop points.
  expect(patches[0]).toEqual({ steps: ['Run 5 km.', 'Run 10 km.'], steps_done: [true, false] })
  expect(confirm).not.toHaveBeenCalled()
})

it('makes Save the main button: with nothing changed it goes back to My Goals', async () => {
  const g = goalFixture()
  const fetch = mockFetch({
    'GET /api/goals/g1': { body: g },
    'GET /api/goals': { body: { goals: [g] } },
    'GET /api/categories': { body: { categories: [] } },
  })
  renderApp('/goals/g1', { token: 't' })
  const save = await screen.findByRole('button', { name: 'Save changes' })
  expect(save).toBeEnabled()
  expect(save.className).toContain('bg-brand')
  expect(screen.getByRole('button', { name: 'Mark as done' }).className).not.toContain('bg-brand')
  await userEvent.click(save)
  expect(await screen.findByRole('heading', { name: 'My Goals' })).toBeInTheDocument()
  expect(fetch.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(false)
})

it('takes the server’s steps when a tick no longer fits them', async () => {
  let g: Goal = goalFixture({ steps: ['Buy shoes.', 'Run 2 km.'], steps_done: [false, false] })
  mockFetch({
    'GET /api/goals/g1': () => ({ body: g }),
    'GET /api/goals': () => ({ body: { goals: [g] } }),
    'GET /api/categories': { body: { categories: [] } },
    'PATCH /api/goals/g1': () => {
      // Edited on another device meanwhile.
      g = { ...g, steps: ['Run 5 km.'], steps_done: [true] }
      return { status: 409, body: { error: { code: 'steps_changed', message: 'the steps changed meanwhile' } } }
    },
  })
  renderApp('/goals/g1', { token: 't' })
  await userEvent.click(await screen.findByRole('checkbox', { name: 'Step 2 done' }))
  await vi.waitFor(() => expect(screen.getByLabelText('Step 1')).toHaveValue('Run 5 km.'))
  expect(screen.queryByLabelText('Step 2')).not.toBeInTheDocument()
  expect(screen.getByRole('checkbox', { name: 'Step 1 done' })).toBeChecked()
})

it('unticks again when saving a tick fails and the server cannot be reached', async () => {
  const g: Goal = goalFixture({ steps: ['Buy shoes.', 'Run 2 km.'], steps_done: [false, false] })
  let down = false
  mockFetch({
    'GET /api/goals/g1': () =>
      down ? { status: 503, body: { error: { code: 'down', message: 'down' } } } : { body: g },
    'GET /api/goals': () => ({ body: { goals: [g] } }),
    'GET /api/categories': { body: { categories: [] } },
    'PATCH /api/goals/g1': () => {
      down = true
      return { status: 503, body: { error: { code: 'down', message: 'down' } } }
    },
  })
  renderApp('/goals/g1', { token: 't' })
  const box = await screen.findByRole('checkbox', { name: 'Step 1 done' })
  await userEvent.click(box)
  await vi.waitFor(() => expect(screen.getByRole('checkbox', { name: 'Step 1 done' })).not.toBeChecked())
  expect(screen.getByLabelText('Step 1')).toHaveValue('Buy shoes.')
})

it('locks step editing while a tick is saved, and puts back the server’s ticks when ticks fail', async () => {
  const g: Goal = goalFixture({ steps: ['Buy shoes.', 'Run 2 km.'], steps_done: [false, false] })
  const fetch = mockFetch({
    'GET /api/goals/g1': () => ({ status: 503, body: { error: { code: 'down', message: 'down' } } }),
    'GET /api/goals': () => ({ body: { goals: [g] } }),
    'GET /api/categories': { body: { categories: [] } },
    'PATCH /api/goals/g1': () => ({ status: 503, body: { error: { code: 'down', message: 'down' } } }),
  })
  // The first load works; every PATCH waits until released.
  const answer = fetch.getMockImplementation()!
  let release = () => {}
  let loaded = false
  const held = new Promise<void>((r) => (release = r))
  fetch.mockImplementation(async (input, init) => {
    if (init?.method === 'PATCH') await held
    else if (new URL(String(input), 'http://localhost').pathname === '/api/goals/g1' && !loaded) {
      loaded = true
      return new Response(JSON.stringify(g), { headers: { 'Content-Type': 'application/json' } })
    }
    return answer(input, init)
  })

  renderApp('/goals/g1', { token: 't' })
  await userEvent.click(await screen.findByRole('checkbox', { name: 'Step 1 done' }))
  await userEvent.click(screen.getByRole('checkbox', { name: 'Step 2 done' }))
  expect(screen.getByLabelText('Step 1')).toHaveAttribute('readonly')
  expect(screen.getByRole('button', { name: 'Remove step 1' })).toBeDisabled()
  expect(screen.getByRole('button', { name: '+ Add step' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled()

  release()
  await vi.waitFor(() => expect(screen.getByRole('checkbox', { name: 'Step 2 done' })).not.toBeChecked())
  expect(screen.getByRole('checkbox', { name: 'Step 1 done' })).not.toBeChecked()
  expect(screen.getByLabelText('Step 1')).not.toHaveAttribute('readonly')
})
