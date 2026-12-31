import { useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { refusal, useCompleteGoal } from '../../api/hooks/goals'
import type { Goal } from '../../api/types'
import { Button } from '../../components/Button'
import { Input, TextArea } from '../../components/Input'
import { BlobImage } from '../../components/BlobImage'
import { Sheet } from '../../components/Sheet'
import { ErrorText } from '../../components/States'
import { scaledJpeg } from '../../lib/avatar'
import { checkingIn, localDay } from '../../lib/checkIn'
import { t } from '../../lib/i18n'

type Props = { goal: Goal; open: boolean; onClose: () => void }

/** Asks for proof before a goal becomes done: a text (required) and a photo (optional). */
export function CompleteGoalSheet({ goal, open, onClose }: Props) {
  return (
    <Sheet open={open} title={t('Mark as done')} onClose={onClose}>
      {/* Mounted only while open, so the form starts empty each time. */}
      <CompleteForm goal={goal} onDone={onClose} />
    </Sheet>
  )
}

function seenBy({ points, visibility, owner, partner }: Goal) {
  const only = partner
    ? t('Only you and {name} see the proof.', { name: partner.display_name })
    : t('Only you see the proof.')
  if (points === 0 || visibility === 'me') return only
  if (visibility === 'everyone') return t('Everyone sees the proof in the Rating.')
  return owner || !partner
    ? t('Your friends see the proof.')
    : t('Friends of {name} see the proof.', { name: partner.display_name })
}

export function CompleteForm({ goal, onDone }: { goal: Goal; onDone: () => void }) {
  const complete = useCompleteGoal(goal.id)
  const [text, setText] = useState('')
  // After its date a goal may have been done days ago.
  const late = checkingIn(goal) || goal.expired
  const [doneOn, setDoneOn] = useState(() => localDay())
  const [photo, setPhoto] = useState<Blob | null>(null)
  const [processing, setProcessing] = useState(false)
  const [photoError, setPhotoError] = useState<Error | null>(null)
  const input = useRef<HTMLInputElement>(null)

  async function onPick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setPhotoError(null)
    setProcessing(true)
    try {
      setPhoto(await scaledJpeg(file))
    } catch {
      setPhotoError(new Error('Could not read this picture. Try a JPEG or PNG.'))
    } finally {
      setProcessing(false)
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    complete.mutate(
      { text: text.trim(), photo, doneOn: late && doneOn !== localDay() ? doneOn : undefined },
      { onSuccess: onDone },
    )
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <p className="text-body font-medium">
        {t('Show how you did “{title}”.', { title: goal.title })} {seenBy(goal)}{' '}
        {goal.partner && !goal.partner_done
          ? t('The goal is done once {name} has finished it too.', { name: goal.partner.display_name })
          : t('A done goal can no longer change.')}
      </p>
      <TextArea
        label={t('How did you do it?')}
        name="proof"
        required
        maxLength={1000}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={t('e.g. 10.2 km in 58 minutes on Sunday')}
      />
      {late ? (
        <Input
          label={t('When was it done?')}
          type="date"
          required
          min={localDay(0, new Date(goal.created_at))}
          max={localDay()}
          value={doneOn}
          onChange={(e) => setDoneOn(e.target.value)}
        />
      ) : null}
      {photo ? (
        <BlobImage blob={photo} alt={t('Proof photo')} className="max-h-60 w-full rounded-field object-contain" />
      ) : null}
      <div className="flex gap-2">
        <Button type="button" variant="secondary" loading={processing} onClick={() => input.current?.click()}>
          {photo ? t('Change photo') : t('Add a photo')}
        </Button>
        {photo ? (
          <Button type="button" variant="secondary" onClick={() => setPhoto(null)}>
            {t('Remove photo')}
          </Button>
        ) : null}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        aria-label={t('Proof photo')}
        onChange={onPick}
      />
      <ErrorText error={photoError} />
      <Button type="submit" block disabled={!text.trim() || processing || !doneOn} loading={complete.isPending}>
        {t('Mark as done')}
      </Button>
      <ErrorText error={refusal(complete.error)} />
    </form>
  )
}
