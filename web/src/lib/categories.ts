import { inEveryLanguage, t, type Key } from './i18n'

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

// Phones type the apostrophe of Здоров’я in several ways.
const plain = (name: string) =>
  name
    .trim()
    .toLowerCase()
    .replace(/['’ʼ`]/g, "'")

const standard = new Map<string, (typeof STANDARD_CATEGORIES)[number]>(
  STANDARD_CATEGORIES.flatMap((c) => inEveryLanguage(c).map((name) => [plain(name), c] as const)),
)

/** A standard category named in any language, by its English name, as it is stored; another as it is. */
export const categoryKey = (name: string): string => standard.get(plain(name)) ?? name

/** The standard categories, then the participant's own others (case ignored), A–Z. */
export function withStandard(own: string[] = []): string[] {
  const extra = own.filter((c) => !standard.has(plain(c))).sort((a, b) => a.localeCompare(b))
  return [...STANDARD_CATEGORIES, ...extra]
}

/** A standard category in the app's language; the participant's own as they wrote it. */
export function categoryLabel(category: string): string {
  const key = standard.get(plain(category))
  return key ? t(key) : category
}
