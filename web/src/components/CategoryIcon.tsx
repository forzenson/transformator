import {
  BookOpen,
  createLucideIcon,
  Dumbbell,
  Heart,
  House,
  Moon,
  Tag,
  WalletMinimal,
  type LucideIcon,
} from 'lucide-react'
import { categoryKey } from '../lib/categories'

// Lucide's briefcase has upright straps; the design's has a belt across.
const Briefcase = createLucideIcon('briefcase-belt', [
  ['rect', { x: '2', y: '6', width: '20', height: '15', rx: '3', key: 'case' }],
  ['path', { d: 'M8 6V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v1', key: 'handle' }],
  ['path', { d: 'M2 13h20', key: 'belt' }],
])

// No prototype: a category may be called "constructor".
const icons: Record<string, LucideIcon> = {
  __proto__: null as never,
  sport: Dumbbell,
  health: Heart,
  mind: Moon,
  learning: BookOpen,
  career: Briefcase,
  finance: WalletMinimal,
  household: House,
}

/** Decorative: the category's name always stands next to it. */
export function CategoryIcon({ category, size = 16 }: { category: string; size?: number }) {
  const Icon = icons[categoryKey(category).toLowerCase()] ?? Tag
  return (
    <Icon
      aria-hidden="true"
      size={size}
      strokeWidth={2}
      className={Icon === Dumbbell ? 'shrink-0 rotate-45' : 'shrink-0'}
    />
  )
}
