import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router'
import { useFriends } from '../../api/hooks/friends'
import { Avatar } from '../../components/Avatar'
import { plural, t } from '../../lib/i18n'

const FACES = 4

/** Friends on the Profile: how many, a few faces, and new requests. */
export function FriendsBlock() {
  const { data } = useFriends()
  const asked = data?.incoming.length ?? 0
  return (
    <Link
      to={asked > 0 ? '/friends?tab=requests' : '/friends'}
      viewTransition
      className="flex min-h-20 items-center gap-3 rounded-card bg-white p-5 text-onyx transition active:scale-[0.99]"
    >
      <span className="min-w-0 flex-1">
        <span className="block font-display text-section">{t('Friends')}</span>
        {data ? (
          <span className="block text-body font-medium opacity-72">
            {data.friends.length > 0 ? plural(data.friends.length, 'friend') : t('Add your first friend')}
          </span>
        ) : null}
      </span>
      <span aria-hidden="true" className="flex -space-x-3">
        {data?.friends.slice(0, FACES).map((f) => (
          <Avatar key={f.id} name={f.display_name} url={f.avatar_url} size="size-10 text-body border-2 border-white" />
        ))}
      </span>
      {asked > 0 ? (
        <span className="flex h-7 min-w-7 items-center justify-center rounded-full bg-crimson px-2 text-label font-extrabold text-white">
          <span aria-hidden="true">{asked}</span>
          <span className="sr-only">{plural(asked, 'new request')}</span>
        </span>
      ) : null}
      <ChevronRight aria-hidden="true" size={20} className="shrink-0" />
    </Link>
  )
}
