import type { Goal, GoalStatus } from '../api/types'
import { categoryKey, categoryLabel } from './categories'
import { t, type Key } from './i18n'

export type StatusFilter = GoalStatus | 'all'
export type PointsFilter = 'any' | 'with' | 'without'
export type GoalFilters = {
  status: StatusFilter
  points: PointsFilter
  /** Empty: every category. */
  categories: string[]
}

export const statusOptions: { value: StatusFilter; label: Key }[] = [
  { value: 'active', label: 'Active' },
  { value: 'done', label: 'Done' },
  { value: 'abandoned', label: 'Abandoned' },
  { value: 'all', label: 'All' },
]
export const pointsOptions: { value: PointsFilter; label: Key }[] = [
  { value: 'any', label: 'Any' },
  { value: 'with', label: 'With points' },
  { value: 'without', label: 'Without points' },
]

export const defaultFilters: GoalFilters = { status: 'active', points: 'any', categories: [] }

export const sameCategory = (a: string, b: string) => categoryKey(a).toLowerCase() === categoryKey(b).toLowerCase()

/** Reads ?status=done&points=with&category=Health&category=Mind; unknown values fall back to the defaults. */
export function readFilters(params: URLSearchParams): GoalFilters {
  const categories: string[] = []
  for (const c of params.getAll('category')) {
    if (c && !categories.some((k) => sameCategory(k, c))) categories.push(c)
  }
  return {
    status: statusOptions.find((o) => o.value === params.get('status'))?.value ?? defaultFilters.status,
    points: pointsOptions.find((o) => o.value === params.get('points'))?.value ?? defaultFilters.points,
    categories,
  }
}

/** Only what differs from the defaults, so a plain /goals stays plain. */
export function writeFilters(f: GoalFilters): URLSearchParams {
  const p = new URLSearchParams()
  if (f.status !== defaultFilters.status) p.set('status', f.status)
  if (f.points !== defaultFilters.points) p.set('points', f.points)
  for (const c of f.categories) p.append('category', c)
  return p
}

export const matches = (g: Goal, f: GoalFilters) =>
  (f.status === 'all' || g.status === f.status) &&
  (f.points === 'any' || (f.points === 'with') === g.points > 0) &&
  (f.categories.length === 0 || f.categories.some((c) => sameCategory(c, g.category)))

/** The filters that differ from the defaults, each with the filters left once it is removed. */
export function appliedFilters(f: GoalFilters): { label: string; without: GoalFilters }[] {
  const out: { label: string; without: GoalFilters }[] = []
  if (f.status !== defaultFilters.status) {
    const label = statusOptions.find((o) => o.value === f.status)!.label
    out.push({
      label: t(f.status === 'all' ? 'All statuses' : label),
      without: { ...f, status: defaultFilters.status },
    })
  }
  if (f.points !== defaultFilters.points) {
    const label = pointsOptions.find((o) => o.value === f.points)!.label
    out.push({ label: t(label), without: { ...f, points: defaultFilters.points } })
  }
  for (const c of f.categories) {
    out.push({ label: categoryLabel(c), without: { ...f, categories: f.categories.filter((k) => k !== c) } })
  }
  return out
}
