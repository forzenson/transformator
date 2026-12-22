import { Link, useRouteError } from 'react-router'
import { MessageScreen } from '../components/MessageScreen'
import { ErrorState } from '../components/States'

/** Last resort for an error thrown while rendering a screen. */
export function RouteErrorScreen() {
  const error = useRouteError()
  return (
    <MessageScreen>
      <ErrorState error={error} onRetry={() => window.location.reload()} />
      <Link
        to="/"
        className="inline-flex min-h-11 items-center self-center text-body font-bold text-white underline underline-offset-4"
      >
        Go home
      </Link>
    </MessageScreen>
  )
}
