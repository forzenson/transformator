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
import { Card } from '../../components/Card'
import { LanguageSwitch } from '../../components/LanguageSwitch'
import { Screen } from '../../components/Screen'
import { ScreenHeader } from '../../components/ScreenHeader'
import { ErrorState, ErrorText, Loading } from '../../components/States'
import { FriendsBlock } from '../friends/FriendsBlock'
import { AppleWatchSection } from './AppleWatchSection'
import { squareJpeg } from '../../lib/avatar'
import { VisibilityPicker } from '../../components/VisibilityPicker'
import { formatDate } from '../../lib/format'
import { cleanUsername, isUsername } from '../../lib/username'
import { isKey, locale, plural, t, useLang } from '../../lib/i18n'

/** My rank from my points in the Rating (none there yet: 0 points). */
function MyRank({ id }: { id: string }) {
  const rating = useRating()
  if (rating.isError) return <ErrorText error={rating.error} />
  if (!rating.data) return null
  const points = rating.data.find((p) => p.id === id)?.points ?? 0
  return (
    <Card aria-label={t('My rank')} className="flex flex-col gap-5">
      <p className="flex items-end gap-2">
        <span className="font-display text-figure">{points}</span>{' '}
        <span className="text-body font-semibold">{t('points', { n: points })}</span>
      </p>
      <RankProgress points={points} />
    </Card>
  )
}

export function ProfileScreen() {
  useLang()
  const me = useMe()
  const { signOut } = useAuth()

  return (
    <Screen tone="teal">
      <ScreenHeader
        title={t('Profile')}
        actions={
          <Link
            to="/how-it-works"
            viewTransition
            className="inline-flex min-h-[46px] shrink-0 items-center rounded-full border-[1.5px] border-current px-4 text-body font-bold transition active:scale-97"
          >
            {t('How it works')}
          </Link>
        }
      />
      <div className="flex flex-col gap-pack">
        {me.isPending ? (
          <Loading />
        ) : me.isError ? (
          <ErrorState error={me.error} onRetry={() => me.refetch()} />
        ) : (
          <>
            <AvatarPicker user={me.data} />
            <MyRank id={me.data.id} />
            <FriendsBlock />
            <Card className="flex flex-col gap-4">
              <h2 className="font-display text-section">{t('Language')}</h2>
              <LanguageSwitch />
            </Card>
            <ProfileForm key={me.data.id} user={me.data} />
            <GarminSection user={me.data} />
            <AppleWatchSection user={me.data} />
          </>
        )}
        <Button variant="secondary" className="mt-3" onClick={signOut}>
          {t('Sign out')}
        </Button>
        <p className="mt-2 text-center text-label font-medium opacity-85">TRANSFORMATOR v{__APP_VERSION__}</p>
      </div>
    </Screen>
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
    username: user.username,
    country: user.country,
    city: user.city,
    about: user.about,
    height_cm: numText(user.height_cm),
    weight_kg: numText(user.weight_kg),
    age: numText(user.age),
    sex: user.sex,
    goal_visibility: user.goal_visibility,
  })
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((old) => ({ ...old, [k]: v }))
  const patch: ProfilePatch = {
    display_name: f.display_name.trim(),
    username: cleanUsername(f.username),
    country: f.country.trim(),
    city: f.city.trim(),
    about: f.about.trim(),
    height_cm: numValue(f.height_cm),
    weight_kg: numValue(f.weight_kg),
    age: numValue(f.age),
    sex: f.sex,
    goal_visibility: f.goal_visibility,
  }
  const badNumber = [patch.height_cm, patch.weight_kg, patch.age].some((n) => Number.isNaN(n))
  const changed = (Object.keys(patch) as (keyof ProfilePatch)[]).some((k) => patch[k] !== user[k])

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    update.mutate(patch)
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4 rounded-card bg-white p-5 text-onyx">
      <h2 className="font-display text-section">{t('About you')}</h2>
      <Input
        label={t('Name')}
        name="display_name"
        maxLength={80}
        required
        value={f.display_name}
        onChange={(e) => set('display_name', e.target.value)}
      />
      <Input
        label={t('Username')}
        name="username"
        maxLength={20}
        autoCapitalize="none"
        autoComplete="off"
        spellCheck={false}
        value={f.username}
        onChange={(e) => set('username', e.target.value)}
      />
      <p className="-mt-2 text-label font-medium opacity-72">
        {t('Friends find you by it. 3–20 letters a–z, digits or _.')}
      </p>
      <div className="grid grid-cols-2 gap-2">
        <Input
          label={t('Country')}
          name="country"
          maxLength={80}
          value={f.country}
          onChange={(e) => set('country', e.target.value)}
        />
        <Input
          label={t('City')}
          name="city"
          maxLength={80}
          value={f.city}
          onChange={(e) => set('city', e.target.value)}
        />
      </div>
      <TextArea
        label={t('About you')}
        name="about"
        maxLength={500}
        value={f.about}
        onChange={(e) => set('about', e.target.value)}
        placeholder={t('What are you working on? How active are you now?')}
      />
      <div className="grid grid-cols-3 gap-2">
        <Input
          label={t('Height, cm')}
          name="height_cm"
          inputMode="numeric"
          min={50}
          max={260}
          type="number"
          value={f.height_cm}
          onChange={(e) => set('height_cm', e.target.value)}
        />
        <Input
          label={t('Weight, kg')}
          name="weight_kg"
          inputMode="numeric"
          min={20}
          max={400}
          type="number"
          value={f.weight_kg}
          onChange={(e) => set('weight_kg', e.target.value)}
        />
        <Input
          label={t('Age')}
          name="age"
          inputMode="numeric"
          min={5}
          max={120}
          type="number"
          value={f.age}
          onChange={(e) => set('age', e.target.value)}
        />
      </div>
      <Select label={t('Gender')} name="sex" value={f.sex} onChange={(e) => set('sex', e.target.value as Sex)}>
        <option value="">{t('Not set')}</option>
        <option value="female">{t('Female')}</option>
        <option value="male">{t('Male')}</option>
        <option value="other">{t('Other')}</option>
      </Select>
      <VisibilityPicker
        label={t('Who sees your new goals')}
        value={f.goal_visibility}
        onChange={(v) => set('goal_visibility', v)}
      />
      <p className="-mt-2 text-body font-medium opacity-72">{t('You can choose for each goal, also later.')}</p>
      <p className="text-body font-medium opacity-72">
        {t(
          'Everyone here can see your name and picture, your username shows to friends and whoever has a link with it. The rest is optional and private: it helps the coach set goals that fit you.',
        )}
      </p>
      {badNumber ? (
        <p className="text-body font-semibold text-crimson">{t('Height, weight and age take whole numbers.')}</p>
      ) : null}
      <Button
        type="submit"
        block
        loading={update.isPending}
        disabled={!changed || !patch.display_name || badNumber || !isUsername(patch.username ?? '')}
      >
        {t('Save')}
      </Button>
      {update.isSuccess && !changed ? <p className="text-body font-bold">{t('Saved.')}</p> : null}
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
    <Card className="flex items-center gap-4">
      <Avatar name={user.display_name} url={user.avatar_url} size="size-20 text-section" />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="min-w-0">
          <p className="truncate text-goal-sm font-extrabold">{user.display_name}</p>
          {user.email ? <p className="truncate text-body font-medium opacity-72">{user.email}</p> : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" loading={upload.isPending} onClick={() => input.current?.click()}>
            {user.custom_avatar ? t('Change photo') : t('Upload photo')}
          </Button>
          {user.custom_avatar ? (
            <Button variant="secondary" loading={clear.isPending} onClick={() => clear.mutate()}>
              {t('Remove')}
            </Button>
          ) : null}
        </div>
        <input ref={input} type="file" accept="image/*" className="hidden" aria-label={t('Photo')} onChange={onPick} />
        <ErrorText error={readError ?? upload.error ?? clear.error} />
      </div>
    </Card>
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
    <Card className="flex flex-col gap-4">
      <h2 className="font-display text-section">{t('Garmin')}</h2>
      {g.connected ? (
        <div className="flex items-center justify-between gap-3">
          <p className="text-body font-medium" data-testid="garmin-saved">
            {t('Key ending in')} <span className="font-mono">…{g.last4}</span>
            {g.set_at ? (
              <span className="opacity-72">{t(', saved {n}', { n: formatDate(g.set_at.slice(0, 10)) })}</span>
            ) : null}
          </p>
          <Button
            variant="secondary"
            loading={clear.isPending}
            onClick={() => {
              if (window.confirm(t('Remove the saved Garmin key? You will need to paste it again.'))) clear.mutate()
            }}
          >
            {t('Remove')}
          </Button>
        </div>
      ) : null}
      {g.connected && g.rejected ? (
        <p className="rounded-field bg-crimson p-4 text-body font-medium text-white" role="alert">
          {t('Garmin refused this key; it may have expired. Create a new key in Garmin Connect and save it below.')}
        </p>
      ) : null}
      {g.connected && !g.rejected ? <GarminActivity /> : null}
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        <Input
          label={g.connected ? t('Replace the key') : t('Personal API key')}
          name="garmin_key"
          type="password"
          autoComplete="off"
          spellCheck={false}
          maxLength={512}
          value={key}
          onChange={(e) => setKey(e.target.value)}
        />
        <p className="text-body font-medium opacity-72">
          {t(
            'Garmin Connect → Settings → Personal API Key. We store it encrypted and never show it again. The coach reads your activities of the last four weeks and your steps of the last week.',
          )}
        </p>
        <Button type="submit" variant="secondary" loading={save.isPending} disabled={key.trim().length < 16}>
          {t('Save key')}
        </Button>
      </form>
      <ErrorText error={save.error ?? clear.error} />
    </Card>
  )
}

/** What the coach sees from Garmin, so the participant can check the key works. */
function GarminActivity() {
  const act = useGarminActivity(true)
  if (act.isPending) return <p className="text-body font-medium opacity-72">{t('Reading Garmin…')}</p>
  if (act.isError) return <ErrorText error={act.error} />
  const { activities, daily_steps: steps = [] } = act.data
  const byType = new Map<string, number>()
  for (const a of activities) {
    const type = String(a.activityType ?? 'other')
      .replace(/_/g, ' ')
      .toLowerCase()
    byType.set(type, (byType.get(type) ?? 0) + 1)
  }
  const stepCounts = steps.map((d) => Number(d.totalSteps)).filter((n) => Number.isFinite(n))
  const avgSteps = stepCounts.length ? Math.round(stepCounts.reduce((a, b) => a + b, 0) / stepCounts.length) : null
  return (
    <div className="rounded-field bg-aqua p-4 text-body font-medium" data-testid="garmin-activity">
      <p className="font-bold">{t('The coach sees')}</p>
      <p>
        {t('{activities} since {from}{join}', {
          activities: plural(activities.length, 'activity', 'activities'),
          from: formatDate(act.data.from),
          join:
            byType.size > 0
              ? ': ' + [...byType].map(([type, n]) => `${isKey(type) ? t(type) : type} ×${n}`).join(', ')
              : '',
        })}
      </p>
      {avgSteps !== null ? (
        <p>{t('{n} steps a day on average this week', { n: avgSteps.toLocaleString(locale()) })}</p>
      ) : null}
    </div>
  )
}
