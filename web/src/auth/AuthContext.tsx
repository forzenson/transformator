import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { keys } from '../api/keys'
import type { User } from '../api/types'
import { forgetAsked } from '../lib/checkIn'
import { AuthContext, type AuthValue } from './context'
import { clearToken, getToken, setToken, subscribe } from './token'

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  const token = useSyncExternalStore(subscribe, getToken)

  // Signed out (by the user or by a 401): forget the previous user's data.
  // Only on the change, not on first render, so public pages keep their queries.
  const previous = useRef(token)
  useEffect(() => {
    if (previous.current !== null && token === null) {
      qc.clear()
      forgetAsked()
    }
    previous.current = token
  }, [token, qc])

  const signIn = useCallback(
    (t: string, user: User) => {
      qc.clear()
      qc.setQueryData(keys.me, user)
      setToken(t)
    },
    [qc],
  )

  const value = useMemo<AuthValue>(() => ({ token, signIn, signOut: clearToken }), [token, signIn])
  return <AuthContext value={value}>{children}</AuthContext>
}
