import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { isApiError, request, requestBlob } from '../client'
import { keys } from '../keys'
import type { Goal, UpdateGoalInput, Visibility } from '../types'

export function useGoals() {
  return useQuery({
    queryKey: keys.goals,
    queryFn: ({ signal }) => request<{ goals: Goal[] }>('/api/goals', { signal }).then((r) => r.goals),
  })
}

/** The user's own categories, for filters and suggestions. */
export function useCategories() {
  return useQuery({
    queryKey: keys.categories,
    queryFn: ({ signal }) => request<{ categories: string[] }>('/api/categories', { signal }).then((r) => r.categories),
  })
}

export function useGoal(id: string) {
  return useQuery({
    queryKey: keys.goal(id),
    queryFn: ({ signal }) => request<Goal>(`/api/goals/${id}`, { signal }),
    // A partner ticks steps too: keep up with them.
    refetchInterval: ({ state: { data: g } }) => (g?.partner && g.status === 'active' ? 15_000 : false),
  })
}

// A goal change can add a category, when it is done moves the Rating, and ends
// or renames what its open requests are about.
function refreshLists(qc: QueryClient) {
  void qc.invalidateQueries({ queryKey: keys.goals, exact: true })
  void qc.invalidateQueries({ queryKey: keys.categories })
  void qc.invalidateQueries({ queryKey: keys.rating })
  void qc.invalidateQueries({ queryKey: keys.goalRequests })
}

// 409: the goal was finished elsewhere (another device); show it as it is.
function reloadIfFinished(qc: QueryClient, id: string, e: unknown) {
  if (isApiError(e, 409)) {
    void qc.invalidateQueries({ queryKey: keys.goal(id), exact: true })
    refreshLists(qc)
  }
}

/** `queue`: changes with the same name run one after another, in order. */
export function useUpdateGoal(id: string, queue?: string) {
  const qc = useQueryClient()
  return useMutation({
    scope: queue ? { id: `${queue}-${id}` } : undefined,
    // A reload under way would bring the goal back as it was before.
    onMutate: () => qc.cancelQueries({ queryKey: keys.goal(id), exact: true }),
    mutationFn: (patch: UpdateGoalInput) => request<Goal>(`/api/goals/${id}`, { method: 'PATCH', body: patch }),
    onSuccess: async (g) => {
      // So would one that began while this change was being saved.
      await qc.cancelQueries({ queryKey: keys.goal(id), exact: true })
      qc.setQueryData(keys.goal(id), g)
      refreshLists(qc)
    },
    onError: (e) => reloadIfFinished(qc, id, e),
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

/** Marks an active goal done with its proof: text, and maybe a photo. */
export function useCompleteGoal(id: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ text, photo }: { text: string; photo: Blob | null }) => {
      const form = new FormData()
      form.set('text', text)
      if (photo) form.set('photo', photo, 'proof.jpg')
      return request<Goal>(`/api/goals/${id}/complete`, { method: 'POST', form })
    },
    onSuccess: (g) => {
      qc.setQueryData(keys.goal(id), g)
      refreshLists(qc)
    },
    onError: (e) => reloadIfFinished(qc, id, e),
  })
}

/** Changes who sees the goal, shown at once; the last choice wins. */
export function useSetVisibility(id: string) {
  const qc = useQueryClient()
  const key = { queryKey: keys.goal(id), exact: true }
  return useMutation({
    scope: { id: `visibility-${id}` },
    mutationFn: (visibility: Visibility) =>
      request<Goal>(`/api/goals/${id}/visibility`, { method: 'PUT', body: { visibility } }),
    onSettled: () => {
      refreshLists(qc)
      return qc.invalidateQueries(key)
    },
  })
}

/** Gives up an active goal: no points, and no way back. */
export function useAbandonGoal(id: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => request<Goal>(`/api/goals/${id}/abandon`, { method: 'POST' }),
    onSuccess: (g) => {
      qc.setQueryData(keys.goal(id), g)
      refreshLists(qc)
    },
    onError: (e) => reloadIfFinished(qc, id, e),
  })
}

/** A proof photo (it needs the token, so <img> cannot load it itself). */
export function useProofPhoto(goalId: string, enabled: boolean) {
  return useQuery({
    queryKey: [...keys.goal(goalId), 'proof-photo'],
    queryFn: ({ signal }) => requestBlob(`/api/goals/${goalId}/proof/photo`, signal),
    enabled,
    staleTime: Infinity,
    gcTime: 10 * 60_000,
  })
}
