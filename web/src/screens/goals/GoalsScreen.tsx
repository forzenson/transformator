import { Plus, Settings2, X } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { useCategories, useGoals } from '../../api/hooks/goals'
import type { Goal } from '../../api/types'
import { GoalCard, GoalCardExpanded } from '../../components/GoalCard'
import { IconButton } from '../../components/IconButton'
import { ScreenHeader } from '../../components/ScreenHeader'
import { withStandard } from '../../lib/categories'
import { cn } from '../../lib/cn'
import { plural } from '../../lib/format'
import {
  appliedFilters,
  defaultFilters,
  matches,
  readFilters,
  writeFilters,
  type GoalFilters,
} from '../../lib/goalFilters'
import { AddGoalSheet } from './AddGoalSheet'
import { FilterSheet } from './FilterSheet'
import { GoalsMessage } from './GoalsMessage'

export function GoalsScreen() {
  const goals = useGoals()
  const categories = useCategories()
  const [params, setParams] = useSearchParams()
  const [sheet, setSheet] = useState<'add' | 'filters' | null>(null)
  // Filters live in the URL so back/forward and reload keep them.
  const filters = readFilters(params)
  const applied = appliedFilters(filters)
  const shown = goals.data?.filter((g) => matches(g, filters)) ?? []
  const apply = (f: GoalFilters) => setParams(writeFilters(f), { replace: true })
  const close = () => setSheet(null)

  const kind = filters.status === 'all' ? 'goal' : `${filters.status} goal`
  return (
    <div className="px-gutter text-white">
      <ScreenHeader
        title="My Goals"
        subtitle={goals.data ? plural(shown.length, kind) : null}
        actions={
          <IconButton
            label={applied.length > 0 ? `Filters, ${applied.length} applied` : 'Filters'}
            onClick={() => setSheet('filters')}
            className="size-13 border-white/50"
          >
            <Settings2 aria-hidden="true" size={20} className="-scale-x-100" />
            {applied.length > 0 ? (
              <span
                aria-hidden="true"
                className="absolute -top-1 -right-1 flex size-6 items-center justify-center rounded-full bg-lime text-label font-extrabold text-onyx"
              >
                {applied.length}
              </span>
            ) : null}
          </IconButton>
        }
      />
      {applied.length > 0 ? (
        <ul aria-label="Applied filters" className="mb-3 flex flex-wrap gap-1.5">
          {applied.map((a) => (
            <li key={a.label} className="max-w-full">
              <button
                type="button"
                aria-label={`Remove filter ${a.label}`}
                onClick={() => apply(a.without)}
                className="inline-flex h-11 max-w-full items-center gap-2 rounded-full border-[1.5px] border-white/50 px-4 text-body font-semibold transition active:scale-97"
              >
                <span className="truncate">{a.label}</span>
                <X aria-hidden="true" size={16} className="shrink-0" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <button
        type="button"
        onClick={() => setSheet('add')}
        className="flex w-full items-center justify-between rounded-t-card bg-lime pt-[11px] pr-3 pb-[calc(11px+var(--spacing-overlap))] pl-5 text-[18px] font-bold text-onyx"
      >
        Add goal
        <span
          aria-hidden="true"
          className="flex size-[46px] items-center justify-center rounded-full bg-onyx text-white"
        >
          <Plus size={20} />
        </span>
      </button>
      {/* The first card, or the message, overlaps Add goal's bottom edge. */}
      <div className="relative -mt-overlap">
        {goals.isPending ? (
          <GoalsMessage loading title="Loading your goals…" />
        ) : goals.isError ? (
          <GoalsMessage
            alert
            title="Could not load your goals"
            action={{ label: 'Try again', run: () => goals.refetch() }}
          >
            {goals.error.message}
          </GoalsMessage>
        ) : goals.data.length === 0 ? (
          <GoalsMessage title="No goals yet">
            Add one yourself, or tell the Coach what you want to achieve.
          </GoalsMessage>
        ) : shown.length === 0 ? (
          <GoalsMessage
            title={applied.length > 0 ? 'No goals match' : 'No active goals'}
            action={applied.length > 0 ? { label: 'Reset filters', run: () => apply(defaultFilters) } : undefined}
          >
            {applied.length > 0 ? 'Nothing fits these filters.' : 'Finished and abandoned ones are under Filters.'}
          </GoalsMessage>
        ) : (
          <GoalList goals={shown} />
        )}
      </div>
      <AddGoalSheet
        open={sheet === 'add'}
        onClose={close}
        category={filters.categories.length === 1 ? filters.categories[0] : undefined}
      />
      <FilterSheet
        open={sheet === 'filters'}
        filters={filters}
        categories={withStandard(categories.data)}
        onApply={(f) => {
          apply(f)
          close()
        }}
        onClose={close}
      />
    </div>
  )
}

function GoalList({ goals }: { goals: Goal[] }) {
  if (goals.length === 1) return <GoalCardExpanded goal={goals[0]!} to={`/goals/${goals[0]!.id}`} />
  return (
    // Two in a row, three on a wide screen. A card is never narrower than its
    // longest word (min-w-min), so one that does not fit takes the row alone.
    <ul className="flex flex-wrap gap-pack">
      {goals.map((g, i) => (
        <li
          key={g.id}
          className={cn(
            'max-w-full',
            i === 0 ? 'w-full' : 'min-w-min flex-[1_1_calc(50%-4px)] md:flex-[1_1_calc(33.3%-6px)]',
          )}
        >
          <GoalCard goal={g} to={`/goals/${g.id}`} wide={i === 0} />
        </li>
      ))}
    </ul>
  )
}
