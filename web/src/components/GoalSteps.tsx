import { plural } from '../lib/format'

/** The goal's steps, numbered Step 1, Step 2, …; ticked ones when `done` is given. */
export function GoalSteps({ steps, done, className }: { steps: string[]; done?: boolean[]; className?: string }) {
  if (steps.length === 0) return null
  return (
    <ol aria-label="Steps" className={className ?? 'flex flex-col gap-1.5'}>
      {steps.map((s, i) => (
        <li key={i} className={done?.[i] ? 'text-sm text-slate-400 line-through' : 'text-sm text-slate-700'}>
          {done ? <span aria-label={done[i] ? 'Done' : 'Not done'}>{done[i] ? '☑' : '☐'} </span> : null}
          <span className="font-medium text-slate-900">Step {i + 1}.</span> {s}
        </li>
      ))}
    </ol>
  )
}

/** "2 of 5 steps done" with a bar. */
export function StepsProgress({ done, total }: { done: number; total: number }) {
  if (total === 0) return null
  return (
    <div className="flex flex-col gap-1">
      <p className="text-xs text-slate-500">
        {done} of {plural(total, 'step')} done
      </p>
      <div
        role="progressbar"
        aria-label="Steps done"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
        className="h-1.5 overflow-hidden rounded-full bg-slate-100"
      >
        <div className="h-full rounded-full bg-emerald-500" style={{ width: `${(done / total) * 100}%` }} />
      </div>
    </div>
  )
}
