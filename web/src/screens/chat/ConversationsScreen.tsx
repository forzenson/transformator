import { Link, useNavigate } from 'react-router'
import { useConversations, useCreateConversation } from '../../api/hooks/chat'
import { Button } from '../../components/Button'
import { PageHeader } from '../../components/PageHeader'
import { EmptyState, ErrorState, ErrorText, Loading } from '../../components/States'
import { LOCALE } from '../../lib/format'
import { useTrashChat } from '../../lib/trashChat'

export function ConversationsScreen() {
  const conversations = useConversations()
  const create = useCreateConversation()
  const remove = useTrashChat()
  const navigate = useNavigate()

  const newChat = () => create.mutate(undefined, { onSuccess: (c) => navigate(`/chat/${c.id}`) })
  const newChatButton = (
    <Button onClick={newChat} loading={create.isPending} className="min-h-9 px-3">
      New chat
    </Button>
  )

  return (
    <>
      <PageHeader title="Coach" actions={newChatButton} />
      <div className="p-4">
        <ErrorText error={create.error} />
        <ErrorText error={remove.error} />
        {conversations.isPending ? (
          <Loading />
        ) : conversations.isError ? (
          <ErrorState error={conversations.error} onRetry={() => conversations.refetch()} />
        ) : conversations.data.length === 0 ? (
          <EmptyState title="No chats yet" action={newChatButton}>
            Tell the assistant what you want to achieve and it will turn it into goals.
          </EmptyState>
        ) : (
          <ul className="divide-y divide-slate-200 overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200">
            {conversations.data.map((c) => (
              <li key={c.id} className="flex items-center">
                <Link to={`/chat/${c.id}`} className="block min-w-0 flex-1 px-4 py-3 hover:bg-slate-50">
                  <p className="truncate font-medium">{c.title || 'New chat'}</p>
                  <p className="text-xs text-slate-500">{new Date(c.created_at).toLocaleString(LOCALE)}</p>
                </Link>
                <button
                  type="button"
                  aria-label={`Delete chat ${c.title || 'New chat'}`}
                  disabled={remove.isPending}
                  onClick={() => remove.trash(c)}
                  className="mr-2 min-h-11 min-w-11 rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                >
                  🗑
                </button>
              </li>
            ))}
          </ul>
        )}
        <Link
          to="/chats/deleted"
          className="mt-4 block text-center text-sm font-medium text-slate-500 hover:text-brand"
        >
          Recently deleted
        </Link>
      </div>
    </>
  )
}
