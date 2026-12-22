import { Link } from 'react-router'
import { MessageScreen } from '../components/MessageScreen'
import { EmptyState } from '../components/States'

export function NotFoundScreen() {
  return (
    <MessageScreen>
      <EmptyState
        title="Page not found"
        action={
          <Link to="/" className="flex min-h-11 items-center text-body font-bold underline underline-offset-4">
            Go home
          </Link>
        }
      >
        This address does not match any screen.
      </EmptyState>
    </MessageScreen>
  )
}
