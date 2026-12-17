import { useState, type FormEvent } from 'react'
import { useClearGarminKey, useMe, useSetGarminKey, useUpdateMe } from '../../api/hooks/auth'
import type { User } from '../../api/types'
import { useAuth } from '../../auth/useAuth'
import { Avatar } from '../../components/Avatar'
import { Button } from '../../components/Button'
import { Input, TextArea } from '../../components/Input'
import { PageHeader } from '../../components/PageHeader'
import { ErrorState, ErrorText, Loading } from '../../components/States'
import { formatDate } from '../../lib/format'

export function ProfileScreen() {
  const me = useMe()
  const { signOut } = useAuth()

  return (
    <>
      <PageHeader title="Profile" />
      <div className="flex flex-col gap-6 p-4">
        {me.isPending ? (
          <Loading />
        ) : me.isError ? (
          <ErrorState error={me.error} onRetry={() => me.refetch()} />
        ) : (
          <>
            <div className="flex items-center gap-3 rounded-2xl bg-white p-4 ring-1 ring-slate-200">
              <Avatar name={me.data.display_name} url={me.data.avatar_url} size="size-14 text-xl" />
              <div className="min-w-0">
                <p className="truncate font-semibold">{me.data.display_name}</p>
                {me.data.email ? <p className="truncate text-xs text-slate-500">{me.data.email}</p> : null}
              </div>
            </div>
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

function ProfileForm({ user }: { user: User }) {
  const update = useUpdateMe()
  const [name, setName] = useState(user.display_name)
  const [city, setCity] = useState(user.city)
  const [about, setAbout] = useState(user.about)
  const changed = name.trim() !== user.display_name || city.trim() !== user.city || about.trim() !== user.about

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    update.mutate({ display_name: name.trim(), city: city.trim(), about: about.trim() })
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4 rounded-2xl bg-white p-4 ring-1 ring-slate-200">
      <h2 className="font-semibold">About you</h2>
      <Input label="Name" name="display_name" maxLength={80} required value={name} onChange={(e) => setName(e.target.value)} />
      <Input label="City" name="city" maxLength={80} value={city} onChange={(e) => setCity(e.target.value)} />
      <TextArea
        label="About"
        name="about"
        maxLength={500}
        value={about}
        onChange={(e) => setAbout(e.target.value)}
        placeholder="What are you working on?"
      />
      <p className="text-xs text-slate-500">Your name and photo show in the Rating; city and about stay private.</p>
      <Button type="submit" loading={update.isPending} disabled={!changed || !name.trim()}>
        Save
      </Button>
      {update.isSuccess && !changed ? <p className="text-sm text-emerald-700">Saved.</p> : null}
      <ErrorText error={update.error} />
    </form>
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
          <Button variant="secondary" loading={clear.isPending} onClick={() => {
              if (window.confirm('Remove the saved Garmin key? You will need to paste it again.')) clear.mutate()
            }}>
            Remove
          </Button>
        </div>
      ) : null}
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
          Garmin Connect → Settings → Personal API Key. We store it encrypted and never show it again. Activities are
          not imported yet.
        </p>
        <Button type="submit" loading={save.isPending} disabled={key.trim().length < 16}>
          Save key
        </Button>
      </form>
      <ErrorText error={save.error ?? clear.error} />
    </section>
  )
}
