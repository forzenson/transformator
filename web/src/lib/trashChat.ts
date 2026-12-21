import { useDeleteConversation, useRestoreConversation } from '../api/hooks/chat'
import type { Conversation } from '../api/types'
import { showToast } from './toast'

/**
 * Deleting a chat takes one tap: it goes to Recently deleted and a toast
 * offers Undo for a few seconds.
 */
export function useTrashChat() {
  const remove = useDeleteConversation()
  const restore = useRestoreConversation()
  const trash = (c: Pick<Conversation, 'id'>, onDone?: () => void) =>
    remove.mutate(c.id, {
      onSuccess: () => {
        onDone?.()
        showToast({
          text: 'Chat moved to Recently deleted',
          action: { label: 'Undo', run: () => restore.mutate(c.id) },
        })
      },
    })
  return { trash, isPending: remove.isPending, error: remove.error ?? restore.error }
}
