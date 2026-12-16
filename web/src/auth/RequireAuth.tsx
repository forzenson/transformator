import { Navigate, Outlet, useLocation } from 'react-router'
import { useAuth } from './useAuth'

/** Routes inside need a session; without one they go to /sign-in and come back after. */
export function RequireAuth() {
  const { token } = useAuth()
  const location = useLocation()
  if (!token) {
    const from = location.pathname + location.search
    return <Navigate to={`/sign-in?from=${encodeURIComponent(from)}`} replace />
  }
  return <Outlet />
}
