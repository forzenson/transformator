import { useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router'
import { isApiError } from '../../api/client'
import { useDeleteGoal, useGoal, useUpdateGoal } from '../../api/hooks/goals'
import type { Goal, GoalStatus } from '../../api/types'
import { Button } from '../../components/Button'
import { CategoryInput } from '../../components/CategoryInput'
import { Input, TextArea } from '../../components/Input'
import { PageHeader } from '../../components/PageHeader'
import { ShareButton } from '../../components/ShareButton'
import { EmptyState, ErrorState, ErrorText, Loading } from '../../components/States'
import { cn } from '../../lib/cn'
import { statusLabel } from '../../lib/format'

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

const statuses: GoalStatus[] = ['active', 'done', 'archived']

function GoalEditor({ goal }: { goal: Goal }) {
  const update = useUpdateGoal(goal.id)
  const remove = useDeleteGoal(goal.id)
  const navigate = useNavigate()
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

  function onDelete() {
    if (!window.confirm(`Delete “${goal.title}”? This cannot be undone.`)) return
    remove.mutate(undefined, { onSuccess: () => navigate('/goals', { replace: true }) })
  }

  return (
    <div className="flex flex-col gap-6 p-4">
      <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
        {goal.points > 0
          ? goal.status === 'done'
            ? `Done: ${goal.points} points earned. Its title shows on your Rating card.`
            : `Worth ${goal.points} points once it is done; then its title shows on your Rating card.`
          : 'Added by hand: earns no points. Set goals with the coach in Chat to score them.'}
      </p>
      <section aria-label="Status" className="grid grid-cols-3 gap-1 rounded-xl bg-slate-200 p-1">
        {statuses.map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={goal.status === s}
            disabled={update.isPending}
            onClick={() => goal.status !== s && update.mutate({ status: s })}
            className={cn(
              'rounded-lg py-2 text-sm font-medium',
              goal.status === s ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600',
            )}
          >
            {statusLabel[s]}
          </button>
        ))}
      </section>

      <form onSubmit={onSave} className="flex flex-col gap-3">
        <Input label="Title" required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
        <TextArea label="Description" value={description} onChange={(e) => setDescription(e.target.value)} />
        <Input label="Target date" type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
        <CategoryInput value={category} onChange={setCategory} />
        <Button type="submit" disabled={!dirty || !title.trim()} loading={update.isPending}>
          Save changes
        </Button>
      </form>

      <ErrorText error={update.error} />

      <ShareButton target={{ goal_id: goal.id }} title={goal.title} />

      <Button variant="danger" onClick={onDelete} loading={remove.isPending}>
        Delete goal
      </Button>
      <ErrorText error={remove.error} />
    </div>
  )
}
