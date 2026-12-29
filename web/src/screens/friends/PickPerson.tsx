import { ChevronDown } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { useAskFriend, usePeople } from '../../api/hooks/friends'
import type { ListedPerson } from '../../api/types'
import { Avatar } from '../../components/Avatar'
import { Button } from '../../components/Button'
import { Input } from '../../components/Input'
import { ErrorState, ErrorText, Loading } from '../../components/States'
import { showToast } from '../../lib/toast'

/** A drop-down of the participants who are not friends yet. */
export function PickPerson() {
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <div className="flex flex-col gap-3">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className="flex min-h-[58px] w-full items-center justify-between gap-3 rounded-full border-[1.5px] border-onyx bg-white px-5 text-left text-body font-bold"
      >
        Choose a participant
        <ChevronDown
          aria-hidden="true"
          size={20}
          className={`shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>
      <div id={id} hidden={!open}>
        {open ? <People /> : null}
      </div>
    </div>
  )
}

function People() {
  const people = usePeople()
  const [find, setFind] = useState('')
  const list = useRef<HTMLUListElement>(null)
  // Once the button just used is gone from the new list, keep the focus inside the sheet.
  const used = useRef(false)
  useEffect(() => {
    if (used.current && document.activeElement === document.body) list.current?.focus()
    used.current = false
  }, [people.data])
  if (people.isPending) return <Loading />
  if (!people.data) return <ErrorState error={people.error} onRetry={() => people.refetch()} />
  if (people.data.length === 0)
    return <p className="text-body font-medium">There is nobody to add right now. Send your link to someone.</p>
  const wanted = find.trim().toLowerCase()
  const shown = people.data.filter((p) => p.person.display_name.toLowerCase().includes(wanted))
  return (
    <div className="flex flex-col gap-3">
      <Input label="Find by name" type="search" value={find} onChange={(e) => setFind(e.target.value)} />
      {shown.length === 0 ? (
        <p className="text-body font-medium opacity-72">No participant has this name.</p>
      ) : (
        <ul
          ref={list}
          tabIndex={-1}
          aria-label="Participants"
          className="flex max-h-80 flex-col gap-2 overflow-y-auto outline-none"
        >
          {shown.map((p) => (
            <Row key={p.person.id} {...p} onAdd={() => (used.current = true)} />
          ))}
        </ul>
      )}
    </div>
  )
}

function Row({ person, relation, onAdd }: ListedPerson & { onAdd: () => void }) {
  // Accepts, too, when they have asked already.
  const ask = useAskFriend()
  const act = relation === 'incoming' ? 'Accept' : 'Add'
  async function add() {
    onAdd()
    try {
      // Not a mutate callback: accepting takes this row away before it would run.
      await ask.mutateAsync(person.id)
    } catch {
      return // shown below
    }
    if (relation === 'incoming') showToast({ text: `You and ${person.display_name} are friends` })
  }
  return (
    <li className="flex shrink-0 flex-col gap-2 rounded-field bg-white py-2 pr-2 pl-3">
      <div className="flex items-center gap-3">
        <Avatar name={person.display_name} url={person.avatar_url} size="size-11 text-body" />
        <span className="min-w-0 flex-1 text-body font-bold wrap-break-word">{person.display_name}</span>
        {relation === 'outgoing' ? (
          <span role="status" className="px-3 text-body font-semibold opacity-72">
            Request sent
          </span>
        ) : (
          <Button
            variant="secondary"
            aria-label={`${act} ${person.display_name}`}
            loading={ask.isPending}
            onClick={add}
          >
            {act}
          </Button>
        )}
      </div>
      <ErrorText error={ask.error} />
    </li>
  )
}
