import type { ReactNode } from 'react'
import { isApiError } from '../api/client'
import { MessageCard } from './MessageCard'

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return <MessageCard role="status" title={label} />
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <MessageCard title={title} action={action}>
      {children}
    </MessageCard>
  )
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const message = isApiError(error) || error instanceof Error ? error.message : 'Something went wrong.'
  return (
    <MessageCard
      role="alert"
      title="Could not load this"
      action={onRetry ? { label: 'Try again', run: onRetry } : undefined}
    >
      {message}
    </MessageCard>
  )
}

/** Inline error under a form or button; on its own crimson pill, so it reads on every canvas. */
export function ErrorText({ error }: { error: unknown }) {
  if (!error) return null
  const message = error instanceof Error ? error.message : 'Something went wrong.'
  return (
    <p
      role="alert"
      className="rounded-field bg-crimson px-4 py-2 text-body font-semibold text-white outline-1 -outline-offset-1 outline-white/30"
    >
      {message}
    </p>
  )
}
