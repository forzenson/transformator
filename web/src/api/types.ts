// Shapes from docs/api.md. Keep this file a mirror of that document: when the
// contract changes, change both.

export type User = { id: string; display_name: string }

export type GoalStatus = 'active' | 'done' | 'archived'

export type Goal = {
  id: string
  folder_id: string | null
  title: string
  description: string
  status: GoalStatus
  /** YYYY-MM-DD */
  target_date: string | null
  /** Created by the assistant. */
  from_chat: boolean
  created_at: string
  updated_at: string
}

export type Folder = { id: string; name: string; goal_count: number; created_at: string }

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
  folder_id?: string | null
}

/** A missing key leaves the field alone; `null` clears target_date / folder_id. */
export type UpdateGoalInput = Partial<
  Pick<Goal, 'title' | 'description' | 'status' | 'target_date' | 'folder_id'>
>

export type FolderWithGoals = { folder: Folder; goals: Goal[] }

export type ShareTarget = { goal_id: string } | { folder_id: string }

export type Share = { token: string; url: string }

export type PublicShare =
  | { kind: 'goal'; owner: string; goal: Goal }
  | { kind: 'folder'; owner: string; folder: Folder; goals: Goal[] }
