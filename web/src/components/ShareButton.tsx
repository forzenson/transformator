import { useState } from 'react'
import { useCreateShare, useRevokeShare } from '../api/hooks/shares'
import type { Share, ShareTarget } from '../api/types'
import { Button } from './Button'
import { ErrorText } from './States'

type Props = { target: ShareTarget; title: string }

/**
 * Creates a read-only public link, then opens the system share sheet
 * (navigator.share) or, where there is none, copies the link. Each press makes
 * a new link; the last one can be revoked here.
 */
export function ShareButton({ target, title }: Props) {
  const create = useCreateShare()
  const revoke = useRevokeShare()
  const [share, setShare] = useState<Share | null>(null)
  const [note, setNote] = useState<string | null>(null)

  async function onShare() {
    setNote(null)
    revoke.reset()
    const s = await create.mutateAsync(target).catch(() => null)
    if (!s) return
    setShare(s)
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, url: s.url })
        return
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return
      }
    }
    try {
      await navigator.clipboard.writeText(s.url)
      setNote('Link copied')
    } catch {
      setNote('Copy the link below')
    }
  }

  async function onRevoke() {
    if (!share) return
    const ok = await revoke.mutateAsync(share.token).then(
      () => true,
      () => false,
    )
    if (!ok) return
    setShare(null)
    setNote('Link revoked')
  }

  return (
    <div className="flex flex-col gap-2">
      <Button variant="secondary" onClick={onShare} loading={create.isPending}>
        Share read-only link
      </Button>
      {share ? (
        <div className="flex items-center gap-2 rounded-xl bg-slate-100 p-2 text-xs">
          <a href={share.url} className="min-w-0 flex-1 truncate text-brand" data-testid="share-url">
            {share.url}
          </a>
          <button type="button" className="shrink-0 font-medium text-red-600" onClick={onRevoke} disabled={revoke.isPending}>
            Revoke
          </button>
        </div>
      ) : null}
      {note ? <p className="text-xs text-slate-500">{note}</p> : null}
      <ErrorText error={create.error ?? revoke.error} />
    </div>
  )
}
