import { categoryKey } from './categories'

/** The card colours, each with the text colour that reads on it. */
export type Tone = 'lime' | 'aqua' | 'crimson' | 'teal' | 'white' | 'onyx'

type ToneStyle = {
  /** Background, text and, where the card would sink into the canvas, an outline. */
  card: string
  dark: boolean
}

export const tones: Record<Tone, ToneStyle> = {
  lime: { card: 'bg-lime text-onyx', dark: false },
  aqua: { card: 'bg-aqua text-onyx', dark: false },
  white: { card: 'bg-white text-onyx', dark: false },
  crimson: { card: 'bg-crimson text-white outline outline-1 -outline-offset-1 outline-white/30', dark: true },
  teal: { card: 'bg-teal text-white', dark: true },
  onyx: { card: 'bg-onyx text-white', dark: true },
}

const byCategory = new Map<string, Tone>(
  Object.entries({
    sport: 'lime',
    health: 'aqua',
    mind: 'crimson',
    learning: 'teal',
    career: 'white',
    finance: 'lime',
    household: 'aqua',
  } as const),
)

/** A goal's card colour; a category of the participant's own, or none, is white. */
export const categoryTone = (category: string): Tone => byCategory.get(categoryKey(category).toLowerCase()) ?? 'white'
