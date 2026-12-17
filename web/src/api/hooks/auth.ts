import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { request } from '../client'
import { keys } from '../keys'
import type { DevLoginResponse, PublicConfig, User } from '../types'

export function useMe(enabled = true) {
  return useQuery({
    queryKey: keys.me,
    queryFn: ({ signal }) => request<User>('/api/me', { signal }),
    enabled,
    staleTime: Infinity,
  })
}

/** Sign-in methods the server has on (Google client id, dev sign-in). */
export function usePublicConfig() {
  return useQuery({
    queryKey: keys.config,
    queryFn: ({ signal }) => request<PublicConfig>('/api/config', { signal, auth: false }),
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

/** Exchanges the ID token Google gave the page for a session. */
export function useGoogleLogin() {
  return useMutation({
    mutationFn: (credential: string) =>
      request<DevLoginResponse>('/api/auth/google', { method: 'POST', body: { credential }, auth: false }),
  })
}

export type ProfilePatch = Partial<
  Pick<User, 'display_name' | 'country' | 'city' | 'about' | 'height_cm' | 'weight_kg' | 'age' | 'sex' | 'goals_public'>
>

function useMeMutation<V>(fn: (v: V) => Promise<User>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: (user) => {
      qc.setQueryData(keys.me, user)
      // The Rating shows names.
      void qc.invalidateQueries({ queryKey: keys.rating })
    },
  })
}

export function useUpdateMe() {
  return useMeMutation((patch: ProfilePatch) => request<User>('/api/me', { method: 'PATCH', body: patch }))
}

/** Uploads a picture (already resized by the page) as the avatar. */
export function useSetAvatar() {
  return useMeMutation((picture: Blob) => request<User>('/api/me/avatar', { method: 'PUT', blob: picture }))
}

export function useClearAvatar() {
  return useMeMutation(() => request<User>('/api/me/avatar', { method: 'DELETE' }))
}

export function useSetGarminKey() {
  return useMeMutation((apiKey: string) =>
    request<User>('/api/me/garmin', { method: 'PUT', body: { api_key: apiKey } }),
  )
}

export function useClearGarminKey() {
  return useMeMutation(() => request<User>('/api/me/garmin', { method: 'DELETE' }))
}
