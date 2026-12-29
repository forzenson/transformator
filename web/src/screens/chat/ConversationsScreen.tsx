import { Trash2 } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import { useConversations, useCreateConversation } from '../../api/hooks/chat'
import { ActionBlock } from '../../components/ActionBlock'
import { IconButton } from '../../components/IconButton'
import { Screen } from '../../components/Screen'
import { ScreenHeader } from '../../components/ScreenHeader'
import { EmptyState, ErrorState, ErrorText, Loading } from '../../components/States'
import { LOCALE, plural } from '../../lib/format'
import { useTrashChat } from '../../lib/trashChat'

export function ConversationsScreen() {
  const conversations = useConversations()
  const create = useCreateConversation()
  const remove = useTrashChat()
  const navigate = useNavigate()

  const newChat = () =>
    create.mutate(undefined, { onSuccess: (c) => navigate(`/chat/${c.id}`, { viewTransition: true }) })

  return (
    <Screen tone="aqua">
      <ScreenHeader title="Coach" subtitle={conversations.data ? plural(conversations.data.length, 'chat') : null} />
      <ActionBlock label="New chat" tone="onyx" loading={create.isPending} onClick={newChat} />
      <div className="relative -mt-overlap flex flex-col gap-pack">
        <ErrorText error={create.error} />
        <ErrorText error={remove.error} />
        {conversations.isPending ? (
          <Loading />
        ) : conversations.isError ? (
          <ErrorState error={conversations.error} onRetry={() => conversations.refetch()} />
        ) : conversations.data.length === 0 ? (
          <EmptyState title="No chats yet">
            Tell the assistant what you want to achieve and it will turn it into goals.
          </EmptyState>
        ) : (
          <ul className="flex flex-col gap-pack">
            {conversations.data.map((c) => (
              <li key={c.id} className="flex items-center gap-2 rounded-card bg-white pr-3.5">
                <Link viewTransition to={`/chat/${c.id}`} className="block min-w-0 flex-1 rounded-card py-4 pl-5">
                  <p className="truncate text-action font-extrabold">{c.title || 'New chat'}</p>
                  <p className="mt-0.5 text-body font-medium opacity-72">
                    {new Date(c.created_at).toLocaleString(LOCALE, { dateStyle: 'medium', timeStyle: 'short' })}
                  </p>
                </Link>
                <IconButton
                  label={`Delete chat ${c.title || 'New chat'}`}
                  disabled={remove.isPending}
                  onClick={() => remove.trash(c)}
                  size="sm"
                >
                  <Trash2 aria-hidden="true" size={18} />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
        <Link
          to="/chats/deleted"
          viewTransition
          className="mt-2 inline-flex min-h-[46px] items-center self-center rounded-full border-[1.5px] border-onyx px-5 text-body font-bold transition active:scale-97"
        >
          Recently deleted
        </Link>
      </div>
    </Screen>
  )
}
