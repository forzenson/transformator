import { useDeleteConversationForever, useDeletedConversations, useRestoreConversation } from '../../api/hooks/chat'
import { Button } from '../../components/Button'
import { PageHeader } from '../../components/PageHeader'
import { EmptyState, ErrorState, ErrorText, Loading } from '../../components/States'
import { confirmDeleteForever } from '../../lib/confirmDelete'
import { plural } from '../../lib/format'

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
    <>
      <PageHeader title="Recently deleted" back="/" />
      <div className="flex flex-col gap-3 p-4">
        <p className="text-sm text-slate-500">
          Deleted chats stay here for 30 days, then they are deleted for good. Goals created in them always stay.
        </p>
        <ErrorText error={restore.error ?? forever.error} />
        {deleted.isPending ? (
          <Loading />
        ) : deleted.isError ? (
          <ErrorState error={deleted.error} onRetry={() => deleted.refetch()} />
        ) : deleted.data.length === 0 ? (
          <EmptyState title="Nothing here">Chats you delete wait here for 30 days.</EmptyState>
        ) : (
          <ul className="divide-y divide-slate-200 overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200">
            {deleted.data.map((c) => {
              const title = c.title || 'New chat'
              const left = c.deleted_at ? daysLeft(c.deleted_at) : 30
              return (
                <li key={c.id} className="flex flex-col gap-2 px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{title}</p>
                    <p className="text-xs text-slate-500">
                      {left > 0 ? `Deleted for good in ${plural(left, 'day')}` : 'Deleted for good today'}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      variant="secondary"
                      className="min-h-9 px-3"
                      disabled={restore.isPending || forever.isPending}
                      onClick={() => restore.mutate(c.id)}
                      aria-label={`Restore ${title}`}
                    >
                      Restore
                    </Button>
                    <Button
                      variant="danger"
                      className="min-h-9 px-3"
                      disabled={restore.isPending || forever.isPending}
                      onClick={() => confirmDeleteForever(c) && forever.mutate(c.id)}
                      aria-label={`Delete ${title} for good`}
                    >
                      Delete for good
                    </Button>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </>
  )
}
