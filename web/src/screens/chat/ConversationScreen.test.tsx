import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import type { Message } from '../../api/types'
import { mockFetch } from '../../test/fetch'
import { goal, userFixture } from '../../test/fixtures'
import { renderApp } from '../../test/renderApp'

const conversations = { body: { conversations: [{ id: 'c1', title: '', created_at: '2026-12-16T10:00:00Z' }] } }
const msg = (id: string, role: Message['role'], content: string, proposal = false): Message => ({
  id,
  role,
  content,
  proposal,
  created_at: '2026-12-16T10:00:0' + id.slice(1) + 'Z',
})

afterEach(() => {
  vi.unstubAllGlobals()
})

it('shows a card per goal the reply created, with Open goal', async () => {
  const sent: unknown[] = []
  mockFetch({
    'GET /api/conversations': conversations,
    'GET /api/conversations/c1/messages': { body: { messages: [] } },
    'POST /api/conversations/c1/messages': (body) => {
      sent.push(body)
      return {
        body: {
          messages: [
            msg('m1', 'user', 'I want to run a 10k by June'),
            msg('m2', 'assistant', 'Nice! I added it as a goal.'),
          ],
          created_goals: [
            goal({ id: 'g1', title: 'Run a 10k', steps: ['Buy shoes.'], steps_done: [false] }),
            goal({ id: 'g2', title: 'Buy running shoes', target_date: null }),
          ],
        },
      }
    },
  })

  renderApp('/chat/c1', { token: 't' })
  await screen.findByText('What do you want to achieve?')

  await userEvent.type(screen.getByLabelText('Message'), 'I want to run a 10k by June')
  await userEvent.click(screen.getByRole('button', { name: 'Send' }))

  expect(await screen.findByText('Nice! I added it as a goal.')).toBeInTheDocument()
  expect(sent).toEqual([{ content: 'I want to run a 10k by June' }])

  const cards = screen.getAllByTestId('created-goal')
  expect(cards).toHaveLength(2)
  expect(within(cards[0]!).getByRole('link', { name: 'Open goal' })).toHaveAttribute('href', '/goals/g1')
  expect(within(cards[0]!).getByText('Run a 10k')).toBeInTheDocument()
  expect(within(cards[0]!).getByRole('list', { name: 'Steps' })).toHaveTextContent('1Buy shoes.')
  expect(within(cards[1]!).queryByRole('list')).not.toBeInTheDocument()
  expect(within(cards[1]!).getByRole('link', { name: 'Open goal' })).toHaveAttribute('href', '/goals/g2')
})

it("renders the coach's Markdown: bold, numbered steps and bullets", async () => {
  mockFetch({
    'GET /api/conversations': conversations,
    'GET /api/conversations/c1/messages': {
      body: {
        messages: [
          msg('m1', 'user', 'I want to run'),
          msg(
            'm2',
            'assistant',
            '**Run 10 km** by March:\n\n1. Run 3 km\n2. Add 1 km a week\n\n- Rest on Sundays\n\n<b>raw</b>',
          ),
        ],
      },
    },
  })
  renderApp('/chat/c1', { token: 't' })
  const bold = await screen.findByText('Run 10 km', {}, { timeout: 5000 }) // its code loads apart
  expect(bold.tagName).toBe('STRONG')
  const lists = screen.getAllByRole('list').filter((l) => l.tagName !== 'OL' || l.closest('li') !== null)
  const steps = lists.find((l) => l.tagName === 'OL')!
  expect(
    within(steps)
      .getAllByRole('listitem')
      .map((li) => li.textContent),
  ).toEqual(['Run 3 km', 'Add 1 km a week'])
  expect(screen.getByText('Rest on Sundays').closest('ul')).not.toBeNull()
  expect(screen.queryByText('raw', { selector: 'b' })).not.toBeInTheDocument()
  expect(screen.queryByText(/\*\*/)).not.toBeInTheDocument()
})

it('clears the composer at once, shows the message and the typing state, and offers Retry on failure', async () => {
  let release: () => void = () => {}
  let calls = 0
  mockFetch({
    'GET /api/conversations': conversations,
    'GET /api/conversations/c1/messages': { body: { messages: [] } },
    'POST /api/conversations/c1/messages': () => {
      calls++
      return calls === 1
        ? { status: 503, body: { error: { code: 'unavailable', message: 'the coach is unavailable right now' } } }
        : { body: { messages: [msg('m1', 'user', 'Hello coach'), msg('m2', 'assistant', 'Hi!')], created_goals: [] } }
    },
  })
  renderApp('/chat/c1', { token: 't' })
  await screen.findByText('What do you want to achieve?')

  // Hold the first answer to look at the pending state.
  const realFetch = globalThis.fetch
  vi.stubGlobal(
    'fetch',
    (...args: Parameters<typeof fetch>) =>
      new Promise<Response>((resolve) => {
        release = () => resolve(realFetch(...args))
      }),
  )
  await userEvent.type(screen.getByLabelText('Message'), 'Hello coach')
  await userEvent.click(screen.getByRole('button', { name: 'Send' }))
  expect(screen.getByLabelText('Message')).toHaveValue('')
  expect(screen.getByText('Hello coach')).toBeInTheDocument()
  expect(screen.getByText('Coach is typing…')).toBeInTheDocument()
  vi.stubGlobal('fetch', realFetch)
  await act(async () => release())

  const alert = await screen.findByRole('group', { name: 'Not sent' })
  expect(alert).toHaveTextContent('the coach is unavailable right now')
  expect(screen.getByText('Hello coach')).toBeInTheDocument()
  await userEvent.click(within(alert).getByRole('button', { name: 'Retry' }))
  expect(await screen.findByText('Hi!')).toBeInTheDocument()
  expect(calls).toBe(2)
  expect(screen.queryByRole('group', { name: 'Not sent' })).not.toBeInTheDocument()
})

it('puts a failed message back in the composer with Edit', async () => {
  mockFetch({
    'GET /api/conversations': conversations,
    'GET /api/conversations/c1/messages': { body: { messages: [] } },
    'POST /api/conversations/c1/messages': { status: 503, body: { error: { code: 'unavailable', message: 'busy' } } },
  })
  renderApp('/chat/c1', { token: 't' })
  await userEvent.type(await screen.findByLabelText('Message'), 'Hello coach')
  await userEvent.click(screen.getByRole('button', { name: 'Send' }))
  await userEvent.click(
    within(await screen.findByRole('group', { name: 'Not sent' })).getByRole('button', { name: 'Edit' }),
  )
  expect(screen.getByLabelText('Message')).toHaveValue('Hello coach')
  expect(screen.queryByRole('group', { name: 'Not sent' })).not.toBeInTheDocument()
})

it('offers Yes / No under the latest proposal only, and sends the answer', async () => {
  const sent: unknown[] = []
  mockFetch({
    'GET /api/conversations': conversations,
    'GET /api/conversations/c1/messages': {
      body: {
        messages: [
          msg('m1', 'user', 'I want to read'),
          msg('m2', 'assistant', 'Shall I create **Read 3 books**?', true),
        ],
      },
    },
    'POST /api/conversations/c1/messages': (body) => {
      sent.push(body)
      return {
        body: { messages: [msg('m3', 'user', 'Yes, create goal'), msg('m4', 'assistant', 'Done.')], created_goals: [] },
      }
    },
  })
  renderApp('/chat/c1', { token: 't' })
  const answers = await screen.findByRole('listitem', { name: 'Quick answers' })
  expect(within(answers).getByRole('button', { name: 'No, I want to change something' })).toBeInTheDocument()
  await userEvent.click(within(answers).getByRole('button', { name: 'Yes, create goal' }))
  expect(await screen.findByText('Done.')).toBeInTheDocument()
  expect(sent).toEqual([{ content: 'Yes, create goal' }])
  expect(screen.queryByRole('listitem', { name: 'Quick answers' })).not.toBeInTheDocument()
})

it('moves in what has just arrived, not what was there', async () => {
  mockFetch({
    'GET /api/conversations': conversations,
    'GET /api/conversations/c1/messages': {
      body: { messages: [msg('m1', 'user', 'Hi'), msg('m2', 'assistant', 'Hello')] },
    },
    'POST /api/conversations/c1/messages': {
      body: {
        messages: [msg('m3', 'user', 'I ran'), msg('m4', 'assistant', 'Well done.')],
        created_goals: [goal({ id: 'g9', title: 'Run more' })],
      },
    },
  })
  renderApp('/chat/c1', { token: 't' })
  const moves = (el: HTMLElement) => !!el.closest('.animate-rise')
  expect(moves(await screen.findByText('Hello'))).toBe(false)
  await userEvent.type(screen.getByLabelText('Message'), 'I ran{Enter}')
  expect(moves(await screen.findByText('Well done.'))).toBe(true)
  expect(moves(screen.getByTestId('created-goal'))).toBe(true)
  expect(moves(screen.getByText('Hello'))).toBe(false)
  // It moved in when it was sent.
  expect(moves(screen.getByText('I ran'))).toBe(false)
})

it('creates the goal for those chosen under the proposal, typed answers and retries included', async () => {
  const sent: unknown[] = []
  let down = true
  mockFetch({
    'GET /api/me': { body: userFixture({ goal_visibility: 'friends' }) },
    'GET /api/conversations': conversations,
    'GET /api/conversations/c1/messages': { body: { messages: [msg('m2', 'assistant', 'Shall I create it?', true)] } },
    'POST /api/conversations/c1/messages': (body) => {
      sent.push(body)
      if (down) return { status: 503, body: { error: { code: 'unavailable', message: 'busy' } } }
      return { body: { messages: [msg('m3', 'user', 'ok'), msg('m4', 'assistant', 'Done.')], created_goals: [] } }
    },
  })
  renderApp('/chat/c1', { token: 't' })
  const who = await screen.findByRole('group', { name: 'Who sees this goal' })
  expect(within(who).getByRole('button', { name: 'Friends' })).toHaveAttribute('aria-pressed', 'true')
  await userEvent.click(within(who).getByRole('button', { name: 'Only me' }))
  await userEvent.type(screen.getByLabelText('Message'), 'ok{Enter}')
  down = false
  await userEvent.click(await screen.findByRole('button', { name: 'Retry' }))
  await screen.findByText('Done.')
  // The coach answered without its question: the choice still holds.
  await userEvent.type(screen.getByLabelText('Message'), 'thanks{Enter}')
  await waitFor(() => expect(sent).toHaveLength(3))
  expect(sent).toEqual([
    { content: 'ok', visibility: 'me' },
    { content: 'ok', visibility: 'me' },
    { content: 'thanks', visibility: 'me' },
  ])
})

it('forgets the choice once the goal is made, also when the user has left the chat', async () => {
  let answer = () => {}
  const asked = msg('m2', 'assistant', 'Shall I create it?', true)
  mockFetch({
    'GET /api/me': { body: userFixture({ goal_visibility: 'me' }) },
    'GET /api/conversations': conversations,
    'GET /api/conversations/c1/messages': { body: { messages: [asked] } },
    'GET /api/goals': { body: { goals: [] } },
    'POST /api/conversations/c1/messages': async () => {
      await new Promise<void>((done) => (answer = done))
      const next = msg('m4', 'assistant', 'Made. And shall I create the next?', true)
      return { body: { messages: [msg('m3', 'user', 'Yes'), next], created_goals: [goal({ id: 'g9' })] } }
    },
  })
  const { router } = renderApp('/chat/c1', { token: 't' })
  const pressed = async (name: string) =>
    within(await screen.findByRole('group', { name: 'Who sees this goal' }))
      .getByRole('button', { name })
      .getAttribute('aria-pressed')
  expect(await pressed('Only me')).toBe('true')
  await userEvent.click(screen.getByRole('button', { name: 'Everyone' }))
  // Leaving and coming back keeps it while there is no goal yet.
  await act(() => router.navigate('/'))
  await act(() => router.navigate('/chat/c1'))
  expect(await pressed('Everyone')).toBe('true')
  await userEvent.click(screen.getByRole('button', { name: 'Yes, create goal' }))
  await act(() => router.navigate('/'))
  await act(async () => answer())
  await act(() => router.navigate('/chat/c1'))
  expect(await screen.findByText(/the next/)).toBeInTheDocument()
  expect(await pressed('Only me')).toBe('true')
})

it('offers Yes / No under a proposal that just arrived', async () => {
  mockFetch({
    'GET /api/conversations': conversations,
    'GET /api/conversations/c1/messages': { body: { messages: [] } },
    'POST /api/conversations/c1/messages': {
      body: {
        messages: [
          msg('m1', 'user', 'I want to read'),
          msg('m2', 'assistant', 'Shall I create **Read 3 books**?', true),
        ],
        created_goals: [],
      },
    },
  })
  renderApp('/chat/c1', { token: 't' })
  await userEvent.type(await screen.findByLabelText('Message'), 'I want to read')
  await userEvent.click(screen.getByRole('button', { name: 'Send' }))
  const answers = await screen.findByRole('listitem', { name: 'Quick answers' })
  expect(within(answers).getByRole('button', { name: 'Yes, create goal' })).toBeInTheDocument()
})

it('sends once when tapped twice', async () => {
  let posts = 0
  mockFetch({
    'GET /api/conversations': conversations,
    'GET /api/conversations/c1/messages': { body: { messages: [] } },
    'POST /api/conversations/c1/messages': () => {
      posts++
      return {
        body: { messages: [msg('m1', 'user', 'run 10 km'), msg('m2', 'assistant', 'Nice.')], created_goals: [] },
      }
    },
  })
  renderApp('/chat/c1', { token: 't' })
  await userEvent.type(await screen.findByLabelText('Message'), 'run 10 km')
  const form = screen.getByLabelText('Message').closest('form')!
  act(() => {
    form.requestSubmit()
    form.requestSubmit()
  })
  expect(await screen.findByText('Nice.')).toBeInTheDocument()
  expect(posts).toBe(1)
  expect(screen.getByLabelText('Message')).toHaveValue('')
})
