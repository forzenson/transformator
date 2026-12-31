import { Settings2, X } from 'lucide-react'
import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { useCreateConversation } from '../../api/hooks/chat'
import { useCategories, useGoals } from '../../api/hooks/goals'
import type { Goal } from '../../api/types'
import { ActionBlock } from '../../components/ActionBlock'
import { GoalCard, GoalCardExpanded } from '../../components/GoalCard'
import { IconButton } from '../../components/IconButton'
import { MessageCard } from '../../components/MessageCard'
import { Screen } from '../../components/Screen'
import { ScreenHeader } from '../../components/ScreenHeader'
import { withStandard } from '../../lib/categories'
import { checkingIn } from '../../lib/checkIn'
import { cn } from '../../lib/cn'
import {
  appliedFilters,
  defaultFilters,
  matches,
  readFilters,
  writeFilters,
  type GoalFilters,
} from '../../lib/goalFilters'
import { FilterSheet } from './FilterSheet'
import { GoalRequests } from './GoalRequests'
import { plural, errorText, t } from '../../lib/i18n'

export function GoalsScreen() {
  const goals = useGoals()
  const categories = useCategories()
  const [params, setParams] = useSearchParams()
  const [filtering, setFiltering] = useState(false)
  // Goals are set with the coach, who makes them concrete and scores them.
  const chat = useCreateConversation()
  const navigate = useNavigate()
  const addGoal = () =>
    chat.mutate(undefined, { onSuccess: (c) => navigate(`/chat/${c.id}`, { viewTransition: true }) })
  // Filters live in the URL so back/forward and reload keep them.
  const filters = readFilters(params)
  const applied = appliedFilters(filters)
  // Those that wait for an answer come first.
  const shown = (goals.data?.filter((g) => matches(g, filters)) ?? []).sort(
    (a, b) => Number(checkingIn(b)) - Number(checkingIn(a)),
  )
  const apply = (f: GoalFilters) => setParams(writeFilters(f), { replace: true })
  const close = () => setFiltering(false)

  const kind = filters.status === 'all' ? 'goal' : (`${filters.status} goal` as const)
  return (
    <Screen tone="onyx" wide>
      <ScreenHeader
        title={t('My Goals')}
        subtitle={goals.data ? plural(shown.length, kind) : null}
        actions={
          <IconButton
            label={applied.length > 0 ? t('Filters, {n} applied', { n: applied.length }) : t('Filters')}
            onClick={() => setFiltering(true)}
            size="lg"
            className="border-white/50"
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
      <GoalRequests />
      {applied.length > 0 ? (
        <ul aria-label={t('Applied filters')} className="mb-3 flex flex-wrap gap-1.5">
          {applied.map((a) => (
            <li key={a.label} className="max-w-full">
              <button
                type="button"
                aria-label={t('Remove filter {label}', { label: a.label })}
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
      <ActionBlock label={t('Add goal')} tone="lime" loading={chat.isPending} onClick={addGoal} />
      {/* The first card, or the message, overlaps Add goal's bottom edge. */}
      <div className="relative -mt-overlap">
        {chat.isError ? (
          <div className="mb-2">
            <MessageCard role="alert" title={t('Could not open a chat with the Coach')}>
              {errorText(chat.error)}
            </MessageCard>
          </div>
        ) : null}
        {goals.isPending ? (
          <MessageCard role="status" title={t('Loading your goals…')} />
        ) : goals.isError ? (
          <MessageCard
            role="alert"
            title={t('Could not load your goals')}
            action={{ label: t('Try again'), run: () => goals.refetch() }}
          >
            {errorText(goals.error)}
          </MessageCard>
        ) : goals.data.length === 0 ? (
          <MessageCard title={t('No goals yet')}>{t('Tell the Coach what you want to achieve.')}</MessageCard>
        ) : shown.length === 0 ? (
          <MessageCard
            title={applied.length > 0 ? t('No goals match') : t('No active goals')}
            action={applied.length > 0 ? { label: t('Reset filters'), run: () => apply(defaultFilters) } : undefined}
          >
            {applied.length > 0
              ? t('Nothing fits these filters.')
              : t('Finished and abandoned ones are under Filters.')}
          </MessageCard>
        ) : (
          <GoalList goals={shown} />
        )}
      </div>
      <FilterSheet
        open={filtering}
        filters={filters}
        categories={withStandard(categories.data)}
        onApply={(f) => {
          apply(f)
          close()
        }}
        onClose={close}
      />
    </Screen>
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
