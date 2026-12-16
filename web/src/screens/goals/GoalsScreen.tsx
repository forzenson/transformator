import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { useGoals } from '../../api/hooks/goals'
import type { GoalStatus } from '../../api/types'
import { Button } from '../../components/Button'
import { Chip } from '../../components/Chip'
import { GoalCard } from '../../components/GoalCard'
import { PageHeader } from '../../components/PageHeader'
import { EmptyState, ErrorState, Loading } from '../../components/States'
import { AddGoalSheet } from './AddGoalSheet'

type Filter = GoalStatus | 'all'
const filters: { value: Filter; label: string }[] = [
  { value: 'active', label: 'Active' },
  { value: 'done', label: 'Done' },
  { value: 'archived', label: 'Archived' },
  { value: 'all', label: 'All' },
]

const isFilter = (v: string | null): v is Filter => filters.some((f) => f.value === v)

export function GoalsScreen() {
  const goals = useGoals()
  const [params, setParams] = useSearchParams()
  const [adding, setAdding] = useState(false)
  // The filter lives in the URL (?status=done) so back/forward and reload keep it.
  const raw = params.get('status')
  const filter: Filter = isFilter(raw) ? raw : 'active'
  const shown = goals.data?.filter((g) => filter === 'all' || g.status === filter) ?? []

  return (
    <>
      <PageHeader
        title="Goals"
        actions={
          <Button onClick={() => setAdding(true)} className="min-h-9 px-3">
            Add goal
          </Button>
        }
      />
      <div className="flex gap-2 overflow-x-auto px-4 pt-3" role="group" aria-label="Filter by status">
        {filters.map((f) => (
          <Chip key={f.value} selected={filter === f.value} onClick={() => setParams({ status: f.value }, { replace: true })}>
            {f.label}
          </Chip>
        ))}
      </div>
      <div className="p-4">
        {goals.isPending ? (
          <Loading />
        ) : goals.isError ? (
          <ErrorState error={goals.error} onRetry={() => goals.refetch()} />
        ) : shown.length === 0 ? (
          <EmptyState title={goals.data.length === 0 ? 'No goals yet' : 'Nothing here'}>
            {goals.data.length === 0
              ? 'Add one yourself, or tell the assistant in Chat what you want to achieve.'
              : 'No goals with this status.'}
          </EmptyState>
        ) : (
          <ul className="flex flex-col gap-3">
            {shown.map((g) => (
              <li key={g.id}>
                <GoalCard goal={g} to={`/goals/${g.id}`} />
              </li>
            ))}
          </ul>
        )}
      </div>
      <AddGoalSheet open={adding} onClose={() => setAdding(false)} />
    </>
  )
}
