// Query keys in one place, so invalidation reads as "everything about goals".

export const keys = {
  me: ['me'] as const,
  // Not under 'me': reloading the profile must not read Garmin again.
  garminActivity: ['garmin-activity'] as const,
  appleDays: ['apple-days'] as const,
  config: ['config'] as const,
  conversations: ['conversations'] as const,
  deletedConversations: ['deleted-conversations'] as const,
  messages: (conversationId: string) => ['conversations', conversationId, 'messages'] as const,
  /** Client-only: goals the assistant created, by assistant message id. */
  createdGoals: (conversationId: string) => ['conversations', conversationId, 'created-goals'] as const,
  /** Client-only: who sees the goal under discussion, once chosen. */
  chosenVisibility: (conversationId: string) => ['conversations', conversationId, 'visibility'] as const,
  goals: ['goals'] as const,
  goal: (id: string) => ['goals', id] as const,
  categories: ['categories'] as const,
  goalRequests: ['goal-requests'] as const,
  friends: ['friends'] as const,
  people: ['people'] as const,
  foundUsers: ['users'] as const,
  foundUser: (username: string) => ['users', username] as const,
  rating: ['rating'] as const,
  participant: (id: string) => ['rating', id] as const,
}
