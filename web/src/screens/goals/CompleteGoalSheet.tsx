import { useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { useCompleteGoal } from '../../api/hooks/goals'
import type { Goal } from '../../api/types'
import { Button } from '../../components/Button'
import { TextArea } from '../../components/Input'
import { Sheet } from '../../components/Sheet'
import { ErrorText } from '../../components/States'
import { scaledJpeg } from '../../lib/avatar'

type Props = { goal: Goal; open: boolean; onClose: () => void }

/** Asks for proof before a goal becomes done: a text (required) and a photo (optional). */
export function CompleteGoalSheet({ goal, open, onClose }: Props) {
  return (
    <Sheet open={open} title="Mark as done" onClose={onClose}>
      {/* Mounted only while open, so the form starts empty each time. */}
      <CompleteForm goal={goal} onDone={onClose} />
    </Sheet>
  )
}

function CompleteForm({ goal, onDone }: { goal: Goal; onDone: () => void }) {
  const complete = useCompleteGoal(goal.id)
  const [text, setText] = useState('')
  const [photo, setPhoto] = useState<Blob | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [photoError, setPhotoError] = useState<Error | null>(null)
  const input = useRef<HTMLInputElement>(null)

  async function onPick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setPhotoError(null)
    try {
      const blob = await scaledJpeg(file)
      setPhoto(blob)
      if (preview) URL.revokeObjectURL(preview)
      setPreview(URL.createObjectURL(blob))
    } catch {
      setPhotoError(new Error('Could not read this picture. Try a JPEG or PNG.'))
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    complete.mutate({ text: text.trim(), photo }, { onSuccess: onDone })
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <p className="text-sm text-slate-600">
        Show how you did “{goal.title}”. Everyone sees the proof in the Rating when your goals are public. A done goal
        can no longer change.
      </p>
      <TextArea
        label="How did you do it?"
        name="proof"
        required
        maxLength={1000}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="e.g. 10.2 km in 58 minutes on Sunday"
      />
      {preview ? <img src={preview} alt="Proof photo" className="max-h-60 w-full rounded-lg object-contain" /> : null}
      <div className="flex gap-2">
        <Button type="button" variant="secondary" className="min-h-9 px-3" onClick={() => input.current?.click()}>
          {photo ? 'Change photo' : 'Add a photo'}
        </Button>
        {photo ? (
          <Button
            type="button"
            variant="secondary"
            className="min-h-9 px-3"
            onClick={() => {
              setPhoto(null)
              setPreview(null)
            }}
          >
            Remove photo
          </Button>
        ) : null}
      </div>
      <input ref={input} type="file" accept="image/*" className="hidden" aria-label="Proof photo" onChange={onPick} />
      <ErrorText error={photoError} />
      <Button type="submit" disabled={!text.trim()} loading={complete.isPending}>
        Mark as done
      </Button>
      <ErrorText error={complete.error} />
    </form>
  )
}
