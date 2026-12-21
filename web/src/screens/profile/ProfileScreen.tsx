import { useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { useRating } from '../../api/hooks/rating'
import { RankProgress } from '../../components/Rank'
import { Link } from 'react-router'
import {
  useClearAvatar,
  useClearGarminKey,
  useGarminActivity,
  useMe,
  useSetAvatar,
  useSetGarminKey,
  useUpdateMe,
  type ProfilePatch,
} from '../../api/hooks/auth'
import type { Sex, User } from '../../api/types'
import { useAuth } from '../../auth/useAuth'
import { Avatar } from '../../components/Avatar'
import { Button } from '../../components/Button'
import { Input, Select, TextArea } from '../../components/Input'
import { PageHeader } from '../../components/PageHeader'
import { ErrorState, ErrorText, Loading } from '../../components/States'
import { squareJpeg } from '../../lib/avatar'
import { formatDate, LOCALE, plural } from '../../lib/format'

/** My rank from my points in the Rating (none there yet: 0 points). */
function MyRank({ id }: { id: string }) {
  const rating = useRating()
  if (rating.isError) return <ErrorText error={rating.error} />
  if (!rating.data) return null
  const points = rating.data.find((p) => p.id === id)?.points ?? 0
  return (
    <section aria-label="My rank" className="flex flex-col gap-2 rounded-2xl bg-white p-4 ring-1 ring-slate-200">
      <p className="text-sm text-slate-700">
        <span className="font-semibold text-amber-700">{points}</span> points
      </p>
      <RankProgress points={points} />
    </section>
  )
}

export function ProfileScreen() {
  const me = useMe()
  const { signOut } = useAuth()

  return (
    <>
      <PageHeader
        title="Profile"
        actions={
          <Link to="/how-it-works" className="rounded-lg px-2 py-1 text-sm font-medium text-brand">
            How it works
          </Link>
        }
      />
      <div className="flex flex-col gap-6 p-4">
        {me.isPending ? (
          <Loading />
        ) : me.isError ? (
          <ErrorState error={me.error} onRetry={() => me.refetch()} />
        ) : (
          <>
            <AvatarPicker user={me.data} />
            <MyRank id={me.data.id} />
            <ProfileForm key={me.data.id} user={me.data} />
            <GarminSection user={me.data} />
          </>
        )}
        <Button variant="secondary" onClick={signOut}>
          Sign out
        </Button>
        <p className="text-center text-xs text-slate-400">TRANSFORMATOR v{__APP_VERSION__}</p>
      </div>
    </>
  )
}

/** Text of a number field; '' when empty. */
const numText = (n: number | null) => (n === null ? '' : String(n))
/** The number typed, null when empty; NaN when not a whole number. */
const numValue = (t: string) => (t.trim() === '' ? null : /^\d+$/.test(t.trim()) ? Number(t.trim()) : NaN)

function ProfileForm({ user }: { user: User }) {
  const update = useUpdateMe()
  const [f, setF] = useState({
    display_name: user.display_name,
    country: user.country,
    city: user.city,
    about: user.about,
    height_cm: numText(user.height_cm),
    weight_kg: numText(user.weight_kg),
    age: numText(user.age),
    sex: user.sex,
    goals_public: user.goals_public,
  })
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((old) => ({ ...old, [k]: v }))
  const patch: ProfilePatch = {
    display_name: f.display_name.trim(),
    country: f.country.trim(),
    city: f.city.trim(),
    about: f.about.trim(),
    height_cm: numValue(f.height_cm),
    weight_kg: numValue(f.weight_kg),
    age: numValue(f.age),
    sex: f.sex,
    goals_public: f.goals_public,
  }
  const badNumber = [patch.height_cm, patch.weight_kg, patch.age].some((n) => Number.isNaN(n))
  const changed = (Object.keys(patch) as (keyof ProfilePatch)[]).some((k) => patch[k] !== user[k])

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    update.mutate(patch)
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4 rounded-2xl bg-white p-4 ring-1 ring-slate-200">
      <h2 className="font-semibold">About you</h2>
      <Input
        label="Name"
        name="display_name"
        maxLength={80}
        required
        value={f.display_name}
        onChange={(e) => set('display_name', e.target.value)}
      />
      <div className="grid grid-cols-2 gap-3">
        <Input
          label="Country"
          name="country"
          maxLength={80}
          value={f.country}
          onChange={(e) => set('country', e.target.value)}
        />
        <Input label="City" name="city" maxLength={80} value={f.city} onChange={(e) => set('city', e.target.value)} />
      </div>
      <TextArea
        label="About you"
        name="about"
        maxLength={500}
        value={f.about}
        onChange={(e) => set('about', e.target.value)}
        placeholder="What are you working on? How active are you now?"
      />
      <div className="grid grid-cols-3 gap-3">
        <Input
          label="Height, cm"
          name="height_cm"
          inputMode="numeric"
          min={50}
          max={260}
          type="number"
          value={f.height_cm}
          onChange={(e) => set('height_cm', e.target.value)}
        />
        <Input
          label="Weight, kg"
          name="weight_kg"
          inputMode="numeric"
          min={20}
          max={400}
          type="number"
          value={f.weight_kg}
          onChange={(e) => set('weight_kg', e.target.value)}
        />
        <Input
          label="Age"
          name="age"
          inputMode="numeric"
          min={5}
          max={120}
          type="number"
          value={f.age}
          onChange={(e) => set('age', e.target.value)}
        />
      </div>
      <Select label="Gender" name="sex" value={f.sex} onChange={(e) => set('sex', e.target.value as Sex)}>
        <option value="">Not set</option>
        <option value="female">Female</option>
        <option value="male">Male</option>
        <option value="other">Other</option>
      </Select>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium text-slate-700">Your goals in the Rating</legend>
        <label className="flex items-start gap-2 text-sm">
          <input
            type="radio"
            name="goals_public"
            className="mt-1"
            checked={f.goals_public}
            onChange={() => set('goals_public', true)}
          />
          <span>
            <span className="font-medium">Public</span>
            <span className="block text-slate-500">
              Everyone sees your goals from the coach, in progress and done, with your proof.
            </span>
          </span>
        </label>
        <label className="flex items-start gap-2 text-sm">
          <input
            type="radio"
            name="goals_public"
            className="mt-1"
            checked={!f.goals_public}
            onChange={() => set('goals_public', false)}
          />
          <span>
            <span className="font-medium">Private</span>
            <span className="block text-slate-500">Others see only your points and place.</span>
          </span>
        </label>
      </fieldset>
      <p className="text-xs text-slate-500">
        All fields are optional. Your name and picture show in the Rating; the rest stays private and helps the coach
        set goals that fit you.
      </p>
      {badNumber ? <p className="text-sm text-red-700">Height, weight and age take whole numbers.</p> : null}
      <Button type="submit" loading={update.isPending} disabled={!changed || !patch.display_name || badNumber}>
        Save
      </Button>
      {update.isSuccess && !changed ? <p className="text-sm text-emerald-700">Saved.</p> : null}
      <ErrorText error={update.error} />
    </form>
  )
}

function AvatarPicker({ user }: { user: User }) {
  const upload = useSetAvatar()
  const clear = useClearAvatar()
  const input = useRef<HTMLInputElement>(null)
  const [readError, setReadError] = useState<Error | null>(null)

  async function onPick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setReadError(null)
    try {
      upload.mutate(await squareJpeg(file))
    } catch {
      setReadError(new Error('Could not read this picture. Try a JPEG or PNG.'))
    }
  }

  return (
    <div className="flex items-center gap-3 rounded-2xl bg-white p-4 ring-1 ring-slate-200">
      <Avatar name={user.display_name} url={user.avatar_url} size="size-16 text-2xl" />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="min-w-0">
          <p className="truncate font-semibold">{user.display_name}</p>
          {user.email ? <p className="truncate text-xs text-slate-500">{user.email}</p> : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            className="min-h-9 px-3"
            loading={upload.isPending}
            onClick={() => input.current?.click()}
          >
            {user.custom_avatar ? 'Change photo' : 'Upload photo'}
          </Button>
          {user.custom_avatar ? (
            <Button
              variant="secondary"
              className="min-h-9 px-3"
              loading={clear.isPending}
              onClick={() => clear.mutate()}
            >
              Remove
            </Button>
          ) : null}
        </div>
        <input ref={input} type="file" accept="image/*" className="hidden" aria-label="Photo" onChange={onPick} />
        <ErrorText error={readError ?? upload.error ?? clear.error} />
      </div>
    </div>
  )
}

function GarminSection({ user }: { user: User }) {
  const save = useSetGarminKey()
  const clear = useClearGarminKey()
  const [key, setKey] = useState('')
  const g = user.garmin

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    save.mutate(key.trim(), { onSuccess: () => setKey('') })
  }

  return (
    <section className="flex flex-col gap-3 rounded-2xl bg-white p-4 ring-1 ring-slate-200">
      <h2 className="font-semibold">Garmin</h2>
      {g.connected ? (
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-slate-700" data-testid="garmin-saved">
            Key ending in <span className="font-mono">…{g.last4}</span>
            {g.set_at ? <span className="text-slate-500">, saved {formatDate(g.set_at.slice(0, 10))}</span> : null}
          </p>
          <Button
            variant="secondary"
            loading={clear.isPending}
            onClick={() => {
              if (window.confirm('Remove the saved Garmin key? You will need to paste it again.')) clear.mutate()
            }}
          >
            Remove
          </Button>
        </div>
      ) : null}
      {g.connected && g.rejected ? (
        <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800" role="alert">
          Garmin refused this key; it may have expired. Create a new key in Garmin Connect and save it below.
        </p>
      ) : null}
      {g.connected && !g.rejected ? <GarminActivity /> : null}
      <form onSubmit={onSubmit} className="flex flex-col gap-3">
        <Input
          label={g.connected ? 'Replace the key' : 'Personal API key'}
          name="garmin_key"
          type="password"
          autoComplete="off"
          spellCheck={false}
          maxLength={512}
          value={key}
          onChange={(e) => setKey(e.target.value)}
        />
        <p className="text-xs text-slate-500">
          Garmin Connect → Settings → Personal API Key. We store it encrypted and never show it again. The coach reads
          your activities of the last four weeks and your steps of the last week.
        </p>
        <Button type="submit" loading={save.isPending} disabled={key.trim().length < 16}>
          Save key
        </Button>
      </form>
      <ErrorText error={save.error ?? clear.error} />
    </section>
  )
}

/** What the coach sees from Garmin, so the participant can check the key works. */
function GarminActivity() {
  const act = useGarminActivity(true)
  if (act.isPending) return <p className="text-sm text-slate-500">Reading Garmin…</p>
  if (act.isError) return <ErrorText error={act.error} />
  const { activities, daily_steps: steps = [] } = act.data
  const byType = new Map<string, number>()
  for (const a of activities) {
    const t = String(a.activityType ?? 'activity')
    byType.set(t, (byType.get(t) ?? 0) + 1)
  }
  const stepCounts = steps.map((d) => Number(d.totalSteps)).filter((n) => Number.isFinite(n))
  const avgSteps = stepCounts.length ? Math.round(stepCounts.reduce((a, b) => a + b, 0) / stepCounts.length) : null
  return (
    <div className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700" data-testid="garmin-activity">
      <p className="font-medium">The coach sees</p>
      <p>
        {plural(activities.length, 'activity', 'activities')} since {formatDate(act.data.from)}
        {byType.size > 0 ? ': ' + [...byType].map(([t, n]) => `${t.replace(/_/g, ' ')} ×${n}`).join(', ') : ''}
      </p>
      {avgSteps !== null ? <p>{avgSteps.toLocaleString(LOCALE)} steps a day on average this week</p> : null}
    </div>
  )
}
