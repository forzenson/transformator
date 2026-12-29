import { Ellipsis } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useAcceptFriend, useBlock, useFriends, useRemoveFriend, useUnblock } from '../../api/hooks/friends'
import type { Friend, FriendLists } from '../../api/types'
import { ActionBlock } from '../../components/ActionBlock'
import { Avatar } from '../../components/Avatar'
import { Button } from '../../components/Button'
import { IconButton } from '../../components/IconButton'
import { Input } from '../../components/Input'
import { RankBadge } from '../../components/Rank'
import { Screen } from '../../components/Screen'
import { ScreenHeader } from '../../components/ScreenHeader'
import { Sheet } from '../../components/Sheet'
import { EmptyState, ErrorState, ErrorText, Loading } from '../../components/States'
import { cn } from '../../lib/cn'
import { AddFriendSheet } from './AddFriendSheet'

const tabs = [
  { id: 'friends', label: 'Friends' },
  { id: 'requests', label: 'Requests' },
  { id: 'blocked', label: 'Blocked' },
] as const
type Tab = (typeof tabs)[number]['id']

export function FriendsScreen() {
  const lists = useFriends()
  const [params, setParams] = useSearchParams()
  // ?add opens the sheet: the way here from a goal with nobody to invite.
  const [adding, setAdding] = useState(params.has('add'))
  function closeAdd() {
    setAdding(false)
    // Else a reload or Back would open it again.
    if (params.has('add')) setParams((p) => (p.delete('add'), p), { replace: true })
  }
  const tab: Tab = tabs.find((t) => t.id === params.get('tab'))?.id ?? 'friends'
  const asked = lists.data?.incoming.length ?? 0
  return (
    <Screen tone="teal">
      <ScreenHeader title="Friends" back="/profile" />
      <ActionBlock label="Add friend" tone="lime" onClick={() => setAdding(true)} />
      <div className="relative -mt-overlap flex flex-col gap-pack">
        <div role="group" aria-label="Lists" className="grid grid-cols-3 gap-1 rounded-full bg-onyx p-1.5">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={tab === t.id}
              onClick={() => setParams(t.id === 'friends' ? {} : { tab: t.id }, { replace: true })}
              className={cn(
                'flex min-h-11 items-center justify-center gap-1.5 rounded-full text-body font-bold transition',
                tab === t.id ? 'bg-lime text-onyx' : 'text-white',
              )}
            >
              {t.label}
              {t.id === 'requests' && asked > 0 ? (
                <span className="flex size-5 items-center justify-center rounded-full bg-crimson text-label font-extrabold text-white">
                  {asked}
                </span>
              ) : null}
            </button>
          ))}
        </div>
        {lists.isPending ? (
          <Loading />
        ) : !lists.data ? (
          <ErrorState error={lists.error} onRetry={() => lists.refetch()} />
        ) : tab === 'friends' ? (
          <Friends friends={lists.data.friends} onAdd={() => setAdding(true)} />
        ) : tab === 'requests' ? (
          <Requests lists={lists.data} />
        ) : (
          <Blocked people={lists.data.blocked} />
        )}
      </div>
      <AddFriendSheet open={adding} onClose={closeAdd} />
    </Screen>
  )
}

function Friends({ friends, onAdd }: { friends: Friend[]; onAdd: () => void }) {
  const [find, setFind] = useState('')
  const [menuId, setMenuId] = useState<string | null>(null)
  const menu = friends.find((f) => f.id === menuId) ?? null
  // Gone from the list, the menu must not open again when they are back.
  if (menuId && !menu) setMenuId(null)
  if (friends.length === 0)
    return (
      <EmptyState title="No friends yet" action={<Button onClick={onAdd}>Add friend</Button>}>
        With friends you do goals together and follow each other’s progress.
      </EmptyState>
    )
  const wanted = find.trim().replace(/^@/, '').toLowerCase()
  const shown = friends.filter((f) => f.display_name.toLowerCase().includes(wanted) || f.username.includes(wanted))
  return (
    <>
      <div className="rounded-card bg-white p-5 text-onyx">
        <Input label="Find a friend" type="search" value={find} onChange={(e) => setFind(e.target.value)} />
      </div>
      {shown.length === 0 ? (
        <EmptyState title="Nobody found">None of your friends has this name or username.</EmptyState>
      ) : (
        <ul aria-label="Friends" className="flex flex-col gap-pack">
          {shown.map((f) => (
            <Row key={f.id} person={f} opens>
              <IconButton
                label={`More about ${f.display_name}`}
                size="sm"
                className="z-10"
                onClick={() => setMenuId(f.id)}
              >
                <Ellipsis aria-hidden="true" size={20} />
              </IconButton>
            </Row>
          ))}
        </ul>
      )}
      <FriendMenu friend={menu} onClose={() => setMenuId(null)} />
    </>
  )
}

function FriendMenu({ friend, onClose }: { friend: Friend | null; onClose: () => void }) {
  const remove = useRemoveFriend()
  const block = useBlock()
  const busy = remove.isPending || block.isPending
  const name = friend?.display_name ?? ''
  function close() {
    remove.reset()
    block.reset()
    onClose()
  }
  function onRemove() {
    if (
      window.confirm(
        `Remove ${name} from friends? They no longer see what you show only to friends. Goals you are doing together go on.`,
      )
    )
      remove.mutate(friend!.id, { onSuccess: close })
  }
  return (
    <Sheet open={!!friend} title={name} onClose={close}>
      <div className="flex flex-col gap-2">
        <Button variant="secondary" block onClick={onRemove} loading={remove.isPending} disabled={busy}>
          Remove friend
        </Button>
        <Button
          variant="danger"
          block
          onClick={() => confirmBlock(name) && block.mutate(friend!.id, { onSuccess: close })}
          loading={block.isPending}
          disabled={busy}
        >
          Block
        </Button>
        <ErrorText error={remove.error ?? block.error} />
      </div>
    </Sheet>
  )
}

const confirmBlock = (name: string) =>
  window.confirm(
    `Block ${name}? You no longer see each other, and they cannot send you requests or invitations. Goals you are doing together end up with whoever made them; if one of you has finished, each keeps their own.`,
  )

function Requests({ lists: { incoming, outgoing } }: { lists: FriendLists }) {
  if (incoming.length + outgoing.length === 0)
    return (
      <EmptyState title="No requests">Requests to be friends, yours and to you, wait here for an answer.</EmptyState>
    )
  return (
    <ul aria-label="Requests" className="flex flex-col gap-pack">
      {incoming.map((p) => (
        <Incoming key={p.id} person={p} />
      ))}
      {outgoing.map((p) => (
        <Outgoing key={p.id} person={p} />
      ))}
    </ul>
  )
}

function Incoming({ person }: { person: Friend }) {
  const accept = useAcceptFriend()
  const decline = useRemoveFriend()
  const block = useBlock()
  const busy = accept.isPending || decline.isPending || block.isPending
  const name = person.display_name
  return (
    <Row
      person={person}
      below={
        <>
          <div className="flex flex-wrap gap-2">
            <Button
              aria-label={`Accept ${name}`}
              loading={accept.isPending}
              disabled={busy}
              onClick={() => accept.mutate(person.id)}
            >
              Accept
            </Button>
            <Button
              variant="secondary"
              aria-label={`Decline ${name}`}
              loading={decline.isPending}
              disabled={busy}
              onClick={() => decline.mutate(person.id)}
            >
              Decline
            </Button>
            <Button
              variant="ghost"
              aria-label={`Block ${name}`}
              loading={block.isPending}
              disabled={busy}
              onClick={() => confirmBlock(name) && block.mutate(person.id)}
            >
              Block
            </Button>
          </div>
          <ErrorText error={accept.error ?? decline.error ?? block.error} />
        </>
      }
    />
  )
}

function Outgoing({ person }: { person: Friend }) {
  const drop = useRemoveFriend()
  return (
    <Row
      person={person}
      below={
        <>
          <div className="flex items-center justify-between gap-2">
            <p className="text-body font-medium opacity-72">You asked, no answer yet</p>
            <Button
              variant="secondary"
              aria-label={`Take back the request to ${person.display_name}`}
              loading={drop.isPending}
              onClick={() => drop.mutate(person.id)}
            >
              Take back
            </Button>
          </div>
          <ErrorText error={drop.error} />
        </>
      }
    />
  )
}

function Blocked({ people }: { people: Friend[] }) {
  if (people.length === 0)
    return <EmptyState title="Nobody is blocked">People you block do not see you, and you do not see them.</EmptyState>
  return (
    <ul aria-label="Blocked" className="flex flex-col gap-pack">
      {people.map((p) => (
        <BlockedRow key={p.id} person={p} />
      ))}
    </ul>
  )
}

function BlockedRow({ person }: { person: Friend }) {
  const unblock = useUnblock()
  return (
    <Row person={person} below={unblock.error ? <ErrorText error={unblock.error} /> : null}>
      <Button
        variant="secondary"
        aria-label={`Unblock ${person.display_name}`}
        loading={unblock.isPending}
        onClick={() => unblock.mutate(person.id)}
      >
        Unblock
      </Button>
    </Row>
  )
}

/** A person: picture, name, username and rank. `opens`: a tap on it opens their card. */
function Row({
  person: p,
  opens,
  children,
  below,
}: {
  person: Friend
  opens?: boolean
  children?: ReactNode
  below?: ReactNode
}) {
  return (
    <li className="relative flex flex-col gap-3 rounded-card bg-white p-3.5 text-onyx">
      <div className="flex items-center gap-3">
        <Avatar name={p.display_name} url={p.avatar_url} size="size-12 text-action" />
        <div className="min-w-0 flex-1">
          <p className="text-action font-extrabold wrap-break-word">
            {opens ? (
              <Link
                to={`/rating/${p.id}`}
                viewTransition
                state={{ back: '/friends' }}
                className="after:absolute after:inset-0 after:rounded-card"
              >
                {p.display_name}
              </Link>
            ) : (
              p.display_name
            )}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
            {/* Neither shows for someone who blocked the user too. */}
            {p.username ? (
              <>
                <span className="max-w-full truncate text-label font-medium opacity-72">@{p.username}</span>
                <RankBadge points={p.points} />
              </>
            ) : null}
          </div>
        </div>
        {children}
      </div>
      {below}
    </li>
  )
}
