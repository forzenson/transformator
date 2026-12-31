import { ArrowUp, Trash2 } from 'lucide-react'
import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { useMe } from '../../api/hooks/auth'
import { keys } from '../../api/keys'
import {
  useChosenVisibility,
  useConversations,
  useCreatedGoals,
  useMessages,
  useSendMessage,
  type OutgoingMessage,
} from '../../api/hooks/chat'
import { GoalSteps } from '../../components/GoalSteps'
import { useTrashChat } from '../../lib/trashChat'
import type { Goal, Message } from '../../api/types'
import { Button } from '../../components/Button'
import { IconButton } from '../../components/IconButton'
import { Screen } from '../../components/Screen'
import { BackLink } from '../../components/ScreenHeader'
import { EmptyState, ErrorState, ErrorText, Loading } from '../../components/States'
import { VisibilityPicker } from '../../components/VisibilityPicker'
import { cn } from '../../lib/cn'
import { formatDate } from '../../lib/format'
import { lessMotion } from '../../lib/motion'
import { categoryTone, tones } from '../../lib/tones'
import { visibilityOf } from '../../lib/visibility'
import { t } from '../../lib/i18n'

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
  const title = useConversations().data?.find((c) => c.id === conversationId)?.title || t('New chat')
  const remove = useTrashChat()
  const navigate = useNavigate()
  const onDelete = () =>
    remove.trash({ id: conversationId }, () => navigate('/', { replace: true, viewTransition: true }))
  const [draft, setDraft] = useState('')
  const bottom = useRef<HTMLDivElement>(null)

  const count = messages.data?.length ?? 0
  // The chat as it opened. What comes later moves in, except the user's own
  // messages: those did when they were sent.
  const [opened, setOpened] = useState<Set<string> | null>(null)
  if (!opened && messages.data) setOpened(new Set(messages.data.map((m) => m.id)))
  const arrived = (m: Message) => !!opened && !opened.has(m.id) && m.role === 'assistant'

  const scrolledOnce = useRef(false)
  useEffect(() => {
    bottom.current?.scrollIntoView?.({
      block: 'end',
      behavior: scrolledOnce.current && !lessMotion() ? 'smooth' : 'auto',
    })
    if (count > 0) scrolledOnce.current = true
  }, [count, send.isPending, send.isError])

  const busy = send.isPending || send.isError
  const last = messages.data?.[count - 1]
  const offerAnswers = !!last && last.role === 'assistant' && last.proposal && !busy
  // Until chosen here, the one from the Profile.
  const usual = useMe().data?.goal_visibility
  const [chosen, setVisibility] = useChosenVisibility(conversationId)
  const visibility = chosen ?? usual

  // The text leaves the composer at once and shows in the thread; a failed
  // send keeps it there with Retry (the server forgets an unanswered message).
  // A second tap in the same frame sees the old render; the ref does not.
  const inFlight = useRef(false)
  function post(message: OutgoingMessage) {
    if (inFlight.current) return
    inFlight.current = true
    send.mutate(message, {
      onSettled: () => {
        inFlight.current = false
      },
    })
  }
  function sendText(text: string): boolean {
    const content = text.trim()
    if (!content || busy || inFlight.current) return false
    // Typed or tapped, a yes creates the goal as chosen here, also when the
    // coach has said something else since.
    const who = offerAnswers ? visibility : chosen
    post(who ? { content, visibility: who } : { content })
    return true
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (sendText(draft)) setDraft('')
  }

  return (
    <Screen tone="aqua" fill>
      <header className="flex items-center gap-3 pt-[calc(16px+env(safe-area-inset-top))] pb-3">
        <BackLink to="/" />
        <h1 className="min-w-0 flex-1 truncate text-goal-sm font-extrabold">{title}</h1>
        <IconButton label={t('Delete chat')} disabled={remove.isPending || send.isPending} onClick={onDelete}>
          <Trash2 aria-hidden="true" size={20} />
        </IconButton>
      </header>
      <ErrorText error={remove.error} />
      <div className="-mx-gutter min-h-0 flex-1 overflow-y-auto px-gutter pb-3">
        {messages.isPending ? (
          <Loading />
        ) : messages.isError ? (
          <ErrorState error={messages.error} onRetry={() => messages.refetch()} />
        ) : count === 0 && !busy ? (
          <EmptyState title={t('What do you want to achieve?')}>
            {t(
              'Tell the coach what you want, e.g. “I want to run a 10k by June”. It checks that the goal is realistic, sets its points and adds it to My Goals.',
            )}
          </EmptyState>
        ) : (
          <ol className="flex flex-col gap-pack">
            {messages.data.map((m) => (
              <li key={m.id} className="flex flex-col gap-2">
                <Bubble message={m} rises={arrived(m)} />
                {createdGoals[m.id]?.map((g) => (
                  <CreatedGoalCard key={g.id} goal={g} rises={arrived(m)} />
                ))}
              </li>
            ))}
            {offerAnswers ? (
              <li
                className={cn('flex flex-col gap-3 py-1', arrived(last) && 'animate-rise [animation-delay:80ms]')}
                aria-label={t('Quick answers')}
              >
                {visibility ? (
                  <VisibilityPicker label={t('Who sees this goal')} value={visibility} onChange={setVisibility} />
                ) : null}
                <div className="flex flex-wrap gap-2">
                  <Button variant="answer" onClick={() => sendText(t('Yes, create goal'))}>
                    {t('Yes, create goal')}
                  </Button>
                  <Button variant="answer" onClick={() => sendText(t('No, I want to change something'))}>
                    {t('No, I want to change something')}
                  </Button>
                </div>
              </li>
            ) : null}
            {send.isPending || send.isError ? (
              <li className="flex animate-rise flex-col gap-2">
                <Bubble message={{ role: 'user', content: send.variables?.content ?? '' }} failed={send.isError} />
                {send.isPending ? (
                  <span className="flex items-center gap-2 px-1 py-2 text-body font-semibold" role="status">
                    <span className="flex gap-1" aria-hidden="true">
                      <span className="size-2 animate-bounce rounded-full bg-onyx" />
                      <span className="size-2 animate-bounce rounded-full bg-onyx [animation-delay:150ms]" />
                      <span className="size-2 animate-bounce rounded-full bg-onyx [animation-delay:300ms]" />
                    </span>
                    {t('Coach is typing…')}
                  </span>
                ) : (
                  <div className="flex flex-col items-end gap-2" role="group" aria-label={t('Not sent')}>
                    <ErrorText error={send.error} />
                    <div className="flex gap-2">
                      <Button
                        variant="ghost"
                        onClick={() => {
                          setDraft(send.variables?.content ?? '')
                          send.reset()
                        }}
                      >
                        {t('Edit')}
                      </Button>
                      <Button variant="secondary" onClick={() => send.variables && post(send.variables)}>
                        {t('Retry')}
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
      <form onSubmit={onSubmit} className="flex items-end gap-1.5">
        <label htmlFor="composer" className="sr-only">
          {t('Message')}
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
          placeholder={t('Message the coach')}
          className="field-sizing-content max-h-32 min-h-[52px] min-w-0 flex-1 resize-none rounded-field border-[1.5px] border-onyx bg-white px-5 py-3.5 text-base leading-snug font-medium placeholder:text-onyx/60"
        />
        <IconButton
          type="submit"
          label={t('Send')}
          disabled={!draft.trim() || busy}
          size="lg"
          className="border-onyx bg-onyx text-white disabled:opacity-50"
        >
          <ArrowUp aria-hidden="true" size={22} />
        </IconButton>
      </form>
    </Screen>
  )
}

// The Markdown renderer is a large library: it loads with the first chat
// opened, and the plain text shows until it is there.
const Markdown = lazy(() => import('../../components/Markdown').then((m) => ({ default: m.Markdown })))

type BubbleProps = {
  message: Pick<Message, 'role' | 'content'>
  failed?: boolean
  /** It has just arrived. */ rises?: boolean
}

function Bubble({ message, failed, rises }: BubbleProps) {
  const mine = message.role === 'user'
  return (
    <div
      className={cn(
        'max-w-[88%] rounded-field px-4 py-3 text-body font-medium wrap-break-word',
        rises && 'animate-rise',
        mine
          ? cn('self-end rounded-br-md bg-onyx whitespace-pre-wrap text-white', failed && 'opacity-72')
          : 'self-start rounded-bl-md bg-white',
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

function CreatedGoalCard({ goal: created, rises }: { goal: Goal; rises: boolean }) {
  // It may have changed since on its own screen.
  const qc = useQueryClient()
  const goal =
    qc.getQueryData<Goal>(keys.goal(created.id)) ??
    qc.getQueryData<Goal[]>(keys.goals)?.find((g) => g.id === created.id) ??
    created
  // On the aqua canvas an aqua card would vanish.
  const category = categoryTone(goal.category)
  const { card, dark } = tones[category === 'aqua' ? 'lime' : category]
  return (
    <div
      className={cn('flex flex-col gap-3 rounded-card p-5', card, rises && 'animate-rise [animation-delay:80ms]')}
      data-testid="created-goal"
    >
      <span className="text-body font-semibold">
        {[t('Achievement created'), goal.points > 0 ? t('{points} pts', { points: goal.points }) : '']
          .filter(Boolean)
          .join(' · ')}
      </span>
      <span className="text-goal-sm font-extrabold wrap-break-word">{goal.title}</span>
      {goal.target_date ? (
        <span className={cn('text-body font-medium', dark ? 'opacity-85' : 'opacity-72')}>
          {t('Target {date}', { date: formatDate(goal.target_date) })}
        </span>
      ) : null}
      <span className={cn('text-body font-medium', dark ? 'opacity-85' : 'opacity-72')}>
        {t('Visible to: {label}', { label: t(visibilityOf(goal.visibility).label) })}
      </span>
      <GoalSteps steps={goal.steps} />
      <Link
        to={`/goals/${goal.id}`}
        viewTransition
        className="mt-1 inline-flex min-h-[46px] items-center self-start rounded-full border-[1.5px] border-current px-5 text-body font-bold transition active:scale-97"
      >
        {t('Open goal')}
      </Link>
    </div>
  )
}
