import { isApiError } from '../../api/client'
import { isUsername } from '../../lib/username'
import { useFoundUser } from '../../api/hooks/friends'
import { Avatar } from '../../components/Avatar'
import { Card } from '../../components/Card'
import { EmptyState, ErrorState, Loading } from '../../components/States'
import { RelationAction } from './RelationAction'
import { t } from '../../lib/i18n'

/** Whoever has this username, with a button to add them. */
export function FoundPerson({ username }: { username: string }) {
  const found = useFoundUser(username)
  if (!isUsername(username))
    return <EmptyState title={t('Nobody found')}>{t('This is not a username. Check the link.')}</EmptyState>
  if (found.isPending) return <Loading />
  if (isApiError(found.error, 404))
    return (
      <EmptyState title={t('Nobody found')}>
        {t('Nobody has the username @{name}. The link may be out of date: look for them under Friends, Add friend.', {
          name: username,
        })}
      </EmptyState>
    )
  if (!found.data) return <ErrorState error={found.error} onRetry={() => found.refetch()} />
  const { person, relation } = found.data
  return (
    <Card className="flex flex-col gap-4">
      <div className="flex items-center gap-4">
        <Avatar name={person.display_name} url={person.avatar_url} size="size-16 text-goal" />
        <div className="min-w-0 flex-1">
          <p className="text-goal-sm font-extrabold wrap-break-word">{person.display_name}</p>
          <p className="truncate text-body font-medium opacity-72">@{found.data.username}</p>
        </div>
      </div>
      <RelationAction person={person} relation={relation} />
    </Card>
  )
}
