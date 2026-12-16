import { Link } from 'react-router'
import { EmptyState } from '../components/States'

export function NotFoundScreen() {
  return (
    <div className="mx-auto max-w-md">
      <EmptyState
        title="Page not found"
        action={
          <Link to="/" className="font-medium text-brand">
            Go home
          </Link>
        }
      >
        This address does not match any screen.
      </EmptyState>
    </div>
  )
}
