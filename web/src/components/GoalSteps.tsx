/** The coach's first steps for a goal, numbered Step 1, Step 2, … */
export function GoalSteps({ steps, className }: { steps: string[]; className?: string }) {
  if (steps.length === 0) return null
  return (
    <ol aria-label="First steps" className={className ?? 'flex flex-col gap-1.5'}>
      {steps.map((s, i) => (
        <li key={i} className="text-sm text-slate-700">
          <span className="font-medium text-slate-900">Step {i + 1}.</span> {s}
        </li>
      ))}
    </ol>
  )
}
