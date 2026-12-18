import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import {
  useConversations,
  useCreatedGoals,
  useDeleteConversation,
  useMessages,
  useSendMessage,
} from '../../api/hooks/chat'
import { GoalSteps } from '../../components/GoalSteps'
import { confirmDelete } from '../../lib/confirmDelete'
import type { Goal, Message } from '../../api/types'
import { Button } from '../../components/Button'
import { PageHeader } from '../../components/PageHeader'
import { EmptyState, ErrorState, ErrorText, Loading } from '../../components/States'
import { cn } from '../../lib/cn'
import { formatDate } from '../../lib/format'

export function ConversationScreen() {
  const { conversationId = '' } = useParams()
  const messages = useMessages(conversationId)
  const createdGoals = useCreatedGoals(conversationId).data ?? {}
  const send = useSendMessage(conversationId)
  const title = useConversations().data?.find((c) => c.id === conversationId)?.title || 'New chat'
  const remove = useDeleteConversation()
  const navigate = useNavigate()
  const onDelete = () =>
    confirmDelete({ title }) && remove.mutate(conversationId, { onSuccess: () => navigate('/', { replace: true }) })
  const [draft, setDraft] = useState('')
  const bottom = useRef<HTMLDivElement>(null)

  const count = messages.data?.length ?? 0
  useEffect(() => {
    bottom.current?.scrollIntoView?.({ block: 'end' })
  }, [count, send.isPending])

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    const content = draft.trim()
    if (!content || send.isPending) return
    send.mutate(content, { onSuccess: () => setDraft('') })
  }

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title={title}
        back="/"
        actions={
          <button
            type="button"
            aria-label="Delete chat"
            disabled={remove.isPending || send.isPending}
            onClick={onDelete}
            className="min-h-11 min-w-11 rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
          >
            🗑
          </button>
        }
      />
      <ErrorText error={remove.error} />
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {messages.isPending ? (
          <Loading />
        ) : messages.isError ? (
          <ErrorState error={messages.error} onRetry={() => messages.refetch()} />
        ) : count === 0 && !send.isPending ? (
          <EmptyState title="What do you want to achieve?">
            Tell the coach what you want, e.g. “I want to run a 10k by June”. It checks that the goal is realistic,
            sets its points and adds it to My Goals.
          </EmptyState>
        ) : (
          <ol className="flex flex-col gap-3">
            {messages.data.map((m) => (
              <li key={m.id} className="flex flex-col gap-2">
                <Bubble message={m} />
                {createdGoals[m.id]?.map((g) => <CreatedGoalCard key={g.id} goal={g} />)}
              </li>
            ))}
            {send.isPending ? (
              <>
                <li>
                  <Bubble message={{ role: 'user', content: send.variables }} pending />
                </li>
                <li className="text-sm text-slate-400" role="status">
                  Assistant is thinking…
                </li>
              </>
            ) : null}
          </ol>
        )}
        <div ref={bottom} />
      </div>
      <form onSubmit={onSubmit} className="flex items-end gap-2 border-t border-slate-200 bg-white p-3">
        <label htmlFor="composer" className="sr-only">
          Message
        </label>
        <textarea
          id="composer"
          rows={1}
          value={draft}
          maxLength={4000}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              e.currentTarget.form?.requestSubmit()
            }
          }}
          placeholder="Message the assistant"
          className="max-h-32 min-h-11 flex-1 resize-none rounded-xl border border-slate-300 px-3 py-2.5 text-base focus:border-brand focus:outline-none"
        />
        <Button type="submit" disabled={!draft.trim()} loading={send.isPending}>
          Send
        </Button>
      </form>
      {send.isError ? (
        <div className="bg-white px-3 pb-2">
          <ErrorText error={send.error} />
        </div>
      ) : null}
    </div>
  )
}

function Bubble({ message, pending }: { message: Pick<Message, 'role' | 'content'>; pending?: boolean }) {
  const mine = message.role === 'user'
  return (
    <div
      className={cn(
        'max-w-[85%] whitespace-pre-wrap rounded-2xl px-3.5 py-2 text-[15px]',
        mine ? 'self-end rounded-br-sm bg-brand text-white' : 'self-start rounded-bl-sm bg-white ring-1 ring-slate-200',
        pending && 'opacity-60',
      )}
    >
      {message.content}
    </div>
  )
}

function CreatedGoalCard({ goal }: { goal: Goal }) {
  return (
    <Link
      to={`/goals/${goal.id}`}
      className="self-start rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm"
      data-testid="created-goal"
    >
      <span className="block text-xs font-medium text-emerald-700">
        Achievement created{goal.points > 0 ? ` · ${goal.points} pts` : ''}
      </span>
      <span className="block font-medium text-slate-900">{goal.title}</span>
      {goal.target_date ? <span className="block text-xs text-slate-600">Target {formatDate(goal.target_date)}</span> : null}
      <GoalSteps steps={goal.steps} className="mt-1.5 flex flex-col gap-1" />
    </Link>
  )
}
