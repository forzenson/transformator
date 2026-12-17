// Shapes from docs/api.md. Keep this file a mirror of that document: when the
// contract changes, change both.

export type User = { id: string; display_name: string }

export type GoalStatus = 'active' | 'done' | 'archived'

export type Goal = {
  id: string
  /** A theme such as Health or Career; '' when none. */
  category: string
  title: string
  description: string
  status: GoalStatus
  /** YYYY-MM-DD */
  target_date: string | null
  /** 0–100, set by the coach; earned in the Rating when the goal is done. */
  points: number
  completed_at: string | null
  /** Created by the assistant. */
  from_chat: boolean
  created_at: string
  updated_at: string
}

/** A row of the Rating. Ties share a rank. */
export type Participant = {
  id: string
  display_name: string
  rank: number
  points: number
  completed: number
  active: number
}

export type Achievement = {
  id: string
  title: string
  category: string
  points: number
  completed_at: string | null
}

export type ParticipantCard = { participant: Participant; achievements: Achievement[] }

export type Conversation = { id: string; title: string; created_at: string }

export type Message = {
  id: string
  role: 'user' | 'assistant'
  content: string
  created_at: string
}

// Requests and answers

export type DevLoginResponse = { token: string; user: User }

export type SendMessageResponse = { messages: [Message, Message]; created_goals: Goal[] }

export type CreateGoalInput = {
  title: string
  description?: string
  target_date?: string | null
  category?: string
}

/** A missing key leaves the field alone; `null` clears target_date. */
export type UpdateGoalInput = Partial<
  Pick<Goal, 'title' | 'description' | 'status' | 'target_date' | 'category'>
>

export type ShareTarget = { goal_id: string }

export type Share = { token: string; url: string }

export type PublicShare = { kind: 'goal'; owner: string; goal: Goal }
