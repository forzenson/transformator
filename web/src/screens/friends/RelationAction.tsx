import { UserPlus } from 'lucide-react'
import type { ComponentProps } from 'react'
import { useAcceptFriend, useAskFriend } from '../../api/hooks/friends'
import type { Person, Relation } from '../../api/types'
import { Button } from '../../components/Button'
import { ErrorText } from '../../components/States'

type Props = { person: Person; relation: Relation; variant?: ComponentProps<typeof Button>['variant'] }

const says: Partial<Record<Relation, string>> = {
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
          Add friend
        </Button>
      ) : relation === 'incoming' ? (
        <>
          <p className="text-body font-semibold">{person.display_name} wants to be friends.</p>
          <Button variant={variant} loading={accept.isPending} onClick={() => accept.mutate(person.id)}>
            Accept
          </Button>
        </>
      ) : (
        <p className="text-body font-semibold">{says[relation]}</p>
      )}
      <ErrorText error={ask.error ?? accept.error} />
    </div>
  )
}
