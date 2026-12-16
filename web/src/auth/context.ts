import { createContext } from 'react'
import type { User } from '../api/types'

export type AuthValue = {
  token: string | null
  signIn: (token: string, user: User) => void
  signOut: () => void
}

export const AuthContext = createContext<AuthValue | null>(null)
