import { useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router'
import { isApiError } from '../../api/client'
import { useFolders } from '../../api/hooks/folders'
import { useDeleteGoal, useGoal, useUpdateGoal } from '../../api/hooks/goals'
import type { Goal, GoalStatus } from '../../api/types'
import { Button } from '../../components/Button'
import { Input, Select, TextArea } from '../../components/Input'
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
  const folders = useFolders()
  const navigate = useNavigate()
  const [title, setTitle] = useState(goal.title)
  const [description, setDescription] = useState(goal.description)
  const [targetDate, setTargetDate] = useState(goal.target_date ?? '')

  const dirty =
    title.trim() !== goal.title || description !== goal.description || targetDate !== (goal.target_date ?? '')

  function onSave(e: FormEvent) {
    e.preventDefault()
    update.mutate({ title: title.trim(), description, target_date: targetDate || null })
  }

  function onDelete() {
    if (!window.confirm(`Delete “${goal.title}”? This cannot be undone.`)) return
    remove.mutate(undefined, { onSuccess: () => navigate('/goals', { replace: true }) })
  }

  return (
    <div className="flex flex-col gap-6 p-4">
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
        <Button type="submit" disabled={!dirty || !title.trim()} loading={update.isPending}>
          Save changes
        </Button>
      </form>

      <Select
        label="Folder"
        value={goal.folder_id ?? ''}
        disabled={update.isPending || folders.isPending}
        onChange={(e) => update.mutate({ folder_id: e.target.value || null })}
      >
        <option value="">No folder</option>
        {folders.data?.map((f) => (
          <option key={f.id} value={f.id}>
            {f.name}
          </option>
        ))}
      </Select>

      <ErrorText error={update.error} />

      <ShareButton target={{ goal_id: goal.id }} title={goal.title} />

      <Button variant="danger" onClick={onDelete} loading={remove.isPending}>
        Delete goal
      </Button>
      <ErrorText error={remove.error} />
    </div>
  )
}
