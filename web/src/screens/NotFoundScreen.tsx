import { Link } from 'react-router'
import { MessageScreen } from '../components/MessageScreen'
import { EmptyState } from '../components/States'
import { t } from '../lib/i18n'

export function NotFoundScreen() {
  return (
    <MessageScreen>
      <EmptyState
        title={t('Page not found')}
        action={
          <Link to="/" className="flex min-h-11 items-center text-body font-bold underline underline-offset-4">
            {t('Go home')}
          </Link>
        }
      >
        {t('This address does not match any screen.')}
      </EmptyState>
    </MessageScreen>
  )
}
