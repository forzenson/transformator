import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { request } from '../client'
import { keys } from '../keys'
import type { Goal, GoalRequest, Person } from '../types'

/** Proposals to do a goal together, to and from the user. */
export function useGoalRequests() {
  return useQuery({
    queryKey: keys.goalRequests,
    queryFn: ({ signal }) =>
      request<{ requests: GoalRequest[] }>('/api/goal-requests', { signal }).then((r) => r.requests),
    // Someone may ask while the app is open.
    refetchInterval: 60_000,
  })
}

/** Everyone else with an account, to invite. */
export function usePeople(enabled: boolean) {
  return useQuery({
    queryKey: keys.people,
    queryFn: ({ signal }) => request<{ people: Person[] }>('/api/people', { signal }).then((r) => r.people),
    enabled,
  })
}

// Also after a failure: the request or the goal may have changed meanwhile.
function refresh(qc: QueryClient) {
  void qc.invalidateQueries({ queryKey: keys.goalRequests })
  void qc.invalidateQueries({ queryKey: keys.goals })
  void qc.invalidateQueries({ queryKey: keys.categories })
  void qc.invalidateQueries({ queryKey: keys.rating })
}

export function useInvite(goalId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (userId: string) =>
      request<void>(`/api/goals/${goalId}/invite`, { method: 'POST', body: { user_id: userId } }),
    onSettled: () => refresh(qc),
  })
}

export function useAskToJoin() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (goalId: string) => request<void>(`/api/goals/${goalId}/join`, { method: 'POST' }),
    onSettled: () => refresh(qc),
  })
}

export function useAcceptRequest() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => request<Goal>(`/api/goal-requests/${id}/accept`, { method: 'POST' }),
    onSuccess: (g) => qc.setQueryData(keys.goal(g.id), g),
    onSettled: () => refresh(qc),
  })
}

/** Declines a request, or takes back one's own. */
export function useDropRequest() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => request<void>(`/api/goal-requests/${id}`, { method: 'DELETE' }),
    onSettled: () => refresh(qc),
  })
}

export function useLeaveGoal(id: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => request<void>(`/api/goals/${id}/leave`, { method: 'POST' }),
    onSuccess: () => {
      qc.removeQueries({ queryKey: keys.goal(id), exact: true })
      void qc.invalidateQueries({ queryKey: keys.goals, exact: true })
      void qc.invalidateQueries({ queryKey: keys.categories })
      void qc.invalidateQueries({ queryKey: keys.rating })
    },
    onError: () => qc.invalidateQueries({ queryKey: keys.goal(id), exact: true }),
  })
}
