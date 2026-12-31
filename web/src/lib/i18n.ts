import { useSyncExternalStore } from 'react'
import { ru, ruPlurals, ruServer } from '../locales/ru'
import { uk, ukPlurals, ukServer } from '../locales/uk'

/**
 * The app's languages. English is written in the code and is the key of the
 * other two: t('Add friend'). A new text goes into locales/ru.ts and
 * locales/uk.ts too; the types fail the build when one is missing.
 */
export const languages = [
  { id: 'en', short: 'EN', name: 'English', locale: 'en-GB' },
  { id: 'ru', short: 'RU', name: 'Русский', locale: 'ru-RU' },
  { id: 'uk', short: 'UA', name: 'Українська', locale: 'uk-UA' },
] as const
export type Lang = (typeof languages)[number]['id']
export type Key = keyof typeof ru
export type PluralKey = keyof typeof ruPlurals
type Vars = Record<string, string | number | undefined>

const dictionaries = {
  ru: { texts: ru as Record<string, string>, plurals: ruPlurals, server: ruServer as Record<string, string> },
  uk: { texts: uk as Record<string, string>, plurals: ukPlurals, server: ukServer as Record<string, string> },
}

const STORED = 'transformator.lang'
const isLang = (v: unknown): v is Lang => languages.some((l) => l.id === v)

/** The language chosen before, else the phone's when the app speaks it, else English. */
function startLang(): Lang {
  try {
    const stored = localStorage.getItem(STORED)
    if (isLang(stored)) return stored
  } catch {
    // Storage is off: the choice lasts until a reload.
  }
  const phone = navigator.language?.slice(0, 2).toLowerCase()
  return isLang(phone) ? phone : 'en'
}

let current = startLang()
const listeners = new Set<() => void>()
const mark = () => {
  document.documentElement.lang = current
}
mark()

export const getLang = () => current
/** For dates and numbers. */
export const locale = () => languages.find((l) => l.id === current)!.locale

export function setLang(lang: Lang) {
  try {
    localStorage.setItem(STORED, lang)
  } catch {
    // See startLang.
  }
  if (lang === current) return
  current = lang
  mark()
  listeners.forEach((l) => l())
}

/**
 * The language now, drawing the component and what it renders again after a
 * switch, with nothing typed lost. Only what can be on screen together with the
 * switch needs it: the sign-in page, the profile and the layout around it.
 */
export const useLang = () =>
  useSyncExternalStore((l) => {
    listeners.add(l)
    return () => listeners.delete(l)
  }, getLang)

/** The form a number takes: one (1, 21), few (2–4), many (0, 5–20). */
function form(n: number, forms: readonly string[]): string {
  const rule = new Intl.PluralRules(locale()).select(n)
  return forms[rule === 'one' ? 0 : rule === 'few' ? 1 : 2]!
}

/**
 * Fills {name}. A translation can also agree with a number: {n|очко|очка|очков}
 * is the number with its word, {n#очко|очка|очков} the word alone.
 */
function fill(text: string, vars: Vars): string {
  return text.replace(/\{(\w+)(?:([|#])([^{}]+))?\}/g, (_, name: string, kind?: string, forms?: string) => {
    const value = vars[name] ?? ''
    if (!forms) return String(value)
    const word = form(Number(value), forms.split('|'))
    return kind === '#' ? word : `${value} ${word}`
  })
}

export const isKey = (text: string): text is Key => Object.hasOwn(ru, text)

/** A text in every language, English first. */
export const inEveryLanguage = (key: Key): string[] => [key, ru[key], uk[key]]

export function t(key: Key, vars: Vars = {}): string {
  return fill(current === 'en' ? key : (dictionaries[current].texts[key] ?? key), vars)
}

/** "1 chat", "3 chats". */
export function plural(n: number, one: PluralKey, many: string = one + 's'): string {
  if (current === 'en') return `${n} ${n === 1 ? one : many}`
  return `${n} ${form(n, dictionaries[current].plurals[one])}`
}

/** What went wrong, for people. Errors carry English; one with no translation gets a general text. */
export function errorText(error: unknown): string {
  const message = error instanceof Error && error.message ? error.message : 'Something went wrong.'
  if (current === 'en') return message
  const { texts, server } = dictionaries[current]
  const code = (error as { code?: unknown } | null)?.code
  return server[message] ?? texts[message] ?? t(code === 'invalid' ? 'Check what you typed.' : 'Something went wrong.')
}
