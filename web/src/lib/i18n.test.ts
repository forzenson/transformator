import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api/client'
import { ru, ruPlurals, ruServer } from '../locales/ru'
import { uk, ukPlurals, ukServer } from '../locales/uk'
import { categoryKey, categoryLabel } from './categories'
import { dateParts, formatDate } from './format'
import { errorText, plural, setLang, t } from './i18n'

afterEach(() => setLang('en'))

describe('the language at the start', () => {
  afterEach(() => vi.restoreAllMocks())
  const start = async (phone: string, stored?: string) => {
    vi.resetModules()
    localStorage.clear()
    if (stored) localStorage.setItem('transformator.lang', stored)
    vi.spyOn(navigator, 'language', 'get').mockReturnValue(phone)
    return (await import('./i18n')).getLang()
  }
  it('is the phone’s when the app speaks it, else English', async () => {
    expect(await start('uk-UA')).toBe('uk')
    expect(await start('ru')).toBe('ru')
    expect(await start('de-DE')).toBe('en')
  })
  it('is the one chosen before, whatever the phone’s', async () => {
    expect(await start('uk-UA', 'en')).toBe('en')
    expect(await start('uk-UA', 'nonsense')).toBe('uk')
  })
})

it('agrees words with numbers', () => {
  const chats = () => [1, 2, 5, 11, 21, 22].map((n) => plural(n, 'chat'))
  expect(chats()).toEqual(['1 chat', '2 chats', '5 chats', '11 chats', '21 chats', '22 chats'])
  setLang('ru')
  expect(chats()).toEqual(['1 чат', '2 чата', '5 чатов', '11 чатов', '21 чат', '22 чата'])
  expect(t('{points} pts', { points: 62 })).toBe('62 очка')
  expect(t('pts', { n: 40 })).toBe('очков')
  setLang('uk')
  expect(chats()).toEqual(['1 чат', '2 чати', '5 чатів', '11 чатів', '21 чат', '22 чати'])
})

it('writes dates the way each language does', () => {
  expect(formatDate('2027-01-17')).toBe('17 Jan 2027')
  for (const lang of ['ru', 'uk'] as const) {
    setLang(lang)
    expect(formatDate('2027-01-17')).toMatch(/^17 [а-яіїєґ]+\.? 2027$/)
    expect(dateParts('2027-01-17')).toEqual({ day: expect.stringMatching(/^17 [а-яіїєґ]+\.?$/), year: '2027' })
  }
})

it('shows standard categories in each language and keeps their English names', () => {
  setLang('uk')
  expect(categoryLabel('health')).toBe('Здоров’я')
  expect(categoryKey(' спорт ')).toBe('Sport')
  expect(categoryLabel('Йога')).toBe('Йога')
  expect(categoryKey('Йога')).toBe('Йога')
  setLang('en')
  expect(categoryKey('health')).toBe('health')
})

it('translates errors, and never shows English for an unknown one', () => {
  const known = new ApiError(401, 'unauthenticated', 'wrong email or password')
  expect(errorText(known)).toBe('wrong email or password')
  setLang('ru')
  expect(errorText(known)).toBe(ruServer['wrong email or password'])
  expect(errorText(new ApiError(500, 'http_500', 'Request failed (500)'))).toBe(ru['Something went wrong.'])
  expect(errorText(new ApiError(400, 'invalid', 'age must be a whole number'))).toBe(ru['Check what you typed.'])
  expect(errorText(undefined)).toBe(ru['Something went wrong.'])
})

const names = (s: string) => [...s.matchAll(/\{(\w+)/g)].map((m) => m[1]!)

it.each([
  ['ru', ru, ruPlurals],
  ['uk', uk, ukPlurals],
])('%s fills only what a text is given, and has every form of a number', (_, texts, plurals) => {
  for (const [key, text] of Object.entries(texts)) {
    // These two stand next to a number, given as n.
    const given = key === 'pts' || key === 'points' ? ['n'] : names(key)
    expect(new Set(names(text)), key).toEqual(new Set(given.filter((n) => names(text).includes(n))))
    expect(text.split('**').length % 2, key).toBe(1)
    for (const m of text.matchAll(/\{\w+[|#]([^}]+)\}/g)) expect(m[1]!.split('|'), key).toHaveLength(3)
  }
  for (const [key, forms] of Object.entries(plurals)) expect(forms.every(Boolean), key).toBe(true)
})

/** What only a broken client or the watch's Shortcut can get: the general text will do. */
const NOT_FOR_PEOPLE = [
  'send the proof as a multipart form',
  'set Request Body to JSON',
  'something went wrong',
  'by must be a user id',
  'done_on must be YYYY-MM-DD',
  'target_date must be YYYY-MM-DD',
  'kind must be up, poop or empty',
  'nothing to save: send steps, distance, exercise or energy; Health may have no data for today yet',
  'send tick alone',
  'sex (gender) must be male, female, other or empty',
  'status changes only through /complete or /abandon',
  'steps_done needs one entry per step',
  'visibility must be everyone, friends or me',
  'dev login is disabled',
  'no Garmin key saved',
  'no such endpoint',
  'not found',
  'add the header Authorization with Bearer and your key',
  'this key is not valid any more: create a new one in your TRANSFORMATOR profile',
]

it('has a translation of every error the server can answer with', () => {
  const files = import.meta.glob<string>(['../../../internal/httpapi/*.go', '!../../../internal/httpapi/*_test.go'], {
    query: '?raw',
    import: 'default',
    eager: true,
  })
  const said = new Set<string>()
  for (const code of Object.values(files)) {
    for (const m of code.matchAll(/"[a-z_]+", "([^"]+)"\)/g)) said.add(m[1]!)
  }
  expect(said.size).toBeGreaterThan(40)
  const missing = [...said].filter((m) => !(m in ruServer) && !(m in ukServer) && !NOT_FOR_PEOPLE.includes(m))
  expect(missing).toEqual([])
})
