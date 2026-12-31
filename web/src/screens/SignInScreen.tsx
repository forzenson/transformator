import { useState, type FormEvent } from 'react'
import { Navigate, useSearchParams } from 'react-router'
import { useDevLogin, useGoogleLogin, usePublicConfig } from '../api/hooks/auth'
import type { DevLoginResponse } from '../api/types'
import { EmailSignIn } from '../auth/EmailSignIn'
import { GoogleButton } from '../auth/GoogleButton'
import { useAuth } from '../auth/useAuth'
import { Button } from '../components/Button'
import { Card } from '../components/Card'
import { Input } from '../components/Input'
import { ErrorState, ErrorText, Loading } from '../components/States'
import { LanguageSwitch } from '../components/LanguageSwitch'
import { t, useLang } from '../lib/i18n'

/** Only same-app paths, so ?from= cannot send the user to another site. */
function safeFrom(from: string | null) {
  return from && from.startsWith('/') && !from.startsWith('//') ? from : '/'
}

export function SignInScreen() {
  useLang()
  const { token, signIn } = useAuth()
  const [params] = useSearchParams()
  const config = usePublicConfig()
  const devLogin = useDevLogin()
  const googleLogin = useGoogleLogin()
  const [name, setName] = useState('')
  const [isNew, setIsNew] = useState(false)
  const from = safeFrom(params.get('from'))

  // A new account sees how the app works first, once.
  if (token)
    return isNew ? <Navigate to="/how-it-works" state={{ next: from }} replace /> : <Navigate to={from} replace />

  const done = ({ token, user, new_user }: DevLoginResponse) => {
    setIsNew(new_user)
    signIn(token, user)
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    devLogin.mutate(name.trim(), { onSuccess: done })
  }

  return (
    <div className="mx-auto flex min-h-full max-w-md flex-col justify-center gap-6 bg-onyx px-gutter py-[calc(2rem+env(safe-area-inset-top))] text-white">
      <div className="px-1">
        <img src="/favicon.svg" alt="" className="mb-5 size-16 rounded-2xl" />
        <h1 className="font-display text-screen">TRANSFORMATOR</h1>
        <p className="mt-1 text-body font-medium opacity-72">
          {t('Set real goals with an AI coach. Climb the Rating.')}
        </p>
      </div>
      <LanguageSwitch />
      {config.isPending ? (
        <Loading />
      ) : config.isError ? (
        <ErrorState error={config.error} onRetry={() => config.refetch()} />
      ) : (
        <Card tone="aqua" className="flex flex-col gap-5">
          {config.data.google_client_id ? (
            <div className="flex flex-col gap-3">
              <GoogleButton
                clientId={config.data.google_client_id}
                onCredential={(c) => googleLogin.mutate(c, { onSuccess: done })}
              />
              {googleLogin.isPending ? (
                <p role="status" className="text-center text-body font-semibold">
                  {t('Signing in…')}
                </p>
              ) : null}
              <ErrorText error={googleLogin.error} />
            </div>
          ) : null}
          {config.data.google_client_id ? (
            <p className="flex items-center gap-3 text-body font-medium before:flex-1 before:border-t-2 before:border-dotted before:border-onyx/45 after:flex-1 after:border-t-2 after:border-dotted after:border-onyx/45">
              {t('or with email')}
            </p>
          ) : null}
          <EmailSignIn onDone={done} />
          {config.data.dev_login_enabled ? (
            <form onSubmit={onSubmit} className="flex flex-col gap-4">
              <Input
                label={t('Your name')}
                name="display_name"
                autoComplete="name"
                maxLength={80}
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t('e.g. Alex')}
              />
              <Button type="submit" block loading={devLogin.isPending} disabled={!name.trim()}>
                {t('Continue')}
              </Button>
              <ErrorText error={devLogin.error} />
              <p className="text-label font-medium opacity-72">
                {t('Dev sign-in: every sign-in creates a new user, no password. For local development only.')}
              </p>
            </form>
          ) : null}
        </Card>
      )}
    </div>
  )
}
