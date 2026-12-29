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
export function refreshLists(qc: QueryClient) {
  void qc.invalidateQueries({ queryKey: keys.goals, exact: true })
  void qc.invalidateQueries({ queryKey: keys.categories })
  void qc.invalidateQueries({ queryKey: keys.rating })
  void qc.invalidateQueries({ queryKey: keys.goalRequests })
}

// 409: the goal was finished elsewhere (another device); show it as it is.
// 404: it may go on under a new id (see GoalDetailScreen).
function reloadIfFinished(qc: QueryClient, id: string, e: unknown) {
  if (isApiError(e, 409) || isApiError(e, 404)) {
    void qc.invalidateQueries({ queryKey: keys.goal(id), exact: true })
    refreshLists(qc)
  }
}

/** Why a change was refused, in words; not found, on a goal still open here, means the two have parted. */
export const refusal = (e: unknown) =>
  isApiError(e, 404) ? new Error('This goal has just changed. What you typed is kept: try again.') : e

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

/** Finishes an active goal with a proof: text, and maybe a photo. A shared one waits for the other person. */
export function useCompleteGoal(id: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ text, photo, doneOn }: { text: string; photo: Blob | null; doneOn?: string }) => {
      const form = new FormData()
      form.set('text', text)
      if (doneOn) form.set('done_on', doneOn)
      if (photo) form.set('photo', photo, 'proof.jpg')
      return request<Goal>(`/api/goals/${id}/complete`, { method: 'POST', form })
    },
    onSuccess: async (g) => {
      // A reload that began before would bring it back as it was.
      await qc.cancelQueries({ queryKey: keys.goal(id), exact: true })
      qc.setQueryData(keys.goal(id), g)
      refreshLists(qc)
    },
    onError: (e) => reloadIfFinished(qc, id, e),
  })
}

/** Stops waiting for the other person of a goal the user has finished; answers with the user's own goal. */
export function useFinishAlone(id: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => request<Goal>(`/api/goals/${id}/finish-alone`, { method: 'POST' }),
    onSuccess: async (g) => {
      await qc.cancelQueries({ queryKey: keys.goal(id), exact: true })
      qc.setQueryData(keys.goal(g.id), g)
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
    onSuccess: async (g) => {
      // A reload that began before would bring it back as it was.
      await qc.cancelQueries({ queryKey: keys.goal(id), exact: true })
      qc.setQueryData(keys.goal(id), g)
      refreshLists(qc)
    },
    onError: (e) => reloadIfFinished(qc, id, e),
  })
}

/** A new date for a goal past its own, for half the points; also brings back an expired one. */
export function useExtendGoal(id: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (target_date: string) =>
      request<Goal>(`/api/goals/${id}/extend`, { method: 'POST', body: { target_date } }),
    onSuccess: async (g) => {
      await qc.cancelQueries({ queryKey: keys.goal(id), exact: true })
      qc.setQueryData(keys.goal(id), g)
      refreshLists(qc)
    },
    onError: (e) => reloadIfFinished(qc, id, e),
  })
}

/** A proof photo, `by` one of the two people of a shared goal (it needs the token, so <img> cannot load it itself). */
export function useProofPhoto(goalId: string, by: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: [...keys.goal(goalId), 'proof-photo', by],
    queryFn: ({ signal }) => requestBlob(`/api/goals/${goalId}/proof/photo${by ? `?by=${by}` : ''}`, signal),
    enabled,
    staleTime: Infinity,
    gcTime: 10 * 60_000,
  })
}
