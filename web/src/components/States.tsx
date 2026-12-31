import type { ReactNode } from 'react'
import { MessageCard } from './MessageCard'
import { errorText, t } from '../lib/i18n'

export function Loading({ label = t('Loading…') }: { label?: string }) {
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
  return (
    <MessageCard
      role="alert"
      title={t('Could not load this')}
      action={onRetry ? { label: t('Try again'), run: onRetry } : undefined}
    >
      {errorText(error)}
    </MessageCard>
  )
}

/** Inline error under a form or button; on its own crimson pill, so it reads on every canvas. */
export function ErrorText({ error }: { error: unknown }) {
  if (!error) return null
  return (
    <p
      role="alert"
      className="rounded-field bg-crimson px-4 py-2 text-body font-semibold text-white outline-1 -outline-offset-1 outline-white/30"
    >
      {errorText(error)}
    </p>
  )
}
