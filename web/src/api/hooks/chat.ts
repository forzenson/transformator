import { skipToken, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { isApiError, request } from '../client'
import { keys } from '../keys'
import type { Conversation, Goal, Message, SendMessageResponse, Visibility } from '../types'

export function useConversations() {
  return useQuery({
    queryKey: keys.conversations,
    queryFn: ({ signal }) =>
      request<{ conversations: Conversation[] }>('/api/conversations', { signal }).then((r) => r.conversations),
  })
}

/** Starts a chat with the coach; the caller opens it. */
export function useCreateConversation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => request<Conversation>('/api/conversations', { method: 'POST', body: {} }),
    onSuccess: async (c) => {
      // A list on its way may lack this chat. One not loaded yet stays so:
      // seeded with one chat it would hide the rest.
      const list = { queryKey: keys.conversations, exact: true }
      await qc.cancelQueries(list)
      qc.setQueryData<Conversation[]>(keys.conversations, (old) => old && [c, ...old])
      void qc.invalidateQueries(list)
      qc.setQueryData<Message[]>(keys.messages(c.id), [])
    },
  })
}

/** Moves a chat to Recently deleted, where it can be restored for 30 days. */
export function useDeleteConversation() {
  const qc = useQueryClient()
  return useMutation({
    // Already gone (deleted elsewhere) counts as deleted.
    mutationFn: (id: string) =>
      request<void>(`/api/conversations/${id}`, { method: 'DELETE' }).catch((e) => {
        if (!isApiError(e, 404)) throw e
      }),
    onSuccess: (_, id) => {
      qc.setQueryData<Conversation[]>(keys.conversations, (old) => old?.filter((c) => c.id !== id))
      void qc.invalidateQueries({ queryKey: keys.deletedConversations })
    },
  })
}

/** Chats in Recently deleted, the most recently deleted first. */
export function useDeletedConversations() {
  return useQuery({
    queryKey: keys.deletedConversations,
    queryFn: ({ signal }) =>
      request<{ conversations: Conversation[] }>('/api/conversations/deleted', { signal }).then((r) => r.conversations),
  })
}

/** Brings a chat back from Recently deleted. */
export function useRestoreConversation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => request<Conversation>(`/api/conversations/${id}/restore`, { method: 'POST' }),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: keys.conversations, exact: true })
      void qc.invalidateQueries({ queryKey: keys.deletedConversations })
    },
  })
}

/** Deletes a chat in Recently deleted for good; the goals created in it stay. */
export function useDeleteConversationForever() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) =>
      request<void>(`/api/conversations/${id}/forever`, { method: 'DELETE' }).catch((e) => {
        if (!isApiError(e, 404)) throw e
      }),
    onSuccess: (_, id) => {
      qc.setQueryData<Conversation[]>(keys.deletedConversations, (old) => old?.filter((c) => c.id !== id))
      qc.removeQueries({ queryKey: keys.messages(id) })
      qc.removeQueries({ queryKey: keys.createdGoals(id) })
    },
  })
}

export function useMessages(conversationId: string) {
  return useQuery({
    queryKey: keys.messages(conversationId),
    queryFn: ({ signal }) =>
      request<{ messages: Message[] }>(`/api/conversations/${conversationId}/messages`, {
        signal,
      }).then((r) => r.messages),
  })
}

export type CreatedGoalsByMessage = Record<string, Goal[]>

/**
 * Goals the assistant created, keyed by the assistant message that announced
 * them. The API does not return this with GET …/messages, so it lives only in
 * the client cache for this session (see docs/screens.md, Chat TODO).
 */
export function useCreatedGoals(conversationId: string) {
  return useQuery<CreatedGoalsByMessage>({
    queryKey: keys.createdGoals(conversationId),
    queryFn: skipToken,
    initialData: {},
    gcTime: Infinity,
  })
}

/** Who sees the goal under discussion, once chosen in this chat; null: the usual. */
export function useChosenVisibility(conversationId: string) {
  const qc = useQueryClient()
  const queryKey = keys.chosenVisibility(conversationId)
  const { data } = useQuery<Visibility | null>({ queryKey, queryFn: skipToken, initialData: null, gcTime: Infinity })
  return [data, (v: Visibility | null) => qc.setQueryData<Visibility | null>(queryKey, v)] as const
}

/** `visibility`: who sees the goals this message creates. */
export type OutgoingMessage = { content: string; visibility?: Visibility }

export function useSendMessage(conversationId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (message: OutgoingMessage) =>
      request<SendMessageResponse>(`/api/conversations/${conversationId}/messages`, {
        method: 'POST',
        body: message,
      }),
    onSuccess: ({ messages, created_goals }) => {
      qc.setQueryData<Message[]>(keys.messages(conversationId), (old = []) => [...old, ...messages])
      // The first message titles the conversation.
      void qc.invalidateQueries({ queryKey: keys.conversations, exact: true })
      if (created_goals.length > 0) {
        const assistant = messages[1]
        qc.setQueryData<CreatedGoalsByMessage>(keys.createdGoals(conversationId), (old = {}) => ({
          ...old,
          [assistant.id]: created_goals,
        }))
        // The choice was for that goal, not the next one. Here, so that it
        // also ends when the user has left the chat meanwhile.
        qc.setQueryData<Visibility | null>(keys.chosenVisibility(conversationId), null)
        for (const g of created_goals) qc.setQueryData(keys.goal(g.id), g)
        // New goals, maybe in a new category.
        void qc.invalidateQueries({ queryKey: keys.goals, exact: true })
        void qc.invalidateQueries({ queryKey: keys.categories })
        void qc.invalidateQueries({ queryKey: keys.rating })
      }
    },
  })
}
