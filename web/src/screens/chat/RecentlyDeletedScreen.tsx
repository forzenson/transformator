import { useDeleteConversationForever, useDeletedConversations, useRestoreConversation } from '../../api/hooks/chat'
import { Button } from '../../components/Button'
import { Screen } from '../../components/Screen'
import { ScreenHeader } from '../../components/ScreenHeader'
import { EmptyState, ErrorState, ErrorText, Loading } from '../../components/States'
import { confirmDeleteForever } from '../../lib/confirmDelete'
import { plural, t } from '../../lib/i18n'

const DAY = 24 * 60 * 60 * 1000

/** Days left before a chat deleted at `deletedAt` goes for good. */
function daysLeft(deletedAt: string, now = Date.now()) {
  return Math.max(0, Math.ceil((new Date(deletedAt).getTime() + 30 * DAY - now) / DAY))
}

/** Deleted chats wait here for 30 days: restore them or delete them for good. */
export function RecentlyDeletedScreen() {
  const deleted = useDeletedConversations()
  const restore = useRestoreConversation()
  const forever = useDeleteConversationForever()

  return (
    <Screen tone="aqua">
      <ScreenHeader title={t('Recently deleted')} back="/" />
      <div className="flex flex-col gap-pack">
        <p className="mb-2 px-1 text-body font-medium opacity-72">
          {t('Deleted chats stay here for 30 days, then they are deleted for good. Goals created in them always stay.')}
        </p>
        <ErrorText error={restore.error ?? forever.error} />
        {deleted.isPending ? (
          <Loading />
        ) : deleted.isError ? (
          <ErrorState error={deleted.error} onRetry={() => deleted.refetch()} />
        ) : deleted.data.length === 0 ? (
          <EmptyState title={t('Nothing here')}>{t('Chats you delete wait here for 30 days.')}</EmptyState>
        ) : (
          <ul className="flex flex-col gap-pack">
            {deleted.data.map((c) => {
              const title = c.title || t('New chat')
              const left = c.deleted_at ? daysLeft(c.deleted_at) : 30
              return (
                <li key={c.id} className="flex flex-col gap-4 rounded-card bg-white p-5">
                  <div className="min-w-0">
                    <p className="truncate text-action font-extrabold">{title}</p>
                    <p className="mt-0.5 text-body font-medium opacity-72">
                      {left > 0
                        ? t('Deleted for good in {days}', { days: plural(left, 'day') })
                        : t('Deleted for good today')}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="secondary"
                      disabled={restore.isPending || forever.isPending}
                      onClick={() => restore.mutate(c.id)}
                      aria-label={t('Restore {title}', { title })}
                    >
                      {t('Restore')}
                    </Button>
                    <Button
                      variant="danger"
                      disabled={restore.isPending || forever.isPending}
                      onClick={() => confirmDeleteForever(c) && forever.mutate(c.id)}
                      aria-label={t('Delete {title} for good', { title })}
                    >
                      {t('Delete for good')}
                    </Button>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </Screen>
  )
}
