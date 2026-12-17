import type { Conversation } from '../api/types'

/** Asks before a chat goes; its goals stay. */
export function confirmDelete(c: Pick<Conversation, 'title'>): boolean {
  return window.confirm(
    `Delete the chat “${c.title || 'New chat'}”? Its messages are gone for good; the goals it created stay.`,
  )
}
