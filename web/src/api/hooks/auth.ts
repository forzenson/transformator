import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { isApiError, request } from '../client'
import { keys } from '../keys'
import type { AppleDay, DevLoginResponse, GarminSnapshot, PublicConfig, User } from '../types'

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

/** Signs in with an email and a password. */
export function usePasswordLogin() {
  return useMutation({
    mutationFn: (body: { email: string; password: string }) =>
      request<DevLoginResponse>('/api/auth/login', { method: 'POST', body, auth: false }),
  })
}

/** Creates an account with an email and a password and signs it in. */
export function useRegister() {
  return useMutation({
    mutationFn: (body: { email: string; password: string; display_name: string }) =>
      request<DevLoginResponse>('/api/auth/register', { method: 'POST', body, auth: false }),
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
  Pick<
    User,
    | 'display_name'
    | 'username'
    | 'country'
    | 'city'
    | 'about'
    | 'height_cm'
    | 'weight_kg'
    | 'age'
    | 'sex'
    | 'goal_visibility'
  >
>

function useMeMutation<V>(fn: (v: V) => Promise<User>, garminKey = false) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: (user) => {
      qc.setQueryData(keys.me, user)
      // The Rating shows names; only a new Garmin key means new Garmin data.
      void qc.invalidateQueries({ queryKey: keys.rating })
      if (garminKey) void qc.invalidateQueries({ queryKey: keys.garminActivity })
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

/** The participant's recent Garmin data, as the coach gets it. */
export function useGarminActivity(enabled: boolean) {
  const qc = useQueryClient()
  return useQuery({
    queryKey: keys.garminActivity,
    queryFn: async ({ signal }) => {
      try {
        return await request<GarminSnapshot>('/api/me/garmin/activity', { signal })
      } catch (e) {
        // The key was just refused: reload the profile so it says so.
        if (isApiError(e, 409)) void qc.invalidateQueries({ queryKey: keys.me })
        throw e
      }
    },
    enabled,
    staleTime: 5 * 60_000,
    retry: false,
  })
}

export function useSetGarminKey() {
  return useMeMutation(
    (apiKey: string) => request<User>('/api/me/garmin', { method: 'PUT', body: { api_key: apiKey } }),
    true,
  )
}

export function useClearGarminKey() {
  return useMeMutation(() => request<User>('/api/me/garmin', { method: 'DELETE' }), true)
}

/** The last weeks from the Apple Watch, as the coach gets them, newest first. */
export function useAppleDays(enabled: boolean) {
  return useQuery({
    queryKey: keys.appleDays,
    queryFn: ({ signal }) => request<{ days: AppleDay[] }>('/api/me/apple', { signal }).then((r) => r.days),
    enabled,
    // Until the first data comes: the person is setting up the Shortcut now.
    refetchInterval: ({ state }) => (state.data?.length === 0 ? 10_000 : false),
  })
}

/** Makes a new key, replacing any earlier one. The answer is the only time it is shown. */
export function useCreateAppleKey() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () =>
      request<{ user: User; key: string }>('/api/me/apple', {
        method: 'PUT',
        body: { time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone },
      }),
    onSuccess: ({ user }) => {
      qc.setQueryData(keys.me, user)
      void qc.invalidateQueries({ queryKey: keys.appleDays })
    },
  })
}

/** Forgets the key and deletes the data it brought. */
export function useClearAppleKey() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => request<User>('/api/me/apple', { method: 'DELETE' }),
    onSuccess: (user) => {
      qc.setQueryData(keys.me, user)
      qc.removeQueries({ queryKey: keys.appleDays })
    },
  })
}
