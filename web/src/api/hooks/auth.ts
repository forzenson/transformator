import { useMutation, useQuery } from '@tanstack/react-query'
import { request } from '../client'
import { keys } from '../keys'
import type { DevLoginResponse, User } from '../types'

export function useMe(enabled = true) {
  return useQuery({
    queryKey: keys.me,
    queryFn: ({ signal }) => request<User>('/api/me', { signal }),
    enabled,
    staleTime: Infinity,
  })
}

/** Dev-only sign-in: creates a new user each time (see docs/api.md). */
export function useDevLogin() {
  return useMutation({
    mutationFn: (displayName: string) =>
      request<DevLoginResponse>('/api/auth/dev-login', {
        method: 'POST',
        body: { display_name: displayName },
        auth: false,
      }),
  })
}
