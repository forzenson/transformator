import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { request } from '../client'
import { keys } from '../keys'
import type { FoundUser, FriendLists, ListedPerson } from '../types'

export function useFriends() {
  return useQuery({
    queryKey: keys.friends,
    queryFn: ({ signal }) => request<FriendLists>('/api/friends', { signal }),
    // Someone may ask while the app is open.
    refetchInterval: 60_000,
  })
}

/** Everyone the user may still add. */
export function usePeople() {
  return useQuery({
    queryKey: keys.people,
    queryFn: async ({ signal }) => (await request<{ people: ListedPerson[] }>('/api/people', { signal })).people,
  })
}

/** The person with exactly this username. */
export function useFoundUser(username: string) {
  return useQuery({
    queryKey: keys.foundUser(username),
    queryFn: ({ signal }) => request<FoundUser>(`/api/users/${encodeURIComponent(username)}`, { signal }),
    enabled: !!username,
  })
}

function useFriendMutation(fn: (id: string) => Promise<void>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    // Also after a failure: the other side may have acted meanwhile. Who is a
    // friend decides what shows in the Rating and who shares which goal.
    onSettled: () =>
      Promise.all(
        [keys.friends, keys.people, keys.foundUsers, keys.rating, keys.goalRequests, keys.goals, keys.categories].map(
          (queryKey) => qc.invalidateQueries({ queryKey }),
        ),
      ),
  })
}

/** Asks someone to be friends, or accepts when they have asked already. */
export const useAskFriend = () =>
  useFriendMutation((id) => request<void>('/api/friends', { method: 'POST', body: { user_id: id } }))

export const useAcceptFriend = () =>
  useFriendMutation((id) => request<void>(`/api/friends/${id}/accept`, { method: 'POST' }))

/** Ends a friendship, declines a request or takes back one's own. */
export const useRemoveFriend = () =>
  useFriendMutation((id) => request<void>(`/api/friends/${id}`, { method: 'DELETE' }))

export const useBlock = () => useFriendMutation((id) => request<void>(`/api/blocks/${id}`, { method: 'PUT' }))

export const useUnblock = () => useFriendMutation((id) => request<void>(`/api/blocks/${id}`, { method: 'DELETE' }))
