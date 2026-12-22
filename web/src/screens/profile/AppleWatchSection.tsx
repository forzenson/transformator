import { Check, Copy } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useAppleDays, useClearAppleKey, useCreateAppleKey } from '../../api/hooks/auth'
import type { AppleDay, User } from '../../api/types'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { ErrorText } from '../../components/States'
import { formatDate, LOCALE, plural } from '../../lib/format'

/**
 * Apple gives websites no key to a watch's data, so the iPhone sends it: the
 * participant makes a key here and puts it in a Shortcut on the phone.
 */
export function AppleWatchSection({ user }: { user: User }) {
  const create = useCreateAppleKey()
  const clear = useClearAppleKey()
  const { connected } = user.apple
  const days = useAppleDays(connected)
  const key = connected ? create.data?.key : undefined

  function onCreate() {
    if (connected && !window.confirm('Make a new key? The one in your Shortcut stops working.')) return
    create.mutate()
  }
  function onClear() {
    if (window.confirm('Disconnect the Apple Watch? The key stops working and the data it sent is deleted.'))
      clear.mutate()
  }

  return (
    <Card className="flex flex-col gap-4">
      <h2 className="font-display text-section">Apple Watch</h2>
      {connected ? (
        days.data && days.data.length > 0 ? (
          <Seen days={days.data} />
        ) : days.isSuccess ? (
          <p className="text-body font-medium">Waiting for the first data. Run your Shortcut once.</p>
        ) : (
          <ErrorText error={days.error} />
        )
      ) : (
        <p className="text-body font-medium opacity-72">
          Your iPhone sends each day’s steps, distance, exercise and active energy with your own key, through Apple’s
          Shortcuts app. The coach reads the last four weeks. Single workouts are not included.
        </p>
      )}
      {key ? (
        <div className="flex flex-col gap-3 rounded-field bg-aqua p-4">
          <p className="text-body font-bold">Your key is shown only now. Copy it into the Shortcut:</p>
          <CopyLine label="Authorization" value={`Bearer ${key}`} />
        </div>
      ) : null}
      {connected ? (
        <details open={key ? true : undefined} className="text-body font-medium">
          <summary className="flex min-h-11 cursor-pointer items-center font-bold underline underline-offset-4">
            How to set up the Shortcut
          </summary>
          <Setup />
        </details>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={onCreate} loading={create.isPending} disabled={clear.isPending}>
          {connected ? 'New key' : 'Create key'}
        </Button>
        {connected ? (
          <Button variant="secondary" onClick={onClear} loading={clear.isPending} disabled={create.isPending}>
            Disconnect
          </Button>
        ) : null}
      </div>
      <ErrorText error={create.error ?? clear.error} />
    </Card>
  )
}

/** What the coach sees, so the participant can check that the Shortcut works. */
function Seen({ days }: { days: AppleDay[] }) {
  const last = days[0]!
  const facts = [
    last.steps !== null ? `${last.steps.toLocaleString(LOCALE)} steps` : '',
    last.distance_m !== null
      ? `${(last.distance_m / 1000).toLocaleString(LOCALE, { maximumFractionDigits: 1 })} km`
      : '',
    last.exercise_min !== null ? `${last.exercise_min} min of exercise` : '',
    last.energy_kcal !== null ? `${last.energy_kcal.toLocaleString(LOCALE)} kcal` : '',
  ].filter(Boolean)
  return (
    <div className="rounded-field bg-aqua p-4 text-body font-medium" data-testid="apple-data">
      <p className="font-bold">The coach sees</p>
      <p>
        {formatDate(last.date)}: {facts.join(', ')}
      </p>
      <p>{plural(days.length, 'day')} of data in the last four weeks</p>
    </div>
  )
}

function Setup() {
  const steps: ReactNode[] = [
    <>
      On the iPhone open <b>Shortcuts</b>, tap <b>+</b> and add the action <b>Find Health Samples</b>. Set Type to{' '}
      <b>Steps</b>, add the filter <b>Start Date is today</b> and set Group by to <b>Day</b>.
    </>,
    <>
      If you like, add the same action for <b>Walking + Running Distance</b>, <b>Exercise Minutes</b> and{' '}
      <b>Active Energy</b>.
    </>,
    <>
      Add the action <b>Get Contents of URL</b> with this address:
      <CopyLine label="Address" value={`${window.location.origin}/api/health/apple`} />
    </>,
    <>
      Open its details: Method <b>POST</b>; in Headers add <b>Authorization</b> with the value copied above.
    </>,
    <>
      Request Body <b>JSON</b>: add a Text field <b>steps</b> and choose the Health Samples from the first action as its
      value. For the others the fields are <b>distance</b>, <b>exercise</b> and <b>energy</b>.
    </>,
    <>Run it once and allow access to Health. The numbers appear here in a few seconds.</>,
    <>
      In <b>Automation</b> add <b>Time of Day</b>, every day in the evening, running this Shortcut without asking. The
      iPhone gives Health data only while it is unlocked, so pick a time when you use it.
    </>,
  ]
  return (
    <ol className="mt-2 flex list-decimal flex-col gap-3 pl-5">
      {steps.map((s, i) => (
        <li key={i}>{s}</li>
      ))}
    </ol>
  )
}

function CopyLine({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <span className="mt-1 flex items-center gap-2">
      <code className="min-w-0 flex-1 rounded-2xl bg-white px-3 py-2 text-label break-all text-onyx select-all">
        {value}
      </code>
      <Button
        variant="secondary"
        aria-label={`Copy ${label}`}
        // Without clipboard access the text can still be selected by hand.
        onClick={() =>
          void navigator.clipboard?.writeText(value).then(
            () => setCopied(true),
            () => {},
          )
        }
      >
        {copied ? <Check aria-hidden="true" size={18} /> : <Copy aria-hidden="true" size={18} />}
        {copied ? 'Copied' : 'Copy'}
      </Button>
    </span>
  )
}
