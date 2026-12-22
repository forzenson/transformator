import type { GoalStatus } from '../api/types'

/** The app speaks English whatever the browser's language. */
export const LOCALE = 'en-GB'

/** "2027-06-01" → "1 Jun 2027", read as a calendar date (no time-zone shift). */
export function formatDate(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number)
  if (!y || !m || !d) return ymd
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(LOCALE, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

/** "2027-01-17" → { day: "17 Jan", year: "2027" }, for a date shown as a big figure. */
export function dateParts(ymd: string): { day: string; year: string } {
  const [day = ymd, month = '', year = ''] = formatDate(ymd).split(' ')
  return { day: `${day} ${month}`.trim(), year }
}

/** An RFC 3339 time → "1 Jun 2027" in the reader's time zone. */
export function formatDay(iso: string): string {
  return new Date(iso).toLocaleDateString(LOCALE, { day: 'numeric', month: 'short', year: 'numeric' })
}

export function plural(n: number, one: string, many = one + 's'): string {
  return `${n} ${n === 1 ? one : many}`
}

export const statusLabel: Record<GoalStatus, string> = {
  active: 'Active',
  done: 'Done',
  abandoned: 'Abandoned',
}
