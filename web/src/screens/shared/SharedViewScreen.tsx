import { Link, useParams } from 'react-router'
import { isApiError } from '../../api/client'
import { usePublicShare } from '../../api/hooks/shares'
import type { PublicShare } from '../../api/types'
import { GoalCard } from '../../components/GoalCard'
import { EmptyState, ErrorState, Loading } from '../../components/States'
import { plural } from '../../lib/format'

/** Public, read-only page behind /s/:token. No sign-in, no tab bar. */
export function SharedViewScreen() {
  const { token = '' } = useParams()
  const share = usePublicShare(token)

  return (
    <div className="mx-auto flex min-h-full max-w-md flex-col bg-slate-50">
      <header className="flex items-center gap-2 border-b border-slate-200 bg-white px-4 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))]">
        <img src="/favicon.svg" alt="" className="size-6" />
        <span className="font-semibold">TRANSFORMATOR</span>
        <span className="ml-auto rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">Read-only</span>
      </header>
      <main className="flex-1 p-4">
        {share.isPending ? (
          <Loading />
        ) : share.isError ? (
          isApiError(share.error, 404) ? (
            <EmptyState title="This link no longer works">
              The owner revoked it, or it never existed. Ask them for a new link.
            </EmptyState>
          ) : (
            <ErrorState error={share.error} onRetry={() => share.refetch()} />
          )
        ) : (
          <SharedContent share={share.data} />
        )}
      </main>
      <footer className="p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] text-center text-sm">
        <Link to="/" className="font-medium text-brand">
          Make your own goals
        </Link>
      </footer>
    </div>
  )
}

function SharedContent({ share }: { share: PublicShare }) {
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-slate-500">
        Shared by <span className="font-medium text-slate-800">{share.owner}</span>
      </p>
      {share.kind === 'goal' ? (
        <GoalCard goal={share.goal} />
      ) : (
        <>
          <div>
            <h1 className="text-xl font-semibold">📁 {share.folder.name}</h1>
            <p className="text-sm text-slate-500">{plural(share.goals.length, 'goal')}</p>
          </div>
          {share.goals.length === 0 ? (
            <EmptyState title="No goals in this folder yet" />
          ) : (
            <ul className="flex flex-col gap-3">
              {share.goals.map((g) => (
                <li key={g.id}>
                  <GoalCard goal={g} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  )
}
