import { Link, useRouteError } from 'react-router'
import { ErrorState } from '../components/States'

/** Last resort for an error thrown while rendering a screen. */
export function RouteErrorScreen() {
  const error = useRouteError()
  return (
    <div className="mx-auto max-w-md">
      <ErrorState error={error} onRetry={() => window.location.reload()} />
      <p className="text-center">
        <Link to="/" className="text-sm font-medium text-brand">
          Go home
        </Link>
      </p>
    </div>
  )
}
