/** The categories the coach picks from; a participant may still type another. */
export const STANDARD_CATEGORIES = [
  'Sport',
  'Health',
  'Mind',
  'Learning',
  'Education',
  'Career',
  'Finance',
  'Household',
]

/** The standard categories, then the participant's own others (case ignored), A–Z. */
export function withStandard(own: string[] = []): string[] {
  const known = new Set(STANDARD_CATEGORIES.map((c) => c.toLowerCase()))
  const extra = own.filter((c) => !known.has(c.toLowerCase())).sort((a, b) => a.localeCompare(b))
  return [...STANDARD_CATEGORIES, ...extra]
}
