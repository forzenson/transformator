import { useState, type FormEvent } from 'react'
import { refusal, useAbandonGoal, useExtendGoal } from '../../api/hooks/goals'
import type { Goal } from '../../api/types'
import { Button } from '../../components/Button'
import { Input } from '../../components/Input'
import { Sheet } from '../../components/Sheet'
import { ErrorText } from '../../components/States'
import { canExtend, localDay, pointsAfterExtending } from '../../lib/checkIn'
import { formatDate } from '../../lib/format'
import { CompleteForm } from './CompleteGoalSheet'
import { t, type Key } from '../../lib/i18n'

export type CheckInStep = 'ask' | 'done' | 'extend'

type Props = {
  /** Null: closed. */
  goal: Goal | null
  step: CheckInStep
  /** Lets the user move between the question and its forms; without it only the form opened is there. */
  onStep?: (step: CheckInStep) => void
  /** See Sheet. */
  token?: object
  onClose: () => void
  onAnswered: () => void
}

const titles: Record<CheckInStep, Key> = {
  ask: 'How did it go?',
  done: 'I did it',
  extend: 'Need more time',
}

/** Asks about a goal past its target date, and takes the answer. */
export function CheckInSheet({ goal, step, onStep, token, onClose, onAnswered }: Props) {
  return (
    <Sheet open={!!goal} title={t(titles[step])} page={`${goal?.id} ${step}`} token={token} onClose={onClose}>
      {!goal ? null : step === 'ask' ? (
        <div key={goal.id} className="flex flex-col gap-4">
          <p className="text-goal-sm font-extrabold wrap-break-word">{goal.title}</p>
          <CheckInNote goal={goal} />
          <CheckInAnswers goal={goal} onPick={(s) => onStep?.(s)} onAnswered={onAnswered} />
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {step === 'done' ? (
            <CompleteForm goal={goal} onDone={onAnswered} />
          ) : (
            <ExtendForm goal={goal} onDone={onAnswered} />
          )}
          {onStep ? (
            <Button variant="ghost" onClick={() => onStep('ask')}>
              {t('Back')}
            </Button>
          ) : null}
        </div>
      )}
    </Sheet>
  )
}

/** Since when the goal waits, and until when. */
export function CheckInNote({ goal }: { goal: Goal }) {
  const until = goal.check_in_until
  return (
    <p className="text-body font-medium">
      {goal.expired
        ? t('Its date passed and there was no answer, so it moved here. You can still bring it back or mark it done.')
        : until
          ? t(
              'Its date was {date}. Without an answer it moves to Abandoned on {until}; you can bring it back from there.',
              { date: formatDate(goal.target_date ?? ''), until: formatDate(localDay(0, new Date(until))) },
            )
          : t(
              'Its date was {date}. Without an answer it moves to Abandoned after 14 days; you can bring it back from there.',
              { date: formatDate(goal.target_date ?? '') },
            )}
    </p>
  )
}

type AnswersProps = { goal: Goal; onPick: (s: CheckInStep) => void; onAnswered?: () => void }

export function CheckInAnswers({ goal, onPick, onAnswered }: AnswersProps) {
  const abandon = useAbandonGoal(goal.id)
  function letGo() {
    const asks = [t('Let “{title}” go? It earns no points and cannot be reopened.', { title: goal.title })]
    if (goal.partner && !goal.partner_done) asks.push(t('It ends for {name} too.', { name: goal.partner.display_name }))
    if (!window.confirm(asks.join(' '))) return
    abandon.mutate(undefined, { onSuccess: onAnswered })
  }
  return (
    <div className="flex flex-col gap-2">
      <Button block variant="answer" disabled={abandon.isPending} onClick={() => onPick('done')}>
        {t('I did it')}
      </Button>
      {canExtend(goal) ? (
        <Button block variant="answer" disabled={abandon.isPending} onClick={() => onPick('extend')}>
          {t('Need more time')}
        </Button>
      ) : null}
      {goal.owner && !goal.expired ? (
        <Button block variant="answer" onClick={letGo} loading={abandon.isPending}>
          {t('Let it go')}
        </Button>
      ) : null}
      {!goal.owner ? (
        <p className="text-body font-medium opacity-72">
          {t('Only {name}, who made this goal, can move its date or let it go.', { name: goal.partner?.display_name })}
        </p>
      ) : goal.partner_done ? (
        <p className="text-body font-medium opacity-72">
          {t('{name} has finished it, so its date can no longer move.', { name: goal.partner?.display_name })}
        </p>
      ) : null}
      <ErrorText error={refusal(abandon.error)} />
    </div>
  )
}

function ExtendForm({ goal, onDone }: { goal: Goal; onDone: () => void }) {
  const extend = useExtendGoal(goal.id)
  const [date, setDate] = useState('')
  function onSubmit(e: FormEvent) {
    e.preventDefault()
    extend.mutate(date, { onSuccess: onDone })
  }
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <p className="text-goal-sm font-extrabold wrap-break-word">{goal.title}</p>
      {goal.points > 0 ? (
        <p className="text-body font-medium">
          {goal.bonus
            ? t('A new date halves the points: {points} becomes {left} for each of you.', {
                points: goal.points_each,
                left: pointsAfterExtending(goal),
              })
            : t('A new date halves the points: {points} becomes {left}.', {
                points: goal.points_each,
                left: pointsAfterExtending(goal),
              })}
        </p>
      ) : null}
      <Input
        label={t('New target date')}
        type="date"
        required
        min={localDay()}
        value={date}
        onChange={(e) => setDate(e.target.value)}
      />
      <Button type="submit" block disabled={!date} loading={extend.isPending}>
        {t('Set new date')}
      </Button>
      <ErrorText error={refusal(extend.error)} />
    </form>
  )
}
