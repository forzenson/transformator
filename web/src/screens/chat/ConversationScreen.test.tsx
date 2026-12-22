import { act, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import type { Message } from '../../api/types'
import { mockFetch } from '../../test/fetch'
import { goal } from '../../test/fixtures'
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

it('dictates into the composer without sending, and hides the mic without support', async () => {
  const instances: FakeRecognition[] = []
  class FakeRecognition {
    lang = ''
    interimResults = false
    continuous = false
    onresult: ((e: { results: { transcript: string }[][] }) => void) | null = null
    onerror: ((e: { error: string }) => void) | null = null
    onend: (() => void) | null = null
    start = vi.fn()
    stop = vi.fn(() => this.onend?.())
    abort = vi.fn(() => this.onend?.())
    constructor() {
      instances.push(this)
    }
  }
  vi.stubGlobal('webkitSpeechRecognition', FakeRecognition)
  const fetch = mockFetch({
    'GET /api/conversations': conversations,
    'GET /api/conversations/c1/messages': { body: { messages: [] } },
  })
  renderApp('/chat/c1', { token: 't' })
  await userEvent.type(await screen.findByLabelText('Message'), 'Goal:')
  await userEvent.click(screen.getByRole('button', { name: 'Dictate' }))
  expect(instances).toHaveLength(1)
  act(() => instances[0]!.onresult!({ results: [[{ transcript: 'run 10 km' }], [{ transcript: ' by March' }]] }))
  expect(screen.getByLabelText('Message')).toHaveValue('Goal: run 10 km by March')
  expect(screen.getByRole('button', { name: 'Dictate' })).toHaveAttribute('aria-pressed', 'true')
  await userEvent.click(screen.getByRole('button', { name: 'Dictate' }))
  expect(screen.getByRole('button', { name: 'Dictate' })).toHaveAttribute('aria-pressed', 'false')
  expect(fetch.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false)

  // Typing while listening stops dictation, so it cannot overwrite the text.
  await userEvent.click(screen.getByRole('button', { name: 'Dictate' }))
  const second = instances[1]!
  await userEvent.type(screen.getByLabelText('Message'), '!')
  expect(second.abort).toHaveBeenCalled()
  expect(second.onresult).toBeNull()
  expect(screen.getByRole('button', { name: 'Dictate' })).toHaveAttribute('aria-pressed', 'false')
  expect(screen.getByLabelText('Message')).toHaveValue('Goal: run 10 km by March!')
})

it('shows no mic where the browser cannot dictate', async () => {
  mockFetch({
    'GET /api/conversations': conversations,
    'GET /api/conversations/c1/messages': { body: { messages: [] } },
  })
  renderApp('/chat/c1', { token: 't' })
  await screen.findByLabelText('Message')
  expect(screen.queryByRole('button', { name: 'Dictate' })).not.toBeInTheDocument()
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

it('sends once when tapped twice, and drops what dictation still hears after Send', async () => {
  const instances: { onresult: ((e: unknown) => void) | null; abort: () => void }[] = []
  class FakeRecognition {
    lang = ''
    interimResults = false
    continuous = false
    onresult: ((e: unknown) => void) | null = null
    onerror = null
    onend: (() => void) | null = null
    start = vi.fn()
    stop = vi.fn()
    abort = vi.fn(() => this.onend?.())
    constructor() {
      instances.push(this)
    }
  }
  vi.stubGlobal('webkitSpeechRecognition', FakeRecognition)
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
  await userEvent.click(await screen.findByRole('button', { name: 'Dictate' }))
  const rec = instances[0]!
  const onresult = rec.onresult!
  act(() => onresult({ results: [[{ transcript: 'run 10 km' }]] }))
  const form = screen.getByLabelText('Message').closest('form')!
  act(() => {
    form.requestSubmit()
    form.requestSubmit()
  })
  // A late result after Send must not refill the composer: the browser has
  // no handler left to call.
  expect(rec.abort).toHaveBeenCalled()
  expect(rec.onresult).toBeNull()
  expect(await screen.findByText('Nice.')).toBeInTheDocument()
  expect(posts).toBe(1)
  expect(screen.getByLabelText('Message')).toHaveValue('')
})
