import type { GoalStatus } from '../api/types'
import { locale, type Key } from './i18n'

/** Russian and Ukrainian end a date with "г." or "р.": the app leaves it out. */
const dayText = (d: Date, timeZone?: string) =>
  d.toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric', timeZone }).replace(/\s[гр]\.$/, '')

/** "2027-06-01" → "1 Jun 2027", read as a calendar date (no time-zone shift). */
export function formatDate(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number)
  if (!y || !m || !d) return ymd
  return dayText(new Date(Date.UTC(y, m - 1, d)), 'UTC')
}

/** "2027-01-17" → { day: "17 Jan", year: "2027" }, for a date shown as a big figure. */
export function dateParts(ymd: string): { day: string; year: string } {
  const [day = ymd, month = '', year = ''] = formatDate(ymd).split(/\s/)
  return { day: `${day} ${month}`.trim(), year }
}

/** An RFC 3339 time → "1 Jun 2027" in the reader's time zone. */
export function formatDay(iso: string): string {
  return dayText(new Date(iso))
}

export const statusLabel: Record<GoalStatus, Key> = {
  active: 'Active',
  done: 'Done',
  abandoned: 'Abandoned',
}
