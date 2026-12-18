import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it } from 'vitest'
import { mockFetch } from '../../test/fetch'
import { goal } from '../../test/fixtures'
import { renderApp } from '../../test/renderApp'

it('shows a card per goal the reply created, linking to the goal', async () => {
  const sent: unknown[] = []
  mockFetch({
    'GET /api/conversations': { body: { conversations: [{ id: 'c1', title: '', created_at: '2026-12-16T10:00:00Z' }] } },
    'GET /api/conversations/c1/messages': { body: { messages: [] } },
    'POST /api/conversations/c1/messages': (body) => {
      sent.push(body)
      return {
        body: {
          messages: [
            { id: 'm1', role: 'user', content: 'I want to run a 10k by June', created_at: '2026-12-16T10:00:01Z' },
            { id: 'm2', role: 'assistant', content: 'Nice! I added it as a goal.', created_at: '2026-12-16T10:00:02Z' },
          ],
          created_goals: [goal({ id: 'g1', title: 'Run a 10k', steps: ['Buy shoes.'] }), goal({ id: 'g2', title: 'Buy running shoes', target_date: null })],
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
  expect(cards[0]).toHaveAttribute('href', '/goals/g1')
  expect(within(cards[0]!).getByText('Run a 10k')).toBeInTheDocument()
  expect(within(cards[0]!).getByRole('list', { name: 'First steps' })).toHaveTextContent('Step 1. Buy shoes.')
  expect(within(cards[1]!).queryByRole('list')).not.toBeInTheDocument()
  expect(cards[1]).toHaveAttribute('href', '/goals/g2')
  expect(screen.getByLabelText('Message')).toHaveValue('')
})
