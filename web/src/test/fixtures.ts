import type { Friend, FriendLists, Goal, User } from '../api/types'

export function goal(overrides: Partial<Goal> = {}): Goal {
  return {
    id: 'g1',
    category: '',
    title: 'Run a 10k',
    description: '',
    visibility: 'everyone',
    status: 'active',
    target_date: '2027-06-30',
    points: 30,
    points_each: overrides.points ?? 30,
    bonus: false,
    me_done: false,
    partner_done: false,
    parted: false,
    owner: true,
    partner: null,
    completed_at: null,
    check_in_until: null,
    expired: false,
    from_chat: true,
    steps: [],
    steps_done: [],
    created_at: '2026-12-16T10:00:00Z',
    updated_at: '2026-12-16T10:00:00Z',
    ...overrides,
  }
}

export const userFixture = (over: Partial<User> = {}): User => ({
  id: 'u1',
  display_name: 'Ann',
  username: 'ann',
  email: 'ann@example.com',
  avatar_url: '',
  custom_avatar: false,
  country: '',
  city: '',
  about: '',
  height_cm: null,
  weight_kg: null,
  age: null,
  sex: '',
  goal_visibility: 'everyone',
  garmin: { connected: false, last4: '', set_at: null, rejected: false },
  apple: { connected: false, set_at: null, last_data_at: null },
  ...over,
})

export const friend = (over: Partial<Friend> = {}): Friend => ({
  id: 'u2',
  display_name: 'Bob',
  username: 'bob',
  avatar_url: '',
  points: 0,
  ...over,
})

export const friendLists = (over: Partial<FriendLists> = {}): FriendLists => ({
  friends: [],
  incoming: [],
  outgoing: [],
  blocked: [],
  ...over,
})
