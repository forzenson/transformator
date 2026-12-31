import { getLang, t, type Key } from './i18n'

/** The categories the coach picks from; a participant may still type another. */
export const STANDARD_CATEGORIES = [
  'Sport',
  'Health',
  'Mind',
  'Learning',
  'Career',
  'Finance',
  'Household',
] as const satisfies Key[]

/** The standard categories, then the participant's own others (case ignored), A–Z. */
export function withStandard(own: string[] = []): string[] {
  const known = new Set<string>(STANDARD_CATEGORIES.map((c) => c.toLowerCase()))
  const extra = own.filter((c) => !known.has(c.toLowerCase())).sort((a, b) => a.localeCompare(b))
  return [...STANDARD_CATEGORIES, ...extra]
}

/** A standard category in the app's language; the participant's own as they wrote it. */
export function categoryLabel(category: string): string {
  const standard = STANDARD_CATEGORIES.find((c) => c.toLowerCase() === category.toLowerCase())
  return standard && getLang() !== 'en' ? t(standard) : category
}

/** The reverse, for a category typed: a standard one is stored by its English name. */
export function categoryKey(typed: string): string {
  if (getLang() === 'en') return typed
  const name = typed.trim().toLowerCase()
  return STANDARD_CATEGORIES.find((c) => t(c).toLowerCase() === name) ?? typed
}
