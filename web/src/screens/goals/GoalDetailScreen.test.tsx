import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import type { Goal } from '../../api/types'
import { mockFetch } from '../../test/fetch'
import { friend, friendLists, goal as goalFixture, userFixture } from '../../test/fixtures'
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
  expect(screen.getByTestId('celebration')).toBeInTheDocument()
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
    'Done: Buy shoes.',
    '2Not done: Run 2 km on Monday.',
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
      g = { ...g, steps_done: [true, false], updated_at: new Date().toISOString() }
      return { body: g }
    },
  })
  renderApp('/goals/g1', { token: 't' })
  const title = await screen.findByLabelText('Title')
  await userEvent.type(title, ' fast')
  await userEvent.click(screen.getByRole('checkbox', { name: 'Step 1 done' }))
  await vi.waitFor(() => expect(patches).toEqual([{ tick: { step: 1, text: 'Buy shoes.', done: true } }]))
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
  await userEvent.click(screen.getByRole('button', { name: 'Add step' }))
  expect(screen.getByLabelText('Step 2')).toHaveFocus()
  await userEvent.keyboard('  Run 10 km.  ')
  await userEvent.click(screen.getByRole('button', { name: 'Add step' }))
  expect(patches).toEqual([])
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))

  expect(await screen.findByRole('heading', { name: 'My Goals' })).toBeInTheDocument()
  expect(patches).toHaveLength(1)
  // Only the steps: untouched fields are not sent, so they can't drop points.
  expect(patches[0]).toEqual({
    steps: ['Run 5 km.', 'Run 10 km.'],
    steps_done: [true, false],
    base: { steps: ['Buy shoes.', 'Run 2 km.'], steps_done: [true, false] },
  })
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
  expect(save.className).toContain('bg-onyx')
  expect(screen.getByRole('button', { name: 'Mark as done' }).className).not.toContain('bg-onyx')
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
  expect(screen.getByRole('button', { name: 'Add step' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled()

  release()
  await vi.waitFor(() => expect(screen.getByRole('checkbox', { name: 'Step 2 done' })).not.toBeChecked())
  expect(screen.getByRole('checkbox', { name: 'Step 1 done' })).not.toBeChecked()
  expect(screen.getByLabelText('Step 1')).not.toHaveAttribute('readonly')
})

const bob = { id: 'u2', display_name: 'Bob', avatar_url: '' }

it('takes a partner’s ticks, and never overwrites their steps while editing', async () => {
  let g: Goal = goalFixture({ steps: ['Buy shoes.', 'Run 2 km.'], steps_done: [false, false], partner: bob })
  const patches: Record<string, unknown>[] = []
  mockFetch({
    'GET /api/goals/g1': () => ({ body: g }),
    'GET /api/goals': () => ({ body: { goals: [g] } }),
    'GET /api/categories': { body: { categories: [] } },
    'PATCH /api/goals/g1': (raw) => {
      const body = raw as { base: { steps: string[] } }
      patches.push(body)
      return body.base.steps.length === g.steps.length
        ? { body: g }
        : { status: 409, body: { error: { code: 'steps_changed', message: 'changed' } } }
    },
  })
  const { queryClient } = renderApp('/goals/g1', { token: 't' })
  const reload = () => queryClient.invalidateQueries({ queryKey: ['goals', 'g1'] })
  await screen.findByLabelText('Step 1')

  g = { ...g, steps_done: [false, true] }
  await reload()
  await vi.waitFor(() => expect(screen.getByRole('checkbox', { name: 'Step 2 done' })).toBeChecked())

  await userEvent.type(screen.getByLabelText('Step 1'), ' Today.')
  g = { ...g, steps: [...g.steps, 'Bob’s step.'], steps_done: [false, true, false] }
  await reload()
  expect(screen.getByLabelText('Step 1')).toHaveValue('Buy shoes. Today.')
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
  expect(await screen.findByText(/Save again to keep yours/)).toBeInTheDocument()
  expect(screen.getByLabelText('Step 1')).toHaveValue('Buy shoes. Today.')
  // Knowing that, a second Save goes through.
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
  expect(await screen.findByRole('heading', { name: 'My Goals' })).toBeInTheDocument()
  expect(patches).toHaveLength(2)
})

it('lets a partner change the steps and leave, but not the goal itself', async () => {
  const g = goalFixture({
    owner: false,
    partner: bob,
    points: 25,
    points_each: 38,
    bonus: true,
    description: 'Slowly.',
    steps: ['A'],
  })
  const fetch = mockFetch({
    'GET /api/goals/g1': { body: g },
    'GET /api/goals': { body: { goals: [g] } },
    'GET /api/categories': { body: { categories: [] } },
    'POST /api/goals/g1/leave': { status: 204 },
  })
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  renderApp('/goals/g1', { token: 't' })
  expect(await screen.findByLabelText('Step 1')).toHaveValue('A')
  expect(screen.getByText('Slowly.')).toBeInTheDocument()
  expect(screen.getByText('38')).toBeInTheDocument()
  expect(screen.queryByLabelText('Title')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Mark as done' })).toBeInTheDocument()
  for (const name of ['Abandon', 'Delete goal', 'Invite a friend'])
    expect(screen.queryByRole('button', { name })).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Leave this goal' }))
  expect(await screen.findByRole('heading', { name: 'My Goals' })).toBeInTheDocument()
  expect(fetch.mock.calls.some(([url]) => String(url).endsWith('/leave'))).toBe(true)
})

it('waits for a friend once finished, and can stop waiting', async () => {
  let g = goalFixture({ partner: bob, points: 40, points_each: 60, bonus: true })
  const alone = goalFixture({ id: 'g2', status: 'done', points: 40, points_each: 40 })
  mockFetch({
    'GET /api/goals/g1': () => ({ body: g }),
    'GET /api/goals/g2': { body: alone },
    'GET /api/me': { body: userFixture() },
    'GET /api/goals': () => ({ body: { goals: [g] } }),
    'GET /api/categories': { body: { categories: [] } },
    'POST /api/goals/g1/complete': () => {
      g = { ...g, me_done: true, proof: { text: 'Ran it', has_photo: false } }
      return { body: g }
    },
    'POST /api/goals/g1/finish-alone': { body: alone },
  })
  renderApp('/goals/g1', { token: 't' })
  expect(await screen.findByLabelText('Title')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Mark as done' }))
  await userEvent.type(screen.getByLabelText(/How did you do it/), 'Ran it')
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Mark as done' }))
  expect(await screen.findByText(/Waiting for .* to finish/)).toBeInTheDocument()
  expect(screen.queryByTestId('celebration')).not.toBeInTheDocument()
  expect(screen.getByTestId('proof')).toHaveTextContent('Ran it')
  // Nothing left to change, give up or leave.
  expect(screen.queryByLabelText('Title')).not.toBeInTheDocument()
  for (const name of ['Mark as done', 'Abandon', 'Leave this goal'])
    expect(screen.queryByRole('button', { name })).not.toBeInTheDocument()
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  await userEvent.click(screen.getByRole('button', { name: /^Finish without/ }))
  expect(await screen.findByText(/Done: 40 points earned/)).toBeInTheDocument()
  expect(screen.getByTestId('celebration')).toBeInTheDocument()
})

it('follows a goal that goes on under a new id, keeping what is typed', async () => {
  const mine = goalFixture({ id: 'g2', parted: true, points: 40, points_each: 40 })
  let g = goalFixture({ owner: false, partner: bob, partner_done: true, points: 40, points_each: 60, bonus: true })
  const fetch = mockFetch({
    'GET /api/goals/g1': () => ({ body: g }),
    'GET /api/goals/g2': { body: mine },
    'GET /api/goals': () => ({ body: { goals: [g] } }),
    'GET /api/categories': { body: { categories: [] } },
    'POST /api/goals/g1/complete': () => {
      g = mine
      return { status: 404, body: { error: { code: 'not_found', message: 'no such goal' } } }
    },
    'POST /api/goals/g2/complete': { body: { ...mine, status: 'done' } },
  })
  renderApp('/goals/g1', { token: 't' })
  await userEvent.click(await screen.findByRole('button', { name: 'Mark as done' }))
  await userEvent.type(screen.getByLabelText(/How did you do it/), 'Ran it')
  const send = () => userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Mark as done' }))
  await send()
  await waitFor(() => expect(screen.queryByText(bob.display_name)).not.toBeInTheDocument())
  expect(screen.getByLabelText(/How did you do it/)).toHaveValue('Ran it')
  expect(screen.getByRole('alert')).not.toHaveTextContent('no such goal')
  // Done by the other one already: not to be shared again.
  expect(screen.queryByRole('button', { name: 'Invite a friend' })).not.toBeInTheDocument()
  await send()
  await waitFor(() => expect(fetch.mock.calls.some(([url]) => String(url).endsWith('/g2/complete'))).toBe(true))
})

it('locks what a goal asks for once the partner has finished it', async () => {
  const g = goalFixture({
    partner: bob,
    partner_done: true,
    description: 'Slowly.',
    steps: ['A'],
    partner_proof: { text: 'Bob ran', has_photo: false },
  })
  mockFetch({ 'GET /api/goals/g1': { body: g }, 'GET /api/goals': { body: { goals: [g] } } })
  renderApp('/goals/g1', { token: 't' })
  expect(await screen.findByTestId('proof')).toHaveTextContent('Bob ran')
  expect(screen.queryByLabelText('Title')).not.toBeInTheDocument()
  expect(screen.getByText('Slowly.')).toBeInTheDocument()
  expect(screen.getByRole('checkbox', { name: 'Step 1 done' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Mark as done' })).toBeInTheDocument()
})

it('changes who sees a done goal at once', async () => {
  let g = goalFixture({ status: 'done', proof: { text: 'Ran it', has_photo: false } })
  mockFetch({
    'GET /api/goals/g1': () => ({ body: g }),
    'GET /api/goals': () => ({ body: { goals: [g] } }),
    'PUT /api/goals/g1/visibility': (body) => {
      g = { ...g, ...(body as Partial<Goal>) }
      return { body: g }
    },
  })
  renderApp('/goals/g1', { token: 't' })
  const who = await screen.findByRole('group', { name: 'Who sees this goal' })
  // Done before it was opened: nothing to celebrate now.
  expect(screen.queryByTestId('celebration')).not.toBeInTheDocument()
  expect(within(who).getByRole('button', { name: 'Everyone' })).toHaveAttribute('aria-pressed', 'true')
  await userEvent.click(within(who).getByRole('button', { name: 'Friends' }))
  await waitFor(() => expect(g.visibility).toBe('friends'))
  expect(within(who).getByRole('button', { name: 'Friends' })).toHaveAttribute('aria-pressed', 'true')
})

it('invites a friend from the list and shows that they were asked', async () => {
  const g = goalFixture()
  const requests: unknown[] = []
  mockFetch({
    'GET /api/goals/g1': { body: g },
    'GET /api/goals': { body: { goals: [g] } },
    'GET /api/categories': { body: { categories: [] } },
    'GET /api/friends': {
      body: friendLists({ friends: [friend(), friend({ id: 'u3', display_name: 'Катя', username: 'katya' })] }),
    },
    'GET /api/goal-requests': () => ({ body: { requests } }),
    'POST /api/goals/g1/invite': (body) => {
      expect(body).toEqual({ user_id: 'u3' })
      requests.push({
        id: 'q1',
        kind: 'invite',
        incoming: false,
        person: { id: 'u3', display_name: 'Катя', avatar_url: '' },
        goal: g,
      })
      return { status: 204 }
    },
  })
  renderApp('/goals/g1', { token: 't' })
  await userEvent.click(await screen.findByRole('button', { name: 'Invite a friend' }))
  await screen.findByRole('button', { name: 'Invite Bob' })
  await userEvent.type(screen.getByLabelText('Find by name'), 'кат')
  expect(screen.queryByRole('button', { name: 'Invite Bob' })).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Invite Катя' }))
  expect(await screen.findByText('Waiting')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Invite Катя' })).not.toBeInTheDocument()
})

/** A shared goal whose server copy the test changes; `reload` is the next poll. */
async function openShared(over: Partial<Goal> = {}) {
  let g: Goal = goalFixture({ steps: ['A', 'B', 'C'], steps_done: [false, false, false], partner: bob, ...over })
  let down = false
  const patches: Record<string, unknown>[] = []
  mockFetch({
    'GET /api/goals/g1': () => (down ? { status: 500, body: { error: { code: 'x', message: 'down' } } } : { body: g }),
    'GET /api/goals': () => ({ body: { goals: [g] } }),
    'GET /api/categories': { body: { categories: [] } },
    'PATCH /api/goals/g1': (raw) => {
      const p = raw as { tick?: { step: number; done: boolean } }
      patches.push(p)
      if (p.tick) g = { ...g, steps_done: g.steps_done.map((d, i) => (i === p.tick!.step - 1 ? p.tick!.done : d)) }
      return { body: g }
    },
  })
  const { queryClient } = renderApp('/goals/g1', { token: 't' })
  await screen.findByLabelText('Step 1')
  return {
    patches,
    change: async (next: Partial<Goal> | 'down') => {
      if (next === 'down') down = true
      else g = { ...g, ...next }
      await queryClient.invalidateQueries({ queryKey: ['goals', 'g1'] })
    },
  }
}
const ticks = () => screen.getAllByRole('checkbox').map((c) => (c as HTMLInputElement).checked)

it('sends only steps for a partner whose friend renamed the goal meanwhile', async () => {
  const { patches, change } = await openShared({ owner: false })
  await change({ title: 'Renamed', description: 'New', category: 'Health' })
  await screen.findByRole('heading', { name: 'Renamed' })
  await userEvent.type(screen.getByLabelText('Step 1'), '!')
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
  await screen.findByRole('heading', { name: 'My Goals' })
  expect(Object.keys(patches[0]!).sort()).toEqual(['base', 'steps', 'steps_done'])
})

it('takes a new title from the server unless it is being edited', async () => {
  const { change } = await openShared()
  await userEvent.type(screen.getByLabelText('Description'), 'Mine')
  await change({ title: 'Renamed', description: 'Theirs' })
  await vi.waitFor(() => expect(screen.getByLabelText('Title')).toHaveValue('Renamed'))
  expect(screen.getByLabelText<HTMLTextAreaElement>('Description').value).toContain('Mine')
})

it('keeps what is typed when a reload fails', async () => {
  const { change } = await openShared()
  await userEvent.type(screen.getByLabelText('Step 1'), ' more')
  await change('down')
  expect(screen.getByLabelText('Step 1')).toHaveValue('A more')
})

it('keeps both people’s ticks while a step is being edited', async () => {
  const { patches, change } = await openShared()
  await userEvent.type(screen.getByLabelText('Step 1'), '!')
  await userEvent.click(screen.getByRole('checkbox', { name: 'Step 1 done' }))
  expect(patches).toEqual([])
  await change({ steps_done: [false, false, true] })
  await vi.waitFor(() => expect(ticks()).toEqual([true, false, true]))
  // The text is put back: the tick that waited for Save goes with the next one.
  await userEvent.type(screen.getByLabelText('Step 1'), '{Backspace}')
  await userEvent.click(screen.getByRole('checkbox', { name: 'Step 2 done' }))
  await vi.waitFor(() => expect(patches).toHaveLength(2))
  expect(patches.map((p) => (p.tick as { step: number }).step)).toEqual([1, 2])
  await vi.waitFor(() => expect(ticks()).toEqual([true, true, true]))
})

it('saves on Enter in a step', async () => {
  const { patches } = await openShared()
  await userEvent.type(screen.getByLabelText('Step 1'), '!{Enter}')
  await screen.findByRole('heading', { name: 'My Goals' })
  expect(patches[0]).toMatchObject({ steps: ['A!', 'B', 'C'] })
})

it('saves once when Enter is pressed again while saving', async () => {
  const { patches } = await openShared()
  const answer = fetch
  vi.stubGlobal('fetch', async (...args: Parameters<typeof fetch>) => {
    if (args[1]?.method === 'PATCH') await new Promise((done) => setTimeout(done, 100))
    return answer(...args)
  })
  await userEvent.type(screen.getByLabelText('Step 1'), '!{Enter}{Enter}')
  await screen.findByRole('heading', { name: 'My Goals' })
  expect(patches).toHaveLength(1)
})

it('asks for the open requests again when a goal ends', async () => {
  let g: Goal = goalFixture()
  const fetch = mockFetch({
    'GET /api/goals/g1': () => ({ body: g }),
    'GET /api/goals': () => ({ body: { goals: [g] } }),
    'GET /api/categories': { body: { categories: [] } },
    'GET /api/goal-requests': { body: { requests: [] } },
    'POST /api/goals/g1/abandon': () => {
      g = { ...g, status: 'abandoned' }
      return { body: g }
    },
  })
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  const asked = () => fetch.mock.calls.filter(([url]) => String(url).endsWith('/api/goal-requests')).length
  renderApp('/goals/g1', { token: 't' })
  const abandon = await screen.findByRole('button', { name: 'Abandon' })
  await vi.waitFor(() => expect(asked()).toBe(1))
  await userEvent.click(abandon)
  await vi.waitFor(() => expect(asked()).toBe(2))
})
