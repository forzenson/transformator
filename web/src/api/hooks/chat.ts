import { skipToken, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { isApiError, request } from '../client'
import { keys } from '../keys'
import type { Conversation, Goal, Message, SendMessageResponse } from '../types'

export function useConversations() {
  return useQuery({
    queryKey: keys.conversations,
    queryFn: ({ signal }) =>
      request<{ conversations: Conversation[] }>('/api/conversations', { signal }).then((r) => r.conversations),
  })
}

export function useCreateConversation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => request<Conversation>('/api/conversations', { method: 'POST', body: {} }),
    onSuccess: (c) => {
      qc.setQueryData<Conversation[]>(keys.conversations, (old) => (old ? [c, ...old] : [c]))
      qc.setQueryData<Message[]>(keys.messages(c.id), [])
    },
  })
}

/** Deletes a chat and its messages; the goals created in it stay. */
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
      // The thread may still be on screen until it navigates away; its
      // messages are left to the cache's own clean-up so it does not refetch.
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

export function useSendMessage(conversationId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (content: string) =>
      request<SendMessageResponse>(`/api/conversations/${conversationId}/messages`, {
        method: 'POST',
        body: { content },
      }),
    // A reply stored just before the connection dropped shows up instead of
    // being sent again by Retry.
    onError: () => void qc.invalidateQueries({ queryKey: keys.messages(conversationId) }),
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
        for (const g of created_goals) qc.setQueryData(keys.goal(g.id), g)
        // New goals, maybe in a new category.
        void qc.invalidateQueries({ queryKey: keys.goals, exact: true })
        void qc.invalidateQueries({ queryKey: keys.categories })
        void qc.invalidateQueries({ queryKey: keys.rating })
      }
    },
  })
}
