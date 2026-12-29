import type { Visibility } from '../api/types'

/** Who sees a goal, from everyone to nobody else. */
export const visibilities: { value: Visibility; label: string }[] = [
  { value: 'everyone', label: 'Everyone' },
  { value: 'friends', label: 'Friends' },
  { value: 'me', label: 'Only me' },
]

export const visibilityOf = (v: Visibility) => visibilities.find((o) => o.value === v) ?? visibilities[0]!
