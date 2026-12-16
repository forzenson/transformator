// Query keys in one place, so invalidation reads as "everything about goals".

export const keys = {
  me: ['me'] as const,
  conversations: ['conversations'] as const,
  messages: (conversationId: string) => ['conversations', conversationId, 'messages'] as const,
  /** Client-only: goals the assistant created, by assistant message id. */
  createdGoals: (conversationId: string) => ['conversations', conversationId, 'created-goals'] as const,
  goals: ['goals'] as const,
  goal: (id: string) => ['goals', id] as const,
  folders: ['folders'] as const,
  folder: (id: string) => ['folders', id] as const,
  publicShare: (token: string) => ['public-share', token] as const,
}
