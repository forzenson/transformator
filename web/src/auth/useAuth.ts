import { use } from 'react'
import { AuthContext, type AuthValue } from './context'

export function useAuth(): AuthValue {
  const v = use(AuthContext)
  if (!v) throw new Error('useAuth must be used inside <AuthProvider>')
  return v
}
