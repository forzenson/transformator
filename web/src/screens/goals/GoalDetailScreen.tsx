import { Check, Plus, X } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useLocation, useNavigate, useParams } from 'react-router'
import { isApiError, request } from '../../api/client'
import { useMe } from '../../api/hooks/auth'
import {
  useAbandonGoal,
  useDeleteGoal,
  refreshLists,
  refusal,
  useGoal,
  useSetVisibility,
  useUpdateGoal,
} from '../../api/hooks/goals'
import { keys } from '../../api/keys'
import type { Goal, UpdateGoalInput } from '../../api/types'
import { BonusBadge } from '../../components/BonusBadge'
import { Button } from '../../components/Button'
import { Celebration } from '../../components/Celebration'
import { CategoryInput } from '../../components/CategoryInput'
import { Input, TextArea } from '../../components/Input'
import { Card } from '../../components/Card'
import { CategoryPill } from '../../components/CategoryPill'
import { IconButton } from '../../components/IconButton'
import { Screen } from '../../components/Screen'
import { ScreenHeader } from '../../components/ScreenHeader'
import { EmptyState, ErrorState, ErrorText, Loading } from '../../components/States'
import { GoalSteps, StepsProgress } from '../../components/GoalSteps'
import { ProofView } from '../../components/ProofView'
import { VisibilityPicker } from '../../components/VisibilityPicker'
import { StatusBadge } from '../../components/StatusBadge'
import { checkingIn } from '../../lib/checkIn'
import { cn } from '../../lib/cn'
import { fitHeight } from '../../lib/fitHeight'
import { formatDate, formatDay } from '../../lib/format'
import { lessMotion } from '../../lib/motion'
import { categoryTone, tones, type Tone } from '../../lib/tones'
import { CheckInAnswers, CheckInNote, CheckInSheet, type CheckInStep } from './CheckInSheet'
import { TogetherCard } from './TogetherCard'
import { CompleteGoalSheet } from './CompleteGoalSheet'
import { t } from '../../lib/i18n'

export function GoalDetailScreen() {
  const { goalId = '' } = useParams()
  const goal = useGoal(goalId)
  const qc = useQueryClient()
  const navigate = useNavigate()
  // When two people part, the partner's goal goes on under a new id: the old
  // one answers with it. The screen moves there and keeps what is typed.
  const from = (useLocation().state as { from?: string } | null)?.from ?? goalId
  const moved = goal.data && goal.data.id !== goalId ? goal.data : null
  const gone = isApiError(goal.error, 404)
  useEffect(() => {
    if (moved) {
      qc.setQueryData(keys.goal(moved.id), moved)
      void navigate(`/goals/${moved.id}`, { replace: true, state: { from } })
    }
    if (moved || gone) refreshLists(qc)
  }, [moved, gone, from, qc, navigate])
  // The list knows the colour before the goal itself has loaded.
  const known = goal.data ?? qc.getQueryData<Goal[]>(keys.goals)?.find((g) => g.id === goalId)
  const tone: Tone = known ? categoryTone(known.category) : 'onyx'

  return (
    <Screen tone={tone} style={{ viewTransitionName: `goal-${goalId}` }}>
      <ScreenHeader title={known?.title ?? t('Goal')} back="/goals" written />
      {goal.isPending ? (
        <Loading />
      ) : gone ? (
        goal.data?.partner ? (
          <EmptyState title={t('No longer shared')}>
            {t('You and {name} no longer do this goal together.', { name: goal.data.partner.display_name })}
          </EmptyState>
        ) : (
          <EmptyState title={t('Goal not found')}>{t('It may have been deleted.')}</EmptyState>
        )
      ) : !goal.data ? (
        <ErrorState error={goal.error} onRetry={() => goal.refetch()} />
      ) : (
        // A failed reload keeps the goal: something may be half typed here.
        // Keyed by id: ticking a step saves at once and must not reset what
        // is being typed elsewhere on the screen.
        <GoalEditor key={from} goal={goal.data} />
      )}
    </Screen>
  )
}

/** The blocks of a goal are white, but on a white canvas aqua. */
const blockTone = (goal: Goal): Tone => (categoryTone(goal.category) === 'white' ? 'aqua' : 'white')

function GoalEditor({ goal }: { goal: Goal }) {
  const remove = useDeleteGoal(goal.id)
  const navigate = useNavigate()
  // The goal became done while it was open here.
  const [was, setWas] = useState(goal.status)
  const [celebrates, setCelebrates] = useState(false)
  if (was !== goal.status) {
    setWas(goal.status)
    setCelebrates(goal.status === 'done')
  }
  const points = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (celebrates) points.current?.scrollIntoView?.({ block: 'center', behavior: lessMotion() ? 'auto' : 'smooth' })
  }, [celebrates])

  function onDelete() {
    if (!window.confirm(t('Delete “{title}”? This cannot be undone.', { title: goal.title }))) return
    remove.mutate(undefined, { onSuccess: () => navigate('/goals', { replace: true, viewTransition: true }) })
  }

  return (
    <div className="flex flex-col gap-pack">
      <div className="mb-3 flex flex-wrap items-center gap-1.5 px-1">
        <CategoryPill category={goal.category} dark={tones[categoryTone(goal.category)].dark} />
        <StatusBadge goal={goal} />
      </div>
      {celebrates ? <Celebration /> : null}
      <div ref={points}>
        <Card tone="onyx" className="flex items-center gap-4">
          {goal.points > 0 ? (
            <div className="flex flex-col items-start gap-2">
              <p className="font-display text-figure">{goal.points_each}</p>
              {goal.bonus ? <BonusBadge onDark /> : null}
            </div>
          ) : null}
          <p className="text-body font-medium">
            {goal.status === 'abandoned'
              ? goal.expired
                ? t('Abandoned: no points while it is here.')
                : t('Abandoned: no points. A finished goal can no longer change.')
              : goal.points > 0
                ? goal.status === 'done'
                  ? t('Done: {points} points earned. It counts in the Rating.', { points: goal.points_each })
                  : goal.partner
                    ? t('Worth {each} points to each of you, not {points}, once you have both done it.', {
                        each: goal.points_each,
                        points: goal.points,
                      })
                    : t('Worth {each} points once it is done.', { each: goal.points_each })
                : goal.status === 'done'
                  ? t('Done. Added by hand, so it earns no points.')
                  : t('Added by hand: earns no points. Set goals with the Coach to score them.')}
          </p>
        </Card>
      </div>
      <CheckInCard goal={goal} />
      <TogetherCard goal={goal} tone={blockTone(goal)} />
      {/* Finished by the user, a shared goal is theirs to change no more. */}
      {goal.status === 'active' && !goal.me_done ? <ActiveGoal goal={goal} /> : <FinishedGoal goal={goal} />}
      {/* Others only ever see goals with points, and not abandoned ones. */}
      {goal.owner && goal.points > 0 && goal.status !== 'abandoned' ? <WhoSees goal={goal} /> : null}

      {/* A goal of two is not one person's to delete, unless abandoned. */}
      {goal.owner && (!goal.partner || goal.status === 'abandoned') ? (
        <Card tone={blockTone(goal)} className="flex flex-col gap-2">
          <Button variant="danger" onClick={onDelete} loading={remove.isPending}>
            {t('Delete goal')}
          </Button>
          <ErrorText error={remove.error} />
        </Card>
      ) : null}
    </div>
  )
}

/** The question about a goal past its target date, or what can still be done with an expired one. */
function CheckInCard({ goal }: { goal: Goal }) {
  const [step, setStep] = useState<CheckInStep | null>(null)
  const close = () => setStep(null)
  return (
    <>
      {checkingIn(goal) || goal.expired ? (
        <Card tone={blockTone(goal)} className="flex flex-col gap-4">
          <h2 className="font-display text-section">{goal.expired ? t('Not over yet?') : t('How did it go?')}</h2>
          <CheckInNote goal={goal} />
          <CheckInAnswers goal={goal} onPick={setStep} />
        </Card>
      ) : null}
      {/* Stays when the other person moves the date meanwhile: something may be half typed. */}
      <CheckInSheet goal={step ? goal : null} step={step ?? 'ask'} onClose={close} onAnswered={close} />
    </>
  )
}

/** Who sees the goal; a tap saves at once. */
function WhoSees({ goal }: { goal: Goal }) {
  const set = useSetVisibility(goal.id)
  return (
    <Card tone={blockTone(goal)} className="flex flex-col gap-2">
      <VisibilityPicker
        label={t('Who sees this goal')}
        value={set.isPending ? set.variables : goal.visibility}
        onChange={(v) => set.mutate(v)}
      />
      <ErrorText error={set.error} />
    </Card>
  )
}

/** The description and dates, read only. */
function Facts({ goal }: { goal: Goal }) {
  const facts = [
    goal.completed_at ? t('Done {date}', { date: formatDay(goal.completed_at) }) : '',
    goal.target_date ? t('Target {date}', { date: formatDate(goal.target_date) }) : '',
  ].filter(Boolean)
  if (!goal.description && facts.length === 0) return null
  return (
    <Card tone={blockTone(goal)} className="flex flex-col gap-3 text-body font-medium">
      {goal.description ? <p className="wrap-break-word whitespace-pre-wrap">{goal.description}</p> : null}
      {facts.length > 0 ? <p className="opacity-72">{facts.join(' · ')}</p> : null}
    </Card>
  )
}

/** A goal done, abandoned or waiting for the other person: read only. */
function FinishedGoal({ goal }: { goal: Goal }) {
  const tone = blockTone(goal)
  return (
    <>
      <Facts goal={goal} />
      {goal.steps.length > 0 ? (
        <Card tone={tone} className="flex flex-col gap-4">
          <h2 className="font-display text-section">{t('Steps')}</h2>
          <StepsProgress done={goal.steps_done.filter(Boolean).length} total={goal.steps.length} />
          <GoalSteps steps={goal.steps} done={goal.steps_done} />
        </Card>
      ) : null}
      <Proofs goal={goal} />
    </>
  )
}

/** What each of the two showed; one proof when the goal is the user's alone or from before each gave their own. */
function Proofs({ goal }: { goal: Goal }) {
  const me = useMe().data?.id
  const other = goal.partner_proof && goal.partner
  return (
    <>
      {goal.proof && (me || !goal.partner) ? (
        <ProofView
          goalId={goal.id}
          proof={goal.proof}
          by={goal.partner ? me : undefined}
          title={goal.partner && other ? t('Your proof') : t('Proof')}
        />
      ) : null}
      {goal.partner_proof && other ? (
        <ProofView
          goalId={goal.id}
          proof={goal.partner_proof}
          by={other.id}
          title={t('{name}’s proof', { name: other.display_name })}
        />
      ) : null}
    </>
  )
}

const MAX_STEPS = 10

type Step = {
  key: number
  text: string
  done: boolean
  /** Its place among the server's steps this edit started from; none once added or out of step. */
  from?: number
  /** Ticked while texts were being edited, so not sent yet. */
  unsent?: boolean
}

let nextKey = 0
/** The server's steps for editing. A step at the same place keeps its key, and with it focus. */
const toSteps = (g: Goal, old: Step[] = []): Step[] =>
  g.steps.map((text, i) => {
    const same = old[i]?.text === text ? old[i] : undefined
    const unsent = same?.unsent
    return { key: same?.key ?? nextKey++, text, done: unsent ? same!.done : !!g.steps_done[i], from: i, unsent }
  })

const sameTexts = (a: Goal, b: Goal) => a.steps.length === b.steps.length && a.steps.every((t, i) => t === b.steps[i])

/** Takes the ticks that changed on the server from `base` to `fresh`, except where this edit ticks too. */
const mergeTicks = (steps: Step[], base: Goal, fresh: Goal): Step[] =>
  steps.map((st) =>
    st.from !== undefined && st.done === !!base.steps_done[st.from] ? { ...st, done: !!fresh.steps_done[st.from] } : st,
  )

function ActiveGoal({ goal }: { goal: Goal }) {
  const update = useUpdateGoal(goal.id)
  // What a goal asks for stays once the partner has finished it.
  const ownDetails = goal.owner && !goal.partner_done
  // Ticks are saved in the order they were made.
  const tick = useUpdateGoal(goal.id, 'ticks')
  const qc = useQueryClient()
  const abandon = useAbandonGoal(goal.id)
  const navigate = useNavigate()
  const [completing, setCompleting] = useState(false)
  const [title, setTitle] = useState(goal.title)
  // A textarea turns \r\n into \n; compare like with like.
  const savedDescription = goal.description.replace(/\r\n/g, '\n')
  const [description, setDescription] = useState(savedDescription)
  const [targetDate, setTargetDate] = useState(goal.target_date ?? '')
  const [category, setCategory] = useState(goal.category)
  const [steps, setSteps] = useState<Step[]>(() => toSteps(goal))
  // The server's steps that `steps` started from. A partner may change them
  // while they are being edited here.
  const [base, setBase] = useState(goal)
  const stepInputs = useRef(new Map<number, HTMLTextAreaElement>())
  // Where focus goes after the steps change; applied once they render.
  const focusNext = useRef<number | 'add' | null>(null)
  const addButton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const k = focusNext.current
    if (k === null) return
    focusNext.current = null
    if (k === 'add') addButton.current?.focus()
    else stepInputs.current.get(k)?.focus()
  }, [steps])

  const kept = steps.filter((st) => st.text.trim())
  const textsSaved = steps.length === base.steps.length && steps.every((st, i) => st.text === base.steps[i])
  const stepsDirty =
    kept.length !== base.steps.length ||
    kept.some((st, i) => st.text.trim() !== base.steps[i] || st.done !== !!base.steps_done[i])

  const changesAsk =
    title.trim() !== goal.title || description !== savedDescription || targetDate !== (goal.target_date ?? '')
  const dirty = (ownDetails && (changesAsk || category.trim() !== goal.category)) || stepsDirty

  function setStep(i: number, patch: Partial<Step>) {
    setSteps((old) => old.map((st, j) => (j === i ? { ...st, ...patch } : st)))
  }

  // While a tick is being saved the steps can only be ticked, not edited.
  const ticking = tick.isPending

  // Take what the server has now (a saved tick, a refused one, the other
  // person's changes) except for what is being edited here.
  const saving = ticking || update.isPending
  const [seen, setSeen] = useState({ goal, saving })
  if (seen.goal !== goal || seen.saving !== saving) {
    setSeen({ goal, saving })
    const was = seen.goal
    if (was !== goal) {
      if (title === was.title) setTitle(goal.title)
      if (description === was.description.replace(/\r\n/g, '\n')) setDescription(savedDescription)
      if (targetDate === (was.target_date ?? '')) setTargetDate(goal.target_date ?? '')
      if (category === was.category) setCategory(goal.category)
    }
    if (!saving && textsSaved) {
      setSteps((old) => toSteps(goal, old))
      setBase(goal)
    } else if (!saving && sameTexts(base, goal)) {
      setSteps((old) => mergeTicks(old, base, goal))
      setBase(goal)
    }
  }

  // A tick on saved steps is saved at once; with steps being edited it goes
  // with Save.
  function onTick(i: number, done: boolean) {
    // Save is sending these ticks already.
    if (update.isPending) return
    if (!textsSaved) {
      setStep(i, { done, unsent: true })
      return
    }
    steps.forEach((st, j) => {
      if (j === i || st.unsent) tick.mutate({ tick: { step: j + 1, text: st.text, done: j === i ? done : st.done } })
    })
    setSteps((old) => old.map((st, j) => ({ ...st, done: j === i ? done : st.done, unsent: undefined })))
  }

  const canSave = !!title.trim() && !ticking && !update.isPending
  function onSave(e: FormEvent) {
    e.preventDefault()
    // Enter in a step gets here even while the Save button is disabled.
    if (!canSave) return
    if (!dirty) {
      navigate('/goals', { viewTransition: true })
      return
    }
    if (
      ownDetails &&
      goal.points > 0 &&
      changesAsk &&
      !window.confirm(
        t(
          "Changing the title, description or date drops this goal's {points} points to 0. To keep points, set a new goal with the coach. Save anyway?",
          { points: goal.points },
        ),
      )
    )
      return
    // Only what changed: an untouched field must never drop the points.
    const patch: UpdateGoalInput = {}
    if (ownDetails) {
      if (title.trim() !== goal.title) patch.title = title.trim()
      if (description !== savedDescription) patch.description = description
      if (targetDate !== (goal.target_date ?? '')) patch.target_date = targetDate || null
      if (category.trim() !== goal.category) patch.category = category.trim()
    }
    if (stepsDirty) {
      patch.steps = kept.map((st) => st.text.trim())
      patch.steps_done = kept.map((st) => st.done)
      patch.base = { steps: base.steps, steps_done: base.steps_done }
    }
    update.mutate(patch, {
      onSuccess: () => navigate('/goals', { viewTransition: true }),
      onError: async (e) => {
        if (!isApiError(e, 409)) return
        // The other person changed the steps: a second Save keeps the ones here.
        const fresh = await qc
          .fetchQuery({
            queryKey: keys.goal(goal.id),
            queryFn: () => request<Goal>(`/api/goals/${goal.id}`),
            staleTime: 0,
          })
          .catch(() => null)
        // Offline: the next Save is refused again and comes back here.
        if (!fresh) return
        const texts = sameTexts(base, fresh)
        setSteps((old) => (texts ? mergeTicks(old, base, fresh) : old.map((st) => ({ ...st, from: undefined }))))
        setBase(fresh)
      },
    })
  }

  function onAbandon() {
    const asks = [t('Give up “{title}”? It earns you no points and cannot be reopened.', { title: goal.title })]
    if (goal.partner && !goal.partner_done) asks.push(t('It ends for {name} too.', { name: goal.partner.display_name }))
    if (!window.confirm(asks.join(' '))) return
    abandon.mutate()
  }

  return (
    <>
      {ownDetails ? null : <Facts goal={goal} />}
      <form onSubmit={onSave} className="flex flex-col gap-pack">
        <Card tone={blockTone(goal)} className="flex flex-col gap-4">
          <h2 className="font-display text-section">{t('Steps')}</h2>
          <StepsProgress done={steps.filter((st) => st.done).length} total={steps.length} />
          {steps.length === 0 ? (
            <p className="text-body font-medium opacity-72">{t('No steps yet. Add the first one.')}</p>
          ) : null}
          <ol className="flex flex-col gap-2">
            {steps.map((st, i) => (
              <li key={st.key} className="flex items-center gap-2">
                <StepTick n={i + 1} done={st.done} onChange={(done) => onTick(i, done)} />
                <textarea
                  rows={1}
                  ref={(el) => {
                    fitHeight(el)
                    if (el) stepInputs.current.set(st.key, el)
                    else stepInputs.current.delete(st.key)
                  }}
                  className={cn(
                    'field-sizing-content min-h-11 w-0 flex-1 resize-none rounded-field border-[1.5px] border-onyx/45 bg-white px-4 py-2.5 text-body leading-snug font-medium text-onyx',
                    st.done && 'text-onyx/72 line-through',
                  )}
                  value={st.text}
                  maxLength={300}
                  // It wraps, but a step stays one line of text.
                  onChange={(e) => setStep(i, { text: e.target.value.replace(/\s*\n\s*/g, ' ') })}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
                    e.preventDefault()
                    e.currentTarget.form?.requestSubmit()
                  }}
                  readOnly={ticking}
                  aria-label={t('Step {n}', { n: i + 1 })}
                  placeholder={t('What to do')}
                />
                <IconButton
                  size="sm"
                  className="disabled:opacity-50"
                  onClick={() => {
                    // Focus moves to the next step, or to Add step.
                    focusNext.current = steps[i + 1]?.key ?? steps[i - 1]?.key ?? 'add'
                    setSteps((old) => old.filter((_, j) => j !== i))
                  }}
                  label={t('Remove step {n}', { n: i + 1 })}
                  disabled={ticking}
                >
                  <X aria-hidden="true" size={18} />
                </IconButton>
              </li>
            ))}
          </ol>
          {steps.length < MAX_STEPS ? (
            <Button
              ref={addButton}
              type="button"
              variant="secondary"
              disabled={ticking}
              className="self-start"
              onClick={() => {
                const key = nextKey++
                setSteps((old) => [...old, { key, text: '', done: false }])
                focusNext.current = key
              }}
            >
              <Plus aria-hidden="true" size={18} />
              {t('Add step')}
            </Button>
          ) : null}
          <ErrorText error={refusal(tick.error)} />
        </Card>
        <Card tone={blockTone(goal)} className="flex flex-col gap-4">
          {ownDetails ? (
            <>
              <Input
                label={t('Title')}
                required
                maxLength={200}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
              <TextArea label={t('Description')} value={description} onChange={(e) => setDescription(e.target.value)} />
              {/* Past its date, the question above moves it, for half the points and not all. */}
              {checkingIn(goal) ? null : (
                <Input
                  label={t('Target date')}
                  type="date"
                  value={targetDate}
                  onChange={(e) => setTargetDate(e.target.value)}
                />
              )}
              <CategoryInput value={category} onChange={setCategory} />
            </>
          ) : null}
          <Button type="submit" block disabled={!canSave} loading={update.isPending}>
            {t('Save changes')}
          </Button>
          {isApiError(update.error, 409) && update.error.code === 'steps_changed' ? (
            <p role="alert" className="text-body font-semibold text-crimson">
              {t('The steps changed meanwhile. Save again to keep yours, or reopen the goal to see the new ones.')}
            </p>
          ) : (
            <ErrorText error={refusal(update.error)} />
          )}
        </Card>
      </form>

      {/* Past its date, the question above has these. */}
      {checkingIn(goal) ? null : (
        <Card tone={blockTone(goal)} className="flex gap-2 *:flex-1">
          <Button variant="secondary" onClick={() => setCompleting(true)}>
            {t('Mark as done')}
          </Button>
          {goal.owner ? (
            <Button variant="secondary" onClick={onAbandon} loading={abandon.isPending}>
              {t('Abandon')}
            </Button>
          ) : null}
        </Card>
      )}
      <ErrorText error={refusal(abandon.error)} />
      <Proofs goal={goal} />
      <CompleteGoalSheet goal={goal} open={completing} onClose={() => setCompleting(false)} />
    </>
  )
}

/** A round checkbox with the step's number; a tick once done. The tap target is 44px. */
function StepTick({ n, done, onChange }: { n: number; done: boolean; onChange: (done: boolean) => void }) {
  return (
    <label className="relative flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full border-[1.5px] border-onyx bg-white text-body font-bold text-onyx transition active:scale-95 has-checked:bg-onyx has-checked:text-lime has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-onyx">
      <input
        type="checkbox"
        className="absolute inset-0 cursor-pointer opacity-0"
        checked={done}
        onChange={(e) => onChange(e.target.checked)}
        aria-label={t('Step {n} done', { n })}
      />
      <span aria-hidden="true">{done ? <Check size={20} strokeWidth={2.5} /> : n}</span>
    </label>
  )
}
