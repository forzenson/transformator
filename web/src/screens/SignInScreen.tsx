import { useState, type FormEvent } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router'
import { useDevLogin } from '../api/hooks/auth'
import { useAuth } from '../auth/useAuth'
import { Button } from '../components/Button'
import { Input } from '../components/Input'
import { ErrorText } from '../components/States'

/** Only same-app paths, so ?from= cannot send the user to another site. */
function safeFrom(from: string | null) {
  return from && from.startsWith('/') && !from.startsWith('//') ? from : '/'
}

export function SignInScreen() {
  const { token, signIn } = useAuth()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const login = useDevLogin()
  const [name, setName] = useState('')
  const from = safeFrom(params.get('from'))

  if (token) return <Navigate to={from} replace />

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    login.mutate(name.trim(), {
      onSuccess: ({ token, user }) => {
        signIn(token, user)
        navigate(from, { replace: true })
      },
    })
  }

  return (
    <div className="mx-auto flex min-h-full max-w-md flex-col justify-center gap-8 bg-white px-6 py-[calc(2rem+env(safe-area-inset-top))]">
      <div className="text-center">
        <img src="/favicon.svg" alt="" className="mx-auto mb-4 size-16" />
        <h1 className="text-2xl font-bold">TRANSFORMATOR</h1>
        <p className="mt-1 text-sm text-slate-500">Talk it through. Leave with goals.</p>
      </div>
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
        <Button type="submit" block loading={login.isPending} disabled={!name.trim()}>
          Continue
        </Button>
        <ErrorText error={login.error} />
      </form>
      <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800">
        Dev sign-in: every sign-in creates a new user, no password. Real sign-in is still to do.
      </p>
    </div>
  )
}
