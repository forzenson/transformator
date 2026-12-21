import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { mockFetch } from '../../test/fetch'
import { renderApp } from '../../test/renderApp'

const chats = [
  { id: 'c1', title: 'Running', created_at: '2026-12-16T10:00:00Z' },
  { id: 'c2', title: 'Books', created_at: '2026-12-15T10:00:00Z' },
]

it('deletes a chat with one tap and brings it back with Undo', async () => {
  let deleted = ''
  const calls: string[] = []
  mockFetch({
    'GET /api/conversations': () => ({ body: { conversations: chats.filter((c) => c.id !== deleted) } }),
    'DELETE /api/conversations/c1': () => {
      calls.push('delete')
      deleted = 'c1'
      return { status: 204 }
    },
    'POST /api/conversations/c1/restore': () => {
      calls.push('restore')
      deleted = ''
      return { body: chats[0] }
    },
    'GET /api/conversations/deleted': { body: { conversations: [] } },
  })
  const confirm = vi.spyOn(window, 'confirm')

  renderApp('/', { token: 't' })
  await userEvent.click(await screen.findByRole('button', { name: 'Delete chat Running' }))
  await vi.waitFor(() => expect(screen.queryByText('Running')).not.toBeInTheDocument())
  expect(confirm).not.toHaveBeenCalled()
  const toast = screen.getByRole('status', { name: 'Notice' })
  expect(toast).toHaveTextContent('Chat moved to Recently deleted')
  await userEvent.click(within(toast).getByRole('button', { name: 'Undo' }))
  expect(await screen.findByText('Running')).toBeInTheDocument()
  expect(calls).toEqual(['delete', 'restore'])
  expect(screen.getByRole('status', { name: 'Notice' })).toBeEmptyDOMElement()
})

it('lists recently deleted chats to restore or delete for good', async () => {
  const deletedAt = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString()
  let trash = [
    { ...chats[0]!, deleted_at: deletedAt },
    { ...chats[1]!, deleted_at: deletedAt },
  ]
  const calls: string[] = []
  mockFetch({
    'GET /api/conversations/deleted': () => ({ body: { conversations: trash } }),
    'GET /api/conversations': { body: { conversations: [] } },
    'POST /api/conversations/c1/restore': () => {
      calls.push('restore c1')
      trash = trash.filter((c) => c.id !== 'c1')
      return { body: chats[0] }
    },
    'DELETE /api/conversations/c2/forever': () => {
      calls.push('forever c2')
      trash = trash.filter((c) => c.id !== 'c2')
      return { status: 204 }
    },
  })
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)

  renderApp('/', { token: 't' })
  await userEvent.click(await screen.findByRole('link', { name: 'Recently deleted' }))
  expect(await screen.findByText('Running')).toBeInTheDocument()
  expect(screen.getAllByText('Deleted for good in 28 days')).toHaveLength(2)

  await userEvent.click(screen.getByRole('button', { name: 'Restore Running' }))
  await vi.waitFor(() => expect(screen.queryByText('Running')).not.toBeInTheDocument())
  const forever = screen.getByRole('button', { name: 'Delete Books for good' })
  await userEvent.click(forever)
  expect(calls).toEqual(['restore c1'])
  await userEvent.click(forever)
  expect(confirm).toHaveBeenCalledTimes(2)
  expect(await screen.findByText('Nothing here')).toBeInTheDocument()
  expect(calls).toEqual(['restore c1', 'forever c2'])
})

it('deletes the open chat, goes back to the list, and says when Undo fails there', async () => {
  let deleted = ''
  mockFetch({
    'GET /api/conversations': () => ({ body: { conversations: chats.filter((c) => c.id !== deleted) } }),
    'GET /api/conversations/c1/messages': { body: { messages: [] } },
    'GET /api/conversations/deleted': { body: { conversations: [] } },
    'DELETE /api/conversations/c1': () => {
      deleted = 'c1'
      return { status: 204 }
    },
    'POST /api/conversations/c1/restore': { status: 500, body: { error: { code: 'internal', message: 'boom' } } },
  })
  renderApp('/chat/c1', { token: 't' })
  await userEvent.click(await screen.findByRole('button', { name: 'Delete chat' }))
  expect(await screen.findByText('Books')).toBeInTheDocument()
  expect(screen.queryByText('Running')).not.toBeInTheDocument()
  const toast = screen.getByRole('status', { name: 'Notice' })
  await userEvent.click(within(toast).getByRole('button', { name: 'Undo' }))
  expect(await within(toast).findByText("Couldn't restore the chat. Find it in Recently deleted.")).toBeInTheDocument()
})

it('treats a chat already deleted elsewhere as deleted', async () => {
  mockFetch({
    'GET /api/conversations': { body: { conversations: chats } },
    'DELETE /api/conversations/c1': {
      status: 404,
      body: { error: { code: 'not_found', message: 'no such conversation' } },
    },
  })
  renderApp('/', { token: 't' })
  await userEvent.click(await screen.findByRole('button', { name: 'Delete chat Running' }))
  await vi.waitFor(() => expect(screen.queryByText('Running')).not.toBeInTheDocument())
  expect(screen.queryByText('no such conversation')).not.toBeInTheDocument()
})
