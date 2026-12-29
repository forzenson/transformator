import type { Goal } from '../api/types'

/** A date in the user's time zone as YYYY-MM-DD, `days` from today. */
export function localDay(days = 0, from = new Date()): string {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + days)
  const two = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
}

/** Past its target date and still to do: the app asks the user how it went. */
export const checkingIn = (g: Goal) =>
  g.status === 'active' && !g.me_done && !!g.target_date && g.target_date < localDay()

/** A new date is the owner's to set, and not once the other person has finished. */
export const canExtend = (g: Goal) => g.owner && !g.partner_done

/** What a new date leaves of the points each person gets. */
export const pointsAfterExtending = (g: Goal) => Math.ceil(Math.ceil(g.points / 2) * (g.bonus ? 1.5 : 1))

const KEY = 'transformator.checked-in'

/** The goals the user was asked about today: each once a day, however often they come in. */
export function askedToday(): string[] {
  try {
    const { day, ids } = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return day === localDay() && Array.isArray(ids) ? ids : []
  } catch {
    return []
  }
}

export function noteAsked(ids: string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ day: localDay(), ids: [...new Set([...askedToday(), ...ids])] }))
  } catch {
    // Full or blocked storage: the question just comes again.
  }
}

/** Another user may sign in on this device: a shared goal waits for their answer too. */
export function forgetAsked() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // Nothing was kept then.
  }
}
