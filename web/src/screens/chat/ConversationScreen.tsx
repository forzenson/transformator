import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import {
  useConversations,
  useCreatedGoals,
  useDeleteConversation,
  useMessages,
  useSendMessage,
} from '../../api/hooks/chat'
import { GoalSteps } from '../../components/GoalSteps'
import { useDictation } from '../../lib/dictation'
import { confirmDelete } from '../../lib/confirmDelete'
import type { Goal, Message } from '../../api/types'
import { Button } from '../../components/Button'
import { PageHeader } from '../../components/PageHeader'
import { EmptyState, ErrorState, ErrorText, Loading } from '../../components/States'
import { cn } from '../../lib/cn'
import { formatDate } from '../../lib/format'

/** A fresh thread per chat: a pending or failed send never shows in another. */
export function ConversationRoute() {
  const { conversationId = '' } = useParams()
  return <ConversationScreen key={conversationId} />
}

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
  const dictation = useDictation(setDraft)
  const bottom = useRef<HTMLDivElement>(null)

  const count = messages.data?.length ?? 0
  useEffect(() => {
    bottom.current?.scrollIntoView?.({ block: 'end' })
  }, [count, send.isPending, send.isError])

  // The text leaves the composer at once and shows in the thread; a failed
  // send keeps it there with Retry (the server forgets an unanswered message).
  // A second tap in the same frame sees the old render; the ref does not.
  const inFlight = useRef(false)
  const busy = send.isPending || send.isError
  function post(content: string) {
    if (inFlight.current) return
    inFlight.current = true
    dictation.abort()
    send.mutate(content, {
      onSettled: () => {
        inFlight.current = false
      },
    })
  }
  function sendText(text: string): boolean {
    const content = text.trim()
    if (!content || busy || inFlight.current) return false
    post(content)
    return true
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (sendText(draft)) setDraft('')
  }

  const last = messages.data?.[count - 1]
  const offerAnswers = !!last && last.role === 'assistant' && last.proposal && !busy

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
        ) : count === 0 && !busy ? (
          <EmptyState title="What do you want to achieve?">
            Tell the coach what you want, e.g. “I want to run a 10k by June”. It checks that the goal is realistic, sets
            its points and adds it to My Goals.
          </EmptyState>
        ) : (
          <ol className="flex flex-col gap-3">
            {messages.data.map((m) => (
              <li key={m.id} className="flex flex-col gap-2">
                <Bubble message={m} />
                {createdGoals[m.id]?.map((g) => (
                  <CreatedGoalCard key={g.id} goal={g} />
                ))}
              </li>
            ))}
            {offerAnswers ? (
              <li className="flex flex-wrap gap-2" aria-label="Quick answers">
                <Button onClick={() => sendText(YES)}>{YES}</Button>
                <Button variant="secondary" onClick={() => sendText(NO)}>
                  {NO}
                </Button>
              </li>
            ) : null}
            {send.isPending || send.isError ? (
              <li className="flex flex-col gap-2">
                <Bubble message={{ role: 'user', content: send.variables ?? '' }} failed={send.isError} />
                {send.isPending ? (
                  <span className="flex items-center gap-2 text-sm text-slate-500" role="status">
                    <span className="flex gap-1" aria-hidden="true">
                      <span className="size-1.5 animate-bounce rounded-full bg-slate-400" />
                      <span className="size-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:150ms]" />
                      <span className="size-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:300ms]" />
                    </span>
                    Coach is typing…
                  </span>
                ) : (
                  <div className="flex flex-col items-end gap-2" role="group" aria-label="Not sent">
                    <ErrorText error={send.error} />
                    <div className="flex gap-2">
                      <Button
                        variant="ghost"
                        onClick={() => {
                          dictation.abort()
                          setDraft(send.variables ?? '')
                          send.reset()
                        }}
                      >
                        Edit
                      </Button>
                      <Button variant="secondary" onClick={() => post(send.variables ?? '')}>
                        Retry
                      </Button>
                    </div>
                  </div>
                )}
              </li>
            ) : null}
          </ol>
        )}
        <div ref={bottom} />
      </div>
      <p className="bg-white px-3 text-sm text-red-600 empty:hidden" role="alert">
        {dictation.error}
      </p>
      <form onSubmit={onSubmit} className="flex items-end gap-2 border-t border-slate-200 bg-white p-3">
        <label htmlFor="composer" className="sr-only">
          Message
        </label>
        <textarea
          id="composer"
          rows={1}
          value={draft}
          maxLength={4000}
          onChange={(e) => {
            // Typing takes over from dictation, which would overwrite it.
            if (dictation.listening) dictation.abort()
            setDraft(e.target.value)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              e.currentTarget.form?.requestSubmit()
            }
          }}
          placeholder={dictation.listening ? 'Listening…' : 'Message the coach'}
          className="max-h-32 min-h-11 flex-1 resize-none rounded-xl border border-slate-300 px-3 py-2.5 text-base focus:border-brand focus:outline-none"
        />
        {dictation.supported ? (
          <button
            type="button"
            aria-label="Dictate"
            aria-pressed={dictation.listening}
            onClick={() => (dictation.listening ? dictation.stop() : dictation.start(draft))}
            className={cn(
              'min-h-11 min-w-11 rounded-xl text-lg ring-1',
              dictation.listening ? 'animate-pulse bg-red-50 text-red-600 ring-red-300' : 'bg-white ring-slate-300',
            )}
          >
            🎤
          </button>
        ) : null}
        <Button type="submit" disabled={!draft.trim() || busy}>
          Send
        </Button>
      </form>
    </div>
  )
}

// The Markdown renderer is a large library: it loads with the first chat
// opened, and the plain text shows until it is there.
const Markdown = lazy(() => import('../../components/Markdown').then((m) => ({ default: m.Markdown })))

const YES = 'Yes, create goal'
const NO = 'No, I want to change something'

function Bubble({ message, failed }: { message: Pick<Message, 'role' | 'content'>; failed?: boolean }) {
  const mine = message.role === 'user'
  return (
    <div
      className={cn(
        'max-w-[85%] rounded-2xl px-3.5 py-2 text-[15px]',
        mine
          ? cn('self-end whitespace-pre-wrap rounded-br-sm text-white', failed ? 'bg-brand/60' : 'bg-brand')
          : 'self-start rounded-bl-sm bg-white ring-1 ring-slate-200',
      )}
    >
      {mine ? (
        message.content
      ) : (
        <Suspense fallback={<span className="whitespace-pre-wrap">{message.content}</span>}>
          <Markdown text={message.content} />
        </Suspense>
      )}
    </div>
  )
}

function CreatedGoalCard({ goal }: { goal: Goal }) {
  return (
    <div
      className="flex max-w-[85%] flex-col self-start rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm"
      data-testid="created-goal"
    >
      <span className="block text-xs font-medium text-emerald-700">
        Achievement created{goal.points > 0 ? ` · ${goal.points} pts` : ''}
      </span>
      <span className="block font-medium text-slate-900">{goal.title}</span>
      {goal.target_date ? (
        <span className="block text-xs text-slate-600">Target {formatDate(goal.target_date)}</span>
      ) : null}
      <GoalSteps steps={goal.steps} className="mt-1.5 flex flex-col gap-1" />
      <Link
        to={`/goals/${goal.id}`}
        className="mt-2 self-start rounded-lg bg-white px-3 py-1.5 text-sm font-medium text-brand ring-1 ring-emerald-200"
      >
        Open goal
      </Link>
    </div>
  )
}
