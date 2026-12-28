import type { Visibility } from '../api/types'

/** Who sees a goal, from everyone to nobody else. */
export const visibilities: { value: Visibility; label: string; says: string }[] = [
  { value: 'everyone', label: 'Everyone', says: 'Everyone sees it in the Rating, with your proof once it is done.' },
  { value: 'friends', label: 'Friends', says: 'Only your friends see it, with your proof once it is done.' },
  { value: 'me', label: 'Only me', says: 'Nobody else sees it. Its points still count in the Rating.' },
]

export const visibilityOf = (v: Visibility) => visibilities.find((o) => o.value === v) ?? visibilities[0]!
