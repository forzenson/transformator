import { isApiError } from '../api/client'
import { useDeleteConversation, useRestoreConversation } from '../api/hooks/chat'
import type { Conversation } from '../api/types'
import { t } from './i18n'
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
          text: t('Chat moved to Recently deleted'),
          action: {
            label: t('Undo'),
            // The screen that deleted the chat may be gone by now: say it here.
            // A 404 means it is already back (another tab).
            run: () =>
              restore.mutateAsync(c.id).catch((e) => {
                if (!isApiError(e, 404))
                  showToast({ text: t("Couldn't restore the chat. Find it in Recently deleted.") })
              }),
          },
        })
      },
    })
  // A failed Undo speaks through its toast.
  return { trash, isPending: remove.isPending, error: remove.error }
}
