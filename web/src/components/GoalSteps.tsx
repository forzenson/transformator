import { Check } from 'lucide-react'
import { cn } from '../lib/cn'
import { ProgressBar } from './ProgressBar'
import { plural, t } from '../lib/i18n'

/** The goal's steps, numbered; with `done` given, ticked ones are struck through and dimmed. */
export function GoalSteps({ steps, done, className }: { steps: string[]; done?: boolean[]; className?: string }) {
  if (steps.length === 0) return null
  return (
    <ol aria-label={t('Steps')} className={cn('flex flex-col gap-3 text-body font-medium', className)}>
      {steps.map((s, i) => (
        <li key={i} className="flex gap-3">
          <span
            className={cn(
              'flex size-7 shrink-0 items-center justify-center rounded-full border-[1.5px] border-current text-label font-bold',
              done?.[i] && 'bg-onyx text-lime',
            )}
          >
            {done?.[i] ? <Check aria-hidden="true" size={16} strokeWidth={2.5} /> : i + 1}
            {done ? <span className="sr-only">{done[i] ? t('Done: ') : t('Not done: ')}</span> : null}
          </span>
          <span className={cn('min-w-0 pt-0.5 wrap-break-word', done?.[i] && 'line-through opacity-72')}>{s}</span>
        </li>
      ))}
    </ol>
  )
}

/** "2 of 5 steps done" with a bar. */
export function StepsProgress({ done, total }: { done: number; total: number }) {
  if (total === 0) return null
  return (
    <div className="flex flex-col gap-2">
      <p className="text-body font-medium opacity-72">
        {t('{done} of {step} done', { done, step: plural(total, 'step') })}
      </p>
      <ProgressBar label={t('Steps done')} value={done} max={total} />
    </div>
  )
}
