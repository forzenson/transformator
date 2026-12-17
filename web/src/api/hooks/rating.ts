import { useQuery } from '@tanstack/react-query'
import { request } from '../client'
import { keys } from '../keys'
import type { Participant, ParticipantCard } from '../types'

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
