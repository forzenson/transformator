import type { Conversation } from '../api/types'
import { t } from './i18n'

/** Asks before a chat in Recently deleted goes for good; its goals stay. */
export function confirmDeleteForever(c: Pick<Conversation, 'title'>): boolean {
  return window.confirm(
    t("Delete the chat “{title}” for good? Its messages can't be restored; the goals it created stay.", {
      title: c.title || t('New chat'),
    }),
  )
}
