// Shapes from docs/api.md. Keep this file a mirror of that document: when the
// contract changes, change both.

/** The signed-in user's own profile. The Garmin key itself never comes back. */
export type Sex = '' | 'male' | 'female' | 'other'

export type User = {
  id: string
  display_name: string
  /** How others find them: 3–20 of a–z, 0–9 and _; made up until they choose one. */
  username: string
  email: string
  /** The uploaded picture if there is one, else the Google photo. */
  avatar_url: string
  custom_avatar: boolean
  country: string
  city: string
  about: string
  height_cm: number | null
  weight_kg: number | null
  age: number | null
  sex: Sex
  /** What new goals start with. */
  goal_visibility: Visibility
  /** rejected: Garmin refused the key (expired or deleted). */
  garmin: { connected: boolean; last4: string; set_at: string | null; rejected: boolean }
  /** The Apple Watch key; it comes back only once, when it is made. */
  apple: { connected: boolean; set_at: string | null; last_data_at: string | null }
}

/** One day's totals from an Apple Watch; null for what the phone does not send. */
export type AppleDay = {
  date: string
  steps: number | null
  distance_m: number | null
  exercise_min: number | null
  energy_kcal: number | null
}

/** Which sign-in methods this server has on. */
export type PublicConfig = { google_client_id: string; dev_login_enabled: boolean }

/** Statuses move one way: active → done (with proof) or active → abandoned; only an `expired` goal comes back. */
export type GoalStatus = 'active' | 'done' | 'abandoned'

/** What the participant showed when they finished a goal. */
export type Proof = { text: string; has_photo: boolean }

export type Goal = {
  id: string
  visibility: Visibility
  /** A theme such as Health or Career; '' when none. */
  category: string
  title: string
  description: string
  status: GoalStatus
  /** YYYY-MM-DD */
  target_date: string | null
  /** 0–100, set by the coach; earned in the Rating when the goal is done. */
  points: number
  /** What each person gets: the points, or 1.5 times as many for doing it together. */
  points_each: number
  /** points_each has the bonus for doing it together (not on ones done before there was one). */
  bonus: boolean
  /** Who of the two has finished a shared goal; it is done once both have. */
  me_done: boolean
  partner_done: boolean
  /** It was shared until one of the two finished it alone; it cannot be shared again. */
  parted: boolean
  /** false: someone else made this goal and the user is its partner. */
  owner: boolean
  /** The other person of a shared goal. */
  partner: Person | null
  completed_at: string | null
  /** Past its target date: without an answer it moves to abandoned then; null until that date is over everywhere and the hourly job has run. */
  check_in_until: string | null
  /** Abandoned that way: it can still be done, or get a new date. */
  expired: boolean
  /** Created by the assistant. */
  from_chat: boolean
  /** The goal's steps, in order; the coach's first steps to start with. */
  steps: string[]
  /** Which steps are ticked, one entry per step. */
  steps_done: boolean[]
  created_at: string
  updated_at: string
  /** On GET /api/goals/{id}: the user's proof and the other person's. */
  proof?: Proof
  partner_proof?: Proof
}

/** What everyone signed in may see of someone else. */
export type Person = { id: string; display_name: string; avatar_url: string }

/** Someone in the user's friend lists; the points make their rank. */
export type Friend = Person & { username: string; points: number }

/** GET /api/friends: friends, requests either way, and people the user blocked. */
export type FriendLists = { friends: Friend[]; incoming: Friend[]; outgoing: Friend[]; blocked: Friend[] }

/** Who else sees a goal: everyone, its owner's friends, or nobody (me). */
export type Visibility = 'everyone' | 'friends' | 'me'

/** What someone is to the user; '' when they cannot be asked (nobody can sign in to that account). */
export type Relation = '' | 'self' | 'none' | 'friend' | 'incoming' | 'outgoing' | 'blocked'

/** GET /api/users/{username} */
export type FoundUser = { person: Person; username: string; relation: Relation }

/** GET /api/people: someone the user may add; relation is none, incoming or outgoing. */
export type ListedPerson = { person: Person; relation: Relation }

/** A proposal to do a goal together that waits for an answer. */
export type GoalRequest = {
  id: string
  /** invite: from the goal's owner; ask: from the other person. */
  kind: 'invite' | 'ask'
  /** Made to the user, who accepts or declines it. */
  incoming: boolean
  person: Person
  goal: {
    id: string
    title: string
    category: string
    visibility: Visibility
    points: number
    points_each: number
    target_date: string | null
  }
  created_at: string
}

/** A row of the Rating. Ties share a rank. */
export type Participant = {
  id: string
  display_name: string
  avatar_url: string
  /** 0: a friend without a scored goal yet, so not in the Rating. */
  rank: number
  points: number
  completed: number
  active: number
}

export type Achievement = {
  id: string
  visibility: Visibility
  title: string
  category: string
  points: number
  /** The points have the bonus for doing it together. */
  bonus: boolean
  /** active: still in progress; done: reached. */
  status: 'active' | 'done'
  target_date: string | null
  completed_at: string | null
  reactions: Reactions
  /** This participant's; null until done, and for goals finished before proofs existed. */
  proof: Proof | null
  /** Who it is shared with. */
  partner: Person | null
  /** Whether the viewer, a friend, may do it together with its owner ('' when not). */
  join: '' | 'open' | 'asked' | 'invited'
}

export type ReactionKind = 'up' | 'poop'
/** Counts, and the signed-in user's own reaction ('' when none). */
export type Reactions = { up: number; poop: number; mine: ReactionKind | '' }

export type ParticipantCard = { participant: Participant; relation: Relation; achievements: Achievement[] }

/** deleted_at: set while the chat is in Recently deleted. */
export type Conversation = { id: string; title: string; created_at: string; deleted_at?: string }

export type Message = {
  id: string
  role: 'user' | 'assistant'
  content: string
  /** The coach proposes a goal and asks whether to create it. */
  proposal: boolean
  created_at: string
}

// Requests and answers

export type DevLoginResponse = {
  token: string
  user: User
  /** This sign-in made the account. */
  new_user: boolean
}

export type SendMessageResponse = { messages: [Message, Message]; created_goals: Goal[] }

/** A missing key leaves the field alone; `null` clears target_date. */
export type UpdateGoalInput = Partial<
  Pick<Goal, 'title' | 'description' | 'target_date' | 'category' | 'steps' | 'steps_done'> & {
    /** The steps this edit started from: 409 if the other person changed them. */
    base: { steps: string[]; steps_done: boolean[] }
    /** Sent alone: ticks one step (from 1) that still has this text. */
    tick: { step: number; text: string; done: boolean }
  }
>

/** What the coach gets from Garmin: plain fields of each record, as Garmin names them. */
export type GarminSnapshot = {
  from: string
  to: string
  activities: Record<string, string | number | boolean>[]
  daily_steps?: Record<string, string | number | boolean>[]
}
