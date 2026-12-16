import { useMutation, useQuery } from '@tanstack/react-query'
import { isApiError, request } from '../client'
import { keys } from '../keys'
import type { PublicShare, Share, ShareTarget } from '../types'

export function useCreateShare() {
  return useMutation({
    mutationFn: (target: ShareTarget) => request<Share>('/api/shares', { method: 'POST', body: target }),
  })
}

export function useRevokeShare() {
  return useMutation({
    mutationFn: (token: string) =>
      request<void>(`/api/shares/${encodeURIComponent(token)}`, { method: 'DELETE' }),
  })
}

/** Public, no sign-in. A 404 means the link was revoked or never existed. */
export function usePublicShare(token: string) {
  return useQuery({
    queryKey: keys.publicShare(token),
    queryFn: ({ signal }) =>
      request<PublicShare>(`/api/public/shares/${encodeURIComponent(token)}`, {
        signal,
        auth: false,
      }),
    retry: (count, err) => !isApiError(err, 404) && count < 2,
  })
}
