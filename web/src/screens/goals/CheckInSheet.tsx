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

const titles: Record<CheckInStep, string> = {
  ask: 'How did it go?',
  done: 'I did it',
  extend: 'Need more time',
}

/** Asks about a goal past its target date, and takes the answer. */
export function CheckInSheet({ goal, step, onStep, token, onClose, onAnswered }: Props) {
  return (
    <Sheet open={!!goal} title={titles[step]} page={`${goal?.id} ${step}`} token={token} onClose={onClose}>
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
              Back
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
        ? 'Its date passed and there was no answer, so it moved here. You can still bring it back or mark it done.'
        : `Its date was ${formatDate(goal.target_date ?? '')}. Without an answer it moves to Abandoned ${
            until ? `on ${formatDate(localDay(0, new Date(until)))}` : 'after 14 days'
          }; you can bring it back from there.`}
    </p>
  )
}

type AnswersProps = { goal: Goal; onPick: (s: CheckInStep) => void; onAnswered?: () => void }

export function CheckInAnswers({ goal, onPick, onAnswered }: AnswersProps) {
  const abandon = useAbandonGoal(goal.id)
  function letGo() {
    const both = goal.partner && !goal.partner_done ? ` It ends for ${goal.partner.display_name} too.` : ''
    if (!window.confirm(`Let “${goal.title}” go? It earns no points and cannot be reopened.${both}`)) return
    abandon.mutate(undefined, { onSuccess: onAnswered })
  }
  return (
    <div className="flex flex-col gap-2">
      <Button block variant="answer" disabled={abandon.isPending} onClick={() => onPick('done')}>
        I did it
      </Button>
      {canExtend(goal) ? (
        <Button block variant="answer" disabled={abandon.isPending} onClick={() => onPick('extend')}>
          Need more time
        </Button>
      ) : null}
      {goal.owner && !goal.expired ? (
        <Button block variant="answer" onClick={letGo} loading={abandon.isPending}>
          Let it go
        </Button>
      ) : null}
      {!goal.owner ? (
        <p className="text-body font-medium opacity-72">
          Only {goal.partner?.display_name}, who made this goal, can move its date or let it go.
        </p>
      ) : goal.partner_done ? (
        <p className="text-body font-medium opacity-72">
          {goal.partner?.display_name} has finished it, so its date can no longer move.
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
          A new date halves the points: {goal.points_each} becomes {pointsAfterExtending(goal)}
          {goal.bonus ? ' for each of you' : ''}.
        </p>
      ) : null}
      <Input
        label="New target date"
        type="date"
        required
        min={localDay()}
        value={date}
        onChange={(e) => setDate(e.target.value)}
      />
      <Button type="submit" block disabled={!date} loading={extend.isPending}>
        Set new date
      </Button>
      <ErrorText error={refusal(extend.error)} />
    </form>
  )
}
