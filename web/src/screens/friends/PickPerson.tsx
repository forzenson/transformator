import { ChevronDown } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { useAcceptFriend, useAskFriend, usePeople } from '../../api/hooks/friends'
import type { ListedPerson } from '../../api/types'
import { Avatar } from '../../components/Avatar'
import { Button } from '../../components/Button'
import { Input } from '../../components/Input'
import { ErrorState, ErrorText, Loading } from '../../components/States'
import { t } from '../../lib/i18n'

/** A drop-down of the participants who are not friends yet; open at first, being all there is to do. */
export function PickPerson() {
  const [open, setOpen] = useState(true)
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
        {t('Choose a participant')}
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
  const [said, setSaid] = useState('')
  // Kept here: a person who can no longer be added leaves the list with their row.
  const [failed, setFailed] = useState<unknown>(null)
  const box = useRef<HTMLDivElement>(null)
  if (people.isPending) return <Loading />
  if (!people.data) return <ErrorState error={people.error} onRetry={() => people.refetch()} />
  const wanted = find.trim().toLowerCase()
  const shown = people.data.filter((p) => p.person.display_name.toLowerCase().includes(wanted))
  return (
    <div ref={box} tabIndex={-1} className="flex flex-col gap-3 outline-none">
      {people.data.length > 0 ? (
        <Input label={t('Find by name')} type="search" value={find} onChange={(e) => setFind(e.target.value)} />
      ) : null}
      {/* Here and not in a toast, which would be behind the sheet. Stays in view above a long list. */}
      <div className={said || failed ? 'sticky top-0 z-10 bg-aqua py-2' : 'sr-only'}>
        <p role="status" className="text-body font-semibold empty:sr-only">
          {said}
        </p>
        <ErrorText error={failed} />
      </div>
      {people.data.length === 0 ? (
        <p className="text-body font-medium">{t('There is nobody to add right now.')}</p>
      ) : shown.length === 0 ? (
        <p className="text-body font-medium opacity-72">{t('No participant has this name.')}</p>
      ) : (
        <ul aria-label={t('Participants')} className="flex flex-col gap-2">
          {shown.map((p) => (
            <Row
              key={p.person.id}
              {...p}
              onStart={() => {
                // The button is about to go, maybe with its row: keep the focus inside the sheet.
                box.current?.focus({ preventScroll: true })
              }}
              // The line changes only with the result: clearing it first would move the rows under the finger.
              onDone={(text) => {
                setSaid(text)
                setFailed(null)
              }}
              onFail={(error) => {
                setSaid('')
                setFailed(error)
              }}
            />
          ))}
        </ul>
      )}
    </div>
  )
}

type RowProps = ListedPerson & { onStart: () => void; onDone: (said: string) => void; onFail: (error: unknown) => void }

function Row({ person, relation, onStart, onDone, onFail }: RowProps) {
  const ask = useAskFriend()
  const accept = useAcceptFriend()
  const incoming = relation === 'incoming'
  const act = incoming ? t('Accept') : t('Add')
  async function add() {
    onStart()
    try {
      // Not a mutate callback: accepting takes this row away before it would run.
      await (incoming ? accept : ask).mutateAsync(person.id)
    } catch (e) {
      onFail(e)
      return
    }
    onDone(
      incoming
        ? t('You and {name} are friends.', { name: person.display_name })
        : t('Request sent to {name}.', { name: person.display_name }),
    )
  }
  return (
    <li className="flex shrink-0 flex-col gap-2 rounded-field bg-white py-2 pr-2 pl-3">
      <div className="flex items-center gap-3">
        <Avatar name={person.display_name} url={person.avatar_url} size="size-11 text-body" />
        <span className="min-w-0 flex-1 text-body font-bold wrap-break-word">{person.display_name}</span>
        {relation === 'outgoing' ? (
          <span className="px-3 text-body font-semibold opacity-72">{t('Request sent')}</span>
        ) : (
          <Button
            variant="secondary"
            aria-label={`${act} ${person.display_name}`}
            loading={ask.isPending || accept.isPending}
            onClick={add}
          >
            {act}
          </Button>
        )}
      </div>
    </li>
  )
}
