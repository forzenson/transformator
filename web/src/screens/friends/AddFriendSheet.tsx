import { useState, type FormEvent } from 'react'
import { useMe } from '../../api/hooks/auth'
import { Button } from '../../components/Button'
import { Input } from '../../components/Input'
import { Sheet } from '../../components/Sheet'
import { friendLink, isUsername, usernameIn } from '../../lib/username'
import { FoundPerson } from './FoundPerson'
import { PickPerson } from './PickPerson'

export function AddFriendSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} title="Add friend" onClose={onClose}>
      {/* Mounted only while open, so it starts empty each time. */}
      <AddFriend />
    </Sheet>
  )
}

function AddFriend() {
  const [text, setText] = useState('')
  const [wanted, setWanted] = useState('')
  const username = usernameIn(text)
  function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (isUsername(username)) setWanted(username)
  }
  return (
    <div className="flex flex-col gap-4">
      <PickPerson />
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        <Input
          label="Or a username or friend link"
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="e.g. alex_runs"
        />
        <Button type="submit" block disabled={!isUsername(username)}>
          Find
        </Button>
      </form>
      {wanted ? <FoundPerson username={wanted} /> : null}
      <MyLink />
    </div>
  )
}

/** The user's own link, for others to add them. */
function MyLink() {
  const me = useMe()
  // Not a toast: it would be behind the sheet.
  const [said, setSaid] = useState('')
  if (!me.data) return null
  const url = friendLink(me.data.username)
  async function share() {
    setSaid('')
    try {
      if (navigator.share) await navigator.share({ url })
      else {
        await navigator.clipboard.writeText(url)
        setSaid('Link copied')
      }
    } catch (e) {
      // Closing the share menu is not a failure.
      if (!(e instanceof DOMException && e.name === 'AbortError')) setSaid('Could not copy. Select the link.')
    }
  }
  return (
    <section aria-label="Your link" className="flex flex-col items-start gap-2 rounded-field bg-white p-4">
      <p className="text-body font-bold">Or send your link</p>
      <p className="max-w-full text-body font-medium wrap-break-word select-all">{url}</p>
      <Button variant="secondary" onClick={share}>
        Share link
      </Button>
      <p role="status" className="text-body font-semibold empty:sr-only">
        {said}
      </p>
    </section>
  )
}
