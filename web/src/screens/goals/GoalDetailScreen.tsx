import { useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router'
import { isApiError } from '../../api/client'
import { useAbandonGoal, useDeleteGoal, useGoal, useUpdateGoal } from '../../api/hooks/goals'
import type { Goal } from '../../api/types'
import { Button } from '../../components/Button'
import { CategoryInput } from '../../components/CategoryInput'
import { Input, TextArea } from '../../components/Input'
import { PageHeader } from '../../components/PageHeader'
import { EmptyState, ErrorState, ErrorText, Loading } from '../../components/States'
import { GoalSteps } from '../../components/GoalSteps'
import { ProofView } from '../../components/ProofView'
import { StatusBadge } from '../../components/StatusBadge'
import { formatDate, formatDay } from '../../lib/format'
import { CompleteGoalSheet } from './CompleteGoalSheet'

export function GoalDetailScreen() {
  const { goalId = '' } = useParams()
  const goal = useGoal(goalId)

  return (
    <>
      <PageHeader title={goal.data?.title ?? 'Goal'} back="/goals" />
      {goal.isPending ? (
        <Loading />
      ) : goal.isError ? (
        isApiError(goal.error, 404) ? (
          <EmptyState title="Goal not found">It may have been deleted.</EmptyState>
        ) : (
          <ErrorState error={goal.error} onRetry={() => goal.refetch()} />
        )
      ) : (
        // Keyed by updated_at so the form picks up the saved values.
        <GoalEditor key={goal.data.updated_at} goal={goal.data} />
      )}
    </>
  )
}

function GoalEditor({ goal }: { goal: Goal }) {
  const remove = useDeleteGoal(goal.id)
  const navigate = useNavigate()

  function onDelete() {
    if (!window.confirm(`Delete “${goal.title}”? This cannot be undone.`)) return
    remove.mutate(undefined, { onSuccess: () => navigate('/goals', { replace: true }) })
  }

  return (
    <div className="flex flex-col gap-6 p-4">
      <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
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
      {goal.steps.length > 0 ? (
        <section className="flex flex-col gap-2 rounded-2xl bg-white p-4 ring-1 ring-slate-200">
          <h2 className="text-sm font-semibold text-slate-900">First steps</h2>
          <GoalSteps steps={goal.steps} />
        </section>
      ) : null}
      {goal.status === 'active' ? <ActiveGoal goal={goal} /> : <FinishedGoal goal={goal} />}

      <Button variant="danger" onClick={onDelete} loading={remove.isPending}>
        Delete goal
      </Button>
      <ErrorText error={remove.error} />
    </div>
  )
}

/** A done or abandoned goal: read only. */
function FinishedGoal({ goal }: { goal: Goal }) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <StatusBadge status={goal.status} />
        {goal.completed_at ? <span className="text-xs text-slate-500">{formatDay(goal.completed_at)}</span> : null}
      </div>
      {goal.description ? <p className="text-sm whitespace-pre-wrap text-slate-700">{goal.description}</p> : null}
      <p className="text-xs text-slate-500">
        {[goal.category, goal.target_date ? `Target ${formatDate(goal.target_date)}` : ''].filter(Boolean).join(' · ')}
      </p>
      {goal.proof ? <ProofView goalId={goal.id} proof={goal.proof} /> : null}
    </section>
  )
}

function ActiveGoal({ goal }: { goal: Goal }) {
  const update = useUpdateGoal(goal.id)
  const abandon = useAbandonGoal(goal.id)
  const [completing, setCompleting] = useState(false)
  const [title, setTitle] = useState(goal.title)
  // A textarea turns \r\n into \n; compare like with like.
  const savedDescription = goal.description.replace(/\r\n/g, '\n')
  const [description, setDescription] = useState(savedDescription)
  const [targetDate, setTargetDate] = useState(goal.target_date ?? '')
  const [category, setCategory] = useState(goal.category)

  const dirty =
    title.trim() !== goal.title ||
    description !== savedDescription ||
    targetDate !== (goal.target_date ?? '') ||
    category.trim() !== goal.category

  const changesAsk =
    title.trim() !== goal.title || description !== savedDescription || targetDate !== (goal.target_date ?? '')

  function onSave(e: FormEvent) {
    e.preventDefault()
    if (
      goal.points > 0 &&
      changesAsk &&
      !window.confirm(
        `Changing the title, description or date drops this goal's ${goal.points} points to 0. To keep points, set a new goal with the coach. Save anyway?`,
      )
    )
      return
    update.mutate({ title: title.trim(), description, target_date: targetDate || null, category: category.trim() })
  }

  function onAbandon() {
    if (!window.confirm(`Give up “${goal.title}”? It earns no points and cannot be reopened.`)) return
    abandon.mutate()
  }

  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        <Button onClick={() => setCompleting(true)}>Mark as done</Button>
        <Button variant="secondary" onClick={onAbandon} loading={abandon.isPending}>
          Abandon
        </Button>
      </div>
      <ErrorText error={abandon.error} />
      <CompleteGoalSheet goal={goal} open={completing} onClose={() => setCompleting(false)} />

      <form onSubmit={onSave} className="flex flex-col gap-3">
        <Input label="Title" required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
        <TextArea label="Description" value={description} onChange={(e) => setDescription(e.target.value)} />
        <Input label="Target date" type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
        <CategoryInput value={category} onChange={setCategory} />
        <Button type="submit" variant="secondary" disabled={!dirty || !title.trim()} loading={update.isPending}>
          Save changes
        </Button>
      </form>
      <ErrorText error={update.error} />
    </>
  )
}
