import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { request } from '../client'
import { keys } from '../keys'
import type { CreateGoalInput, Goal, UpdateGoalInput } from '../types'

export function useGoals() {
  return useQuery({
    queryKey: keys.goals,
    queryFn: ({ signal }) => request<{ goals: Goal[] }>('/api/goals', { signal }).then((r) => r.goals),
  })
}

export function useGoal(id: string) {
  return useQuery({
    queryKey: keys.goal(id),
    queryFn: ({ signal }) => request<Goal>(`/api/goals/${id}`, { signal }),
  })
}

// A goal change can move it between folders and changes folder counts, so the
// goal list and every folder query are refreshed.
function refreshLists(qc: QueryClient) {
  void qc.invalidateQueries({ queryKey: keys.goals, exact: true })
  void qc.invalidateQueries({ queryKey: keys.folders })
}

export function useCreateGoal() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateGoalInput) =>
      request<Goal>('/api/goals', { method: 'POST', body: input }),
    onSuccess: (g) => {
      qc.setQueryData(keys.goal(g.id), g)
      refreshLists(qc)
    },
  })
}

export function useUpdateGoal(id: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (patch: UpdateGoalInput) =>
      request<Goal>(`/api/goals/${id}`, { method: 'PATCH', body: patch }),
    onSuccess: (g) => {
      qc.setQueryData(keys.goal(id), g)
      refreshLists(qc)
    },
  })
}

export function useDeleteGoal(id: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => request<void>(`/api/goals/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.removeQueries({ queryKey: keys.goal(id), exact: true })
      refreshLists(qc)
    },
  })
}
