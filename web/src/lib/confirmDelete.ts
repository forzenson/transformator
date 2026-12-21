import type { Conversation } from '../api/types'

/** Asks before a chat in Recently deleted goes for good; its goals stay. */
export function confirmDeleteForever(c: Pick<Conversation, 'title'>): boolean {
  return window.confirm(
    `Delete the chat “${c.title || 'New chat'}” for good? Its messages can't be restored; the goals it created stay.`,
  )
}
