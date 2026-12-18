import { useState, type FormEvent } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router'
import { useDevLogin, useGoogleLogin, usePublicConfig } from '../api/hooks/auth'
import type { DevLoginResponse } from '../api/types'
import { EmailSignIn } from '../auth/EmailSignIn'
import { GoogleButton } from '../auth/GoogleButton'
import { useAuth } from '../auth/useAuth'
import { Button } from '../components/Button'
import { Input } from '../components/Input'
import { ErrorState, ErrorText, Loading } from '../components/States'

/** Only same-app paths, so ?from= cannot send the user to another site. */
function safeFrom(from: string | null) {
  return from && from.startsWith('/') && !from.startsWith('//') ? from : '/'
}

export function SignInScreen() {
  const { token, signIn } = useAuth()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const config = usePublicConfig()
  const devLogin = useDevLogin()
  const googleLogin = useGoogleLogin()
  const [name, setName] = useState('')
  const from = safeFrom(params.get('from'))

  if (token) return <Navigate to={from} replace />

  const done = ({ token, user }: DevLoginResponse) => {
    signIn(token, user)
    navigate(from, { replace: true })
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    devLogin.mutate(name.trim(), { onSuccess: done })
  }

  return (
    <div className="mx-auto flex min-h-full max-w-md flex-col justify-center gap-8 bg-white px-6 py-[calc(2rem+env(safe-area-inset-top))]">
      <div className="text-center">
        <img src="/favicon.svg" alt="" className="mx-auto mb-4 size-16" />
        <h1 className="text-2xl font-bold">TRANSFORMATOR</h1>
        <p className="mt-1 text-sm text-slate-500">Set real goals with an AI coach. Climb the Rating.</p>
      </div>
      {config.isPending ? (
        <Loading />
      ) : config.isError ? (
        <ErrorState error={config.error} onRetry={() => config.refetch()} />
      ) : (
        <>
          {config.data.google_client_id ? (
            <div className="flex flex-col gap-3">
              <GoogleButton
                clientId={config.data.google_client_id}
                onCredential={(c) => googleLogin.mutate(c, { onSuccess: done })}
              />
              {googleLogin.isPending ? <Loading /> : null}
              <ErrorText error={googleLogin.error} />
            </div>
          ) : null}
          {config.data.google_client_id ? (
            <p className="flex items-center gap-3 text-xs text-slate-400 before:h-px before:flex-1 before:bg-slate-200 after:h-px after:flex-1 after:bg-slate-200">
              or with email
            </p>
          ) : null}
          <EmailSignIn onDone={done} />
          {config.data.dev_login_enabled ? (
            <form onSubmit={onSubmit} className="flex flex-col gap-4">
              <Input
                label="Your name"
                name="display_name"
                autoComplete="name"
                maxLength={80}
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Alex"
              />
              <Button type="submit" block loading={devLogin.isPending} disabled={!name.trim()}>
                Continue
              </Button>
              <ErrorText error={devLogin.error} />
              <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800">
                Dev sign-in: every sign-in creates a new user, no password. For local development only.
              </p>
            </form>
          ) : null}
        </>
      )}
    </div>
  )
}
