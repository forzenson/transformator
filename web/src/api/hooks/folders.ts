import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { request } from '../client'
import { keys } from '../keys'
import type { Folder, FolderWithGoals } from '../types'

export function useFolders() {
  return useQuery({
    queryKey: keys.folders,
    queryFn: ({ signal }) =>
      request<{ folders: Folder[] }>('/api/folders', { signal }).then((r) => r.folders),
  })
}

export function useFolder(id: string) {
  return useQuery({
    queryKey: keys.folder(id),
    queryFn: ({ signal }) => request<FolderWithGoals>(`/api/folders/${id}`, { signal }),
  })
}

export function useCreateFolder() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (name: string) => request<Folder>('/api/folders', { method: 'POST', body: { name } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.folders }),
  })
}

export function useRenameFolder(id: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (name: string) =>
      request<Folder>(`/api/folders/${id}`, { method: 'PATCH', body: { name } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.folders }),
  })
}

export function useDeleteFolder(id: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => request<void>(`/api/folders/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.removeQueries({ queryKey: keys.folder(id), exact: true })
      void qc.invalidateQueries({ queryKey: keys.folders, exact: true })
      // Its goals stay, without a folder.
      void qc.invalidateQueries({ queryKey: keys.goals })
    },
  })
}
