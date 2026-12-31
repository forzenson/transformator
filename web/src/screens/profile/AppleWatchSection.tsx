import { Check, Copy } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useAppleDays, useClearAppleKey, useCreateAppleKey } from '../../api/hooks/auth'
import type { AppleDay, User } from '../../api/types'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { ErrorText } from '../../components/States'
import { Rich } from '../../components/Rich'
import { formatDate } from '../../lib/format'
import { locale, plural, t } from '../../lib/i18n'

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
    if (connected && !window.confirm(t('Make a new key? The one in your Shortcut stops working.'))) return
    create.mutate()
  }
  function onClear() {
    if (window.confirm(t('Disconnect the Apple Watch? The key stops working and the data it sent is deleted.')))
      clear.mutate()
  }

  return (
    <Card className="flex flex-col gap-4">
      <h2 className="font-display text-section">{t('Apple Watch')}</h2>
      {connected ? (
        days.data && days.data.length > 0 ? (
          <Seen days={days.data} />
        ) : days.isSuccess ? (
          <p className="text-body font-medium">{t('Waiting for the first data. Run your Shortcut once.')}</p>
        ) : (
          <ErrorText error={days.error} />
        )
      ) : (
        <p className="text-body font-medium opacity-72">
          {t(
            'Your iPhone sends each day’s steps, distance, exercise and active energy with your own key, through Apple’s Shortcuts app. The coach reads the last four weeks. Single workouts are not included.',
          )}
        </p>
      )}
      {key ? (
        <div className="flex flex-col gap-3 rounded-field bg-aqua p-4">
          <p className="text-body font-bold">{t('Your key is shown only now. Copy it into the Shortcut:')}</p>
          <CopyLine label="Authorization" value={`Bearer ${key}`} />
        </div>
      ) : null}
      {connected ? (
        <details open={key ? true : undefined} className="text-body font-medium">
          <summary className="flex min-h-11 cursor-pointer items-center font-bold underline underline-offset-4">
            {t('How to set up the Shortcut')}
          </summary>
          <Setup />
        </details>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={onCreate} loading={create.isPending} disabled={clear.isPending}>
          {connected ? t('New key') : t('Create key')}
        </Button>
        {connected ? (
          <Button variant="secondary" onClick={onClear} loading={clear.isPending} disabled={create.isPending}>
            {t('Disconnect')}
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
  const num = (n: number) => n.toLocaleString(locale())
  const facts = [
    last.steps !== null ? t('{n} steps', { n: num(last.steps) }) : '',
    last.distance_m !== null
      ? t('{n} km', { n: (last.distance_m / 1000).toLocaleString(locale(), { maximumFractionDigits: 1 }) })
      : '',
    last.exercise_min !== null ? t('{n} min of exercise', { n: last.exercise_min }) : '',
    last.energy_kcal !== null ? t('{n} kcal', { n: num(last.energy_kcal) }) : '',
  ].filter(Boolean)
  return (
    <div className="rounded-field bg-aqua p-4 text-body font-medium" data-testid="apple-data">
      <p className="font-bold">{t('The coach sees')}</p>
      <p>
        {formatDate(last.date)}: {facts.join(', ')}
      </p>
      <p>{t('{days} of data in the last four weeks', { days: plural(days.length, 'day') })}</p>
    </div>
  )
}

function Setup() {
  const steps: ReactNode[] = [
    <Rich
      text={t(
        'On the iPhone open **Shortcuts**, tap **+** and add the action **Find Health Samples**. Set Type to **Steps**, add the filter **Start Date is today** and set Group by to **Day**.',
      )}
    />,
    <Rich
      text={t(
        'If you like, add the same action for **Walking + Running Distance**, **Exercise Minutes** and **Active Energy**.',
      )}
    />,
    <>
      <Rich text={t('Add the action **Get Contents of URL** with this address:')} />
      <CopyLine label={t('Address')} value={`${window.location.origin}/api/health/apple`} />
    </>,
    <Rich
      text={t('Open its details: Method **POST**; in Headers add **Authorization** with the value copied above.')}
    />,
    <Rich
      text={t(
        'Request Body **JSON**: add a Text field **steps** and choose the Health Samples from the first action as its value. For the others the fields are **distance**, **exercise** and **energy**.',
      )}
    />,
    <>{t('Run it once and allow access to Health. The numbers appear here in a few seconds.')}</>,
    <Rich
      text={t(
        'In **Automation** add **Time of Day**, every day in the evening, running this Shortcut without asking. The iPhone gives Health data only while it is unlocked, so pick a time when you use it.',
      )}
    />,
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
        aria-label={t('Copy {label}', { label })}
        // Without clipboard access the text can still be selected by hand.
        onClick={() =>
          void navigator.clipboard?.writeText(value).then(
            () => setCopied(true),
            () => {},
          )
        }
      >
        {copied ? <Check aria-hidden="true" size={18} /> : <Copy aria-hidden="true" size={18} />}
        {copied ? t('Copied') : t('Copy')}
      </Button>
    </span>
  )
}
