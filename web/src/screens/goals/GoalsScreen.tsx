import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { useCategories, useGoals } from '../../api/hooks/goals'
import type { GoalStatus } from '../../api/types'
import { Button } from '../../components/Button'
import { Chip } from '../../components/Chip'
import { GoalCard } from '../../components/GoalCard'
import { PageHeader } from '../../components/PageHeader'
import { EmptyState, ErrorState, Loading } from '../../components/States'
import { withStandard } from '../../lib/categories'
import { AddGoalSheet } from './AddGoalSheet'

type Filter = GoalStatus | 'all'
const filters: { value: Filter; label: string }[] = [
  { value: 'active', label: 'Active' },
  { value: 'done', label: 'Done' },
  { value: 'abandoned', label: 'Abandoned' },
  { value: 'all', label: 'All' },
]

const isFilter = (v: string | null): v is Filter => filters.some((f) => f.value === v)

type PointsFilter = 'any' | 'with' | 'without'
const pointsFilters: { value: PointsFilter; label: string }[] = [
  { value: 'any', label: 'Any points' },
  { value: 'with', label: 'With points' },
  { value: 'without', label: 'Without points' },
]
const isPointsFilter = (v: string | null): v is PointsFilter => pointsFilters.some((f) => f.value === v)

export function GoalsScreen() {
  const goals = useGoals()
  const categories = useCategories()
  const [params, setParams] = useSearchParams()
  const [adding, setAdding] = useState(false)
  // Filters live in the URL (?status=done&category=Health) so back/forward and reload keep them.
  const raw = params.get('status')
  const filter: Filter = isFilter(raw) ? raw : 'active'
  const category = params.get('category') ?? ''
  const rawPoints = params.get('points')
  const points: PointsFilter = isPointsFilter(rawPoints) ? rawPoints : 'any'
  const shown =
    goals.data?.filter(
      (g) =>
        (filter === 'all' || g.status === filter) &&
        (!category || g.category.toLowerCase() === category.toLowerCase()) &&
        (points === 'any' || (points === 'with') === g.points > 0),
    ) ?? []

  function setFilters(next: { status?: Filter; category?: string; points?: PointsFilter }) {
    const p: Record<string, string> = { status: next.status ?? filter }
    const cat = next.category ?? category
    if (cat) p.category = cat
    const pts = next.points ?? points
    if (pts !== 'any') p.points = pts
    setParams(p, { replace: true })
  }

  return (
    <>
      <PageHeader
        title="My Goals"
        actions={
          <Button onClick={() => setAdding(true)} className="min-h-9 px-3">
            Add goal
          </Button>
        }
      />
      <div className="flex gap-2 overflow-x-auto px-4 pt-3 pb-1" role="group" aria-label="Filter by status">
        {filters.map((f) => (
          <Chip key={f.value} selected={filter === f.value} onClick={() => setFilters({ status: f.value })}>
            {f.label}
          </Chip>
        ))}
      </div>
      <hr className="mx-4 my-2 border-slate-200" />
      <div className="flex gap-2 overflow-x-auto px-4 pb-1" role="group" aria-label="Filter by points">
        {pointsFilters.map((f) => (
          <Chip key={f.value} selected={points === f.value} onClick={() => setFilters({ points: f.value })}>
            {f.label}
          </Chip>
        ))}
      </div>
      <hr className="mx-4 my-2 border-slate-200" />
      <div className="flex gap-2 overflow-x-auto px-4 pb-1" role="group" aria-label="Filter by category">
        <Chip selected={!category} onClick={() => setFilters({ category: '' })}>
          Every category
        </Chip>
        {withStandard(categories.data).map((c) => (
          <Chip
            key={c}
            selected={category.toLowerCase() === c.toLowerCase()}
            onClick={() => setFilters({ category: c })}
          >
            {c}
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
              ? 'Add one yourself, or tell the Coach what you want to achieve.'
              : 'No goals match these filters.'}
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
      <AddGoalSheet open={adding} onClose={() => setAdding(false)} category={category} />
    </>
  )
}
