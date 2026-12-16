import type { GoalStatus } from '../api/types'

/** "2027-06-01" → "1 Jun 2027", read as a calendar date (no time-zone shift). */
export function formatDate(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number)
  if (!y || !m || !d) return ymd
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

export function plural(n: number, one: string, many = one + 's'): string {
  return `${n} ${n === 1 ? one : many}`
}

export const statusLabel: Record<GoalStatus, string> = {
  active: 'Active',
  done: 'Done',
  archived: 'Archived',
}
