import { useMe } from '../../api/hooks/auth'
import { useAuth } from '../../auth/useAuth'
import { Button } from '../../components/Button'
import { PageHeader } from '../../components/PageHeader'
import { ErrorState, Loading } from '../../components/States'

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
          <div className="flex items-center gap-3 rounded-2xl bg-white p-4 ring-1 ring-slate-200">
            <div className="flex size-12 items-center justify-center rounded-full bg-brand text-lg font-semibold text-white">
              {me.data.display_name.slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="truncate font-semibold">{me.data.display_name}</p>
              <p className="text-xs text-slate-500">Signed in with dev sign-in</p>
            </div>
          </div>
        )}
        <Button variant="secondary" onClick={signOut}>
          Sign out
        </Button>
        <p className="text-center text-xs text-slate-400">TRANSFORMATOR v{__APP_VERSION__}</p>
      </div>
    </>
  )
}
