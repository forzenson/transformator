import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { request } from '../client'
import { keys } from '../keys'
import type { Participant, ParticipantCard, ReactionKind, Reactions } from '../types'

export function useRating() {
  return useQuery({
    queryKey: keys.rating,
    queryFn: ({ signal }) =>
      request<{ participants: Participant[] }>('/api/rating', { signal }).then((r) => r.participants),
  })
}

export function useParticipant(id: string) {
  return useQuery({
    queryKey: keys.participant(id),
    queryFn: ({ signal }) => request<ParticipantCard>(`/api/rating/${id}`, { signal }),
  })
}

/** Gives, switches or takes back ('') a reaction to someone's achievement. */
export function useReact(ownerId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ goalId, kind }: { goalId: string; kind: ReactionKind | '' }) =>
      request<Reactions>(`/api/achievements/${goalId}/reaction`, { method: 'PUT', body: { kind } }),
    onSuccess: (reactions, { goalId }) => {
      qc.setQueryData<ParticipantCard>(
        keys.participant(ownerId),
        (card) =>
          card && {
            ...card,
            achievements: card.achievements.map((a) => (a.id === goalId ? { ...a, reactions } : a)),
          },
      )
    },
    // The achievement may have gone private or back to active: reload the card.
    onError: () => qc.invalidateQueries({ queryKey: keys.participant(ownerId) }),
  })
}
