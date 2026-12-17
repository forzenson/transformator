import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { mockFetch } from '../../test/fetch'
import { renderApp } from '../../test/renderApp'

const chats = [
  { id: 'c1', title: 'Running', created_at: '2026-12-16T10:00:00Z' },
  { id: 'c2', title: 'Books', created_at: '2026-12-15T10:00:00Z' },
]

it('deletes a chat from the list after asking', async () => {
  let deleted = ''
  mockFetch({
    'GET /api/conversations': () => ({ body: { conversations: chats.filter((c) => c.id !== deleted) } }),
    'DELETE /api/conversations/c1': () => {
      deleted = 'c1'
      return { status: 204 }
    },
  })
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)

  renderApp('/', { token: 't' })
  const button = await screen.findByRole('button', { name: 'Delete chat Running' })
  await userEvent.click(button)
  expect(deleted).toBe('')
  await userEvent.click(button)
  expect(confirm).toHaveBeenCalledTimes(2)
  await vi.waitFor(() => expect(screen.queryByText('Running')).not.toBeInTheDocument())
  expect(screen.getByText('Books')).toBeInTheDocument()
})

it('deletes the open chat and goes back to the list', async () => {
  let deleted = ''
  mockFetch({
    'GET /api/conversations': () => ({ body: { conversations: chats.filter((c) => c.id !== deleted) } }),
    'GET /api/conversations/c1/messages': { body: { messages: [] } },
    'DELETE /api/conversations/c1': () => {
      deleted = 'c1'
      return { status: 204 }
    },
  })
  vi.spyOn(window, 'confirm').mockReturnValue(true)

  renderApp('/chat/c1', { token: 't' })
  await userEvent.click(await screen.findByRole('button', { name: 'Delete chat' }))
  expect(await screen.findByText('Books')).toBeInTheDocument()
  expect(screen.queryByText('Running')).not.toBeInTheDocument()
})

it('treats a chat already deleted elsewhere as deleted', async () => {
  mockFetch({
    'GET /api/conversations': { body: { conversations: chats } },
    'DELETE /api/conversations/c1': {
      status: 404,
      body: { error: { code: 'not_found', message: 'no such conversation' } },
    },
  })
  vi.spyOn(window, 'confirm').mockReturnValue(true)

  renderApp('/', { token: 't' })
  await userEvent.click(await screen.findByRole('button', { name: 'Delete chat Running' }))
  await vi.waitFor(() => expect(screen.queryByText('Running')).not.toBeInTheDocument())
  expect(screen.queryByText('no such conversation')).not.toBeInTheDocument()
})
