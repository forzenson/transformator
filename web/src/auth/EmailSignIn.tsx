import { useState, type FormEvent } from 'react'
import { usePasswordLogin, useRegister } from '../api/hooks/auth'
import type { DevLoginResponse } from '../api/types'
import { Button } from '../components/Button'
import { Input } from '../components/Input'
import { ErrorText } from '../components/States'
import { t } from '../lib/i18n'

/** Sign in, or create an account, with an email and any password. */
export function EmailSignIn({ onDone }: { onDone: (r: DevLoginResponse) => void }) {
  const [creating, setCreating] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const login = usePasswordLogin()
  const register = useRegister()
  const busy = login.isPending || register.isPending
  // bcrypt reads at most 72 bytes; a Cyrillic letter takes two.
  const tooLong = new TextEncoder().encode(password).length > 72

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (creating) register.mutate({ email: email.trim(), password, display_name: name.trim() }, { onSuccess: onDone })
    else login.mutate({ email: email.trim(), password }, { onSuccess: onDone })
  }

  return (
    <form
      onSubmit={onSubmit}
      className="flex flex-col gap-4"
      aria-label={creating ? t('Create account') : t('Sign in with email')}
    >
      {creating ? (
        <Input
          label={t('Name')}
          name="display_name"
          autoComplete="name"
          maxLength={80}
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t('Shown in the Rating')}
        />
      ) : null}
      <Input
        label={t('Email')}
        name="email"
        type="email"
        autoComplete="email"
        required
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <Input
        label={t('Password')}
        name="password"
        type="password"
        autoComplete={creating ? 'new-password' : 'current-password'}
        required
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      <Button
        type="submit"
        block
        loading={busy}
        disabled={!email.trim() || !password || tooLong || (creating && !name.trim())}
      >
        {creating ? t('Create account') : t('Sign in')}
      </Button>
      {tooLong ? (
        <p className="text-body font-semibold text-crimson">{t('The password is too long (at most 72 bytes).')}</p>
      ) : null}
      <ErrorText error={creating ? register.error : login.error} />
      <button
        type="button"
        className="min-h-11 text-body font-bold underline underline-offset-4"
        onClick={() => {
          setCreating(!creating)
          login.reset()
          register.reset()
        }}
      >
        {creating ? t('I have an account: sign in') : t('New here? Create an account')}
      </button>
    </form>
  )
}
