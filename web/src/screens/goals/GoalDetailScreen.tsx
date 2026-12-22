import { Check, Plus, X } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate, useParams } from 'react-router'
import { isApiError, request } from '../../api/client'
import { useAbandonGoal, useDeleteGoal, useGoal, useUpdateGoal } from '../../api/hooks/goals'
import { keys } from '../../api/keys'
import type { Goal, UpdateGoalInput } from '../../api/types'
import { Button } from '../../components/Button'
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
import { StatusBadge } from '../../components/StatusBadge'
import { cn } from '../../lib/cn'
import { fitHeight } from '../../lib/fitHeight'
import { formatDate, formatDay } from '../../lib/format'
import { categoryTone, tones, type Tone } from '../../lib/tones'
import { CompleteGoalSheet } from './CompleteGoalSheet'

export function GoalDetailScreen() {
  const { goalId = '' } = useParams()
  const goal = useGoal(goalId)
  const qc = useQueryClient()
  // The list knows the colour before the goal itself has loaded.
  const known = goal.data ?? qc.getQueryData<Goal[]>(keys.goals)?.find((g) => g.id === goalId)
  const tone: Tone = known ? categoryTone(known.category) : 'onyx'

  return (
    <Screen tone={tone} style={{ viewTransitionName: `goal-${goalId}` }}>
      <ScreenHeader title={known?.title ?? 'Goal'} back="/goals" written />
      {goal.isPending ? (
        <Loading />
      ) : goal.isError ? (
        isApiError(goal.error, 404) ? (
          <EmptyState title="Goal not found">It may have been deleted.</EmptyState>
        ) : (
          <ErrorState error={goal.error} onRetry={() => goal.refetch()} />
        )
      ) : (
        // Keyed by id: ticking a step saves at once and must not reset what
        // is being typed elsewhere on the screen.
        <GoalEditor key={goal.data.id} goal={goal.data} />
      )}
    </Screen>
  )
}

/** The blocks of a goal are white, but on a white canvas aqua. */
const blockTone = (goal: Goal): Tone => (categoryTone(goal.category) === 'white' ? 'aqua' : 'white')

function GoalEditor({ goal }: { goal: Goal }) {
  const remove = useDeleteGoal(goal.id)
  const navigate = useNavigate()

  function onDelete() {
    if (!window.confirm(`Delete “${goal.title}”? This cannot be undone.`)) return
    remove.mutate(undefined, { onSuccess: () => navigate('/goals', { replace: true }) })
  }

  return (
    <div className="flex flex-col gap-pack">
      <div className="mb-3 flex flex-wrap items-center gap-1.5 px-1">
        <CategoryPill category={goal.category} dark={tones[categoryTone(goal.category)].dark} />
        <StatusBadge status={goal.status} />
      </div>
      <Card tone="onyx" className="flex items-center gap-4">
        {goal.points > 0 ? <p className="font-display text-figure">{goal.points}</p> : null}
        <p className="text-body font-medium">
          {goal.status === 'abandoned'
            ? 'Abandoned: no points. A finished goal can no longer change.'
            : goal.points > 0
              ? goal.status === 'done'
                ? `Done: ${goal.points} points earned. It shows on your Rating card.`
                : `Worth ${goal.points} points once it is done. It shows on your Rating card now, as in progress.`
              : goal.status === 'done'
                ? 'Done. Added by hand, so it earns no points.'
                : 'Added by hand: earns no points. Set goals with the Coach to score them.'}
        </p>
      </Card>
      {goal.status === 'active' ? <ActiveGoal goal={goal} /> : <FinishedGoal goal={goal} />}

      <Card tone={blockTone(goal)} className="flex flex-col gap-2">
        <Button variant="danger" onClick={onDelete} loading={remove.isPending}>
          Delete goal
        </Button>
        <ErrorText error={remove.error} />
      </Card>
    </div>
  )
}

/** A done or abandoned goal: read only. */
function FinishedGoal({ goal }: { goal: Goal }) {
  const tone = blockTone(goal)
  const facts = [
    goal.completed_at ? `Done ${formatDay(goal.completed_at)}` : '',
    goal.target_date ? `Target ${formatDate(goal.target_date)}` : '',
  ].filter(Boolean)
  return (
    <>
      {goal.description || facts.length > 0 ? (
        <Card tone={tone} className="flex flex-col gap-3 text-body font-medium">
          {goal.description ? <p className="wrap-break-word whitespace-pre-wrap">{goal.description}</p> : null}
          {facts.length > 0 ? <p className="opacity-72">{facts.join(' · ')}</p> : null}
        </Card>
      ) : null}
      {goal.steps.length > 0 ? (
        <Card tone={tone} className="flex flex-col gap-4">
          <h2 className="font-display text-section">Steps</h2>
          <StepsProgress done={goal.steps_done.filter(Boolean).length} total={goal.steps.length} />
          <GoalSteps steps={goal.steps} done={goal.steps_done} />
        </Card>
      ) : null}
      {goal.proof ? <ProofView goalId={goal.id} proof={goal.proof} /> : null}
    </>
  )
}

const MAX_STEPS = 10

type Step = { key: number; text: string; done: boolean }

let nextKey = 0
const toSteps = (g: Goal): Step[] => g.steps.map((text, i) => ({ key: nextKey++, text, done: !!g.steps_done[i] }))

function ActiveGoal({ goal }: { goal: Goal }) {
  const update = useUpdateGoal(goal.id)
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
  const textsSaved = steps.length === goal.steps.length && steps.every((st, i) => st.text === goal.steps[i])
  const stepsDirty =
    kept.length !== goal.steps.length ||
    kept.some((st, i) => st.text.trim() !== goal.steps[i] || st.done !== !!goal.steps_done[i])

  const changesAsk =
    title.trim() !== goal.title || description !== savedDescription || targetDate !== (goal.target_date ?? '')
  const dirty = changesAsk || category.trim() !== goal.category || stepsDirty

  function setStep(i: number, patch: Partial<Step>) {
    setSteps((old) => old.map((st, j) => (j === i ? { ...st, ...patch } : st)))
  }

  // The server's goal as of now, for callbacks made on an earlier render.
  const latest = useRef(goal)
  useEffect(() => {
    latest.current = goal
  })
  // While a tick is being saved the steps can only be ticked, not edited,
  // so they line up with the server's by position.
  const [reloading, setReloading] = useState(false)
  const ticking = tick.isPending || reloading

  // A tick on saved steps is saved at once; with steps being edited it goes
  // with Save.
  function onTick(i: number, done: boolean) {
    // Save is sending these ticks already.
    if (update.isPending) return
    setStep(i, { done })
    if (!textsSaved) return
    const ticks = steps.map((st, j) => (j === i ? done : st.done))
    tick.mutate(
      { steps_done: ticks },
      {
        // Every tick sends them all: go back to the ticks the server last
        // took, or to its steps if they changed elsewhere.
        onError: (e) => {
          if (isApiError(e, 409)) void reload()
          else setSteps((old) => old.map((st, j) => ({ ...st, done: !!latest.current.steps_done[j] })))
        },
      },
    )
  }

  // Fetched apart from the goal's query: a failure here must not swap the
  // screen for an error.
  async function reload() {
    setReloading(true)
    try {
      const fresh = await request<Goal>(`/api/goals/${goal.id}`)
      qc.setQueryData(keys.goal(goal.id), fresh)
      if (fresh.status === 'active') setSteps(toSteps(fresh))
    } catch {
      setSteps((old) => old.map((st, j) => ({ ...st, done: !!latest.current.steps_done[j] })))
    } finally {
      setReloading(false)
    }
  }

  function onSave(e: FormEvent) {
    e.preventDefault()
    if (!dirty) {
      navigate('/goals')
      return
    }
    if (
      goal.points > 0 &&
      changesAsk &&
      !window.confirm(
        `Changing the title, description or date drops this goal's ${goal.points} points to 0. To keep points, set a new goal with the coach. Save anyway?`,
      )
    )
      return
    // Only what changed: an untouched field must never drop the points.
    const patch: UpdateGoalInput = {}
    if (title.trim() !== goal.title) patch.title = title.trim()
    if (description !== savedDescription) patch.description = description
    if (targetDate !== (goal.target_date ?? '')) patch.target_date = targetDate || null
    if (category.trim() !== goal.category) patch.category = category.trim()
    if (stepsDirty) {
      patch.steps = kept.map((st) => st.text.trim())
      patch.steps_done = kept.map((st) => st.done)
    }
    update.mutate(patch, { onSuccess: () => navigate('/goals') })
  }

  function onAbandon() {
    if (!window.confirm(`Give up “${goal.title}”? It earns no points and cannot be reopened.`)) return
    abandon.mutate()
  }

  return (
    <>
      <form onSubmit={onSave} className="flex flex-col gap-pack">
        <Card tone={blockTone(goal)} className="flex flex-col gap-4">
          <h2 className="font-display text-section">Steps</h2>
          <StepsProgress done={steps.filter((st) => st.done).length} total={steps.length} />
          {steps.length === 0 ? (
            <p className="text-body font-medium opacity-72">No steps yet. Add the first one.</p>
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
                    if (!ticking) e.currentTarget.form?.requestSubmit()
                  }}
                  readOnly={ticking}
                  aria-label={`Step ${i + 1}`}
                  placeholder="What to do"
                />
                <IconButton
                  size="sm"
                  className="disabled:opacity-50"
                  onClick={() => {
                    // Focus moves to the next step, or to Add step.
                    focusNext.current = steps[i + 1]?.key ?? steps[i - 1]?.key ?? 'add'
                    setSteps((old) => old.filter((_, j) => j !== i))
                  }}
                  label={`Remove step ${i + 1}`}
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
              Add step
            </Button>
          ) : null}
          <ErrorText error={tick.error} />
        </Card>
        <Card tone={blockTone(goal)} className="flex flex-col gap-4">
          <Input label="Title" required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
          <TextArea label="Description" value={description} onChange={(e) => setDescription(e.target.value)} />
          <Input label="Target date" type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
          <CategoryInput value={category} onChange={setCategory} />
          <Button type="submit" block disabled={!title.trim() || ticking} loading={update.isPending}>
            Save changes
          </Button>
          <ErrorText error={update.error} />
        </Card>
      </form>

      <Card tone={blockTone(goal)} className="grid grid-cols-2 gap-2">
        <Button variant="secondary" onClick={() => setCompleting(true)}>
          Mark as done
        </Button>
        <Button variant="secondary" onClick={onAbandon} loading={abandon.isPending}>
          Abandon
        </Button>
      </Card>
      <ErrorText error={abandon.error} />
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
        aria-label={`Step ${n} done`}
      />
      <span aria-hidden="true">{done ? <Check size={20} strokeWidth={2.5} /> : n}</span>
    </label>
  )
}
