import { UserPlus } from 'lucide-react'
import type { ComponentProps } from 'react'
import { useAcceptFriend, useAskFriend } from '../../api/hooks/friends'
import type { Person, Relation } from '../../api/types'
import { Button } from '../../components/Button'
import { ErrorText } from '../../components/States'
import { t, type Key } from '../../lib/i18n'

type Props = { person: Person; relation: Relation; variant?: ComponentProps<typeof Button>['variant'] }

const says: Partial<Record<Relation, Key>> = {
  self: 'This is you.',
  friend: 'You are friends.',
  outgoing: 'Request sent, no answer yet.',
  blocked: 'You blocked this person. Unblock them under Friends, Blocked.',
}

/** The next step with someone: add them, accept their request, or where it stands. */
export function RelationAction({ person, relation, variant }: Props) {
  const ask = useAskFriend()
  const accept = useAcceptFriend()
  return (
    <div className="flex flex-col items-start gap-2">
      {relation === 'none' ? (
        <Button variant={variant} loading={ask.isPending} onClick={() => ask.mutate(person.id)}>
          <UserPlus aria-hidden="true" size={18} />
          {t('Add friend')}
        </Button>
      ) : relation === 'incoming' ? (
        <>
          <p className="text-body font-semibold">{t('{name} wants to be friends.', { name: person.display_name })}</p>
          <Button variant={variant} loading={accept.isPending} onClick={() => accept.mutate(person.id)}>
            {t('Accept')}
          </Button>
        </>
      ) : (
        <p className="text-body font-semibold">{says[relation] ? t(says[relation]) : null}</p>
      )}
      <ErrorText error={ask.error ?? accept.error} />
    </div>
  )
}
