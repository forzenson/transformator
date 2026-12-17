import { Link, useNavigate } from 'react-router'
import { useConversations, useCreateConversation } from '../../api/hooks/chat'
import { Button } from '../../components/Button'
import { PageHeader } from '../../components/PageHeader'
import { EmptyState, ErrorState, ErrorText, Loading } from '../../components/States'
import { LOCALE } from '../../lib/format'

export function ConversationsScreen() {
  const conversations = useConversations()
  const create = useCreateConversation()
  const navigate = useNavigate()

  const newChat = () => create.mutate(undefined, { onSuccess: (c) => navigate(`/chat/${c.id}`) })
  const newChatButton = (
    <Button onClick={newChat} loading={create.isPending} className="min-h-9 px-3">
      New chat
    </Button>
  )

  return (
    <>
      <PageHeader title="Chat" actions={newChatButton} />
      <div className="p-4">
        <ErrorText error={create.error} />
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
              <li key={c.id}>
                <Link to={`/chat/${c.id}`} className="block px-4 py-3 hover:bg-slate-50">
                  <p className="truncate font-medium">{c.title || 'New chat'}</p>
                  <p className="text-xs text-slate-500">{new Date(c.created_at).toLocaleString(LOCALE)}</p>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  )
}
