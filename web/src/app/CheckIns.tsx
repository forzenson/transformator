import { useEffect, useState } from 'react'
import { useGoals } from '../api/hooks/goals'
import type { Goal } from '../api/types'
import { askedToday, checkingIn, noteAsked } from '../lib/checkIn'
import { topSheet } from '../lib/openSheets'
import { CheckInSheet, type CheckInStep } from '../screens/goals/CheckInSheet'

/** This sheet, among the open ones: after an answer it is still there for a moment. */
const OWN = {}

const overdue = (goals: Goal[]) => goals.filter(checkingIn)

/**
 * When the user comes in, asks about their goals past the target date, one
 * after another. Closing puts them all off until tomorrow; the goals keep the
 * question on their own screens.
 */
export function CheckIns() {
  const { data: goals, isFetching } = useGoals()
  // Still to look for a goal to ask about: at the start of a visit, or after an answer.
  const [looking, setLooking] = useState(true)
  // The goal asked about stays, whatever the list says, until it is answered
  // or closed: something may be half typed.
  const [shown, setShown] = useState<{ goal: Goal; step: CheckInStep } | null>(null)
  const now = shown && (goals?.find((g) => g.id === shown.goal.id) ?? shown.goal)

  // Never over another sheet, which may be half filled in; the next visit asks.
  if (looking && goals && !isFetching) {
    const asked = askedToday()
    const other = topSheet()
    const goal = other && other !== OWN ? null : overdue(goals).find((g) => !asked.includes(g.id))
    setLooking(false)
    if (goal) setShown({ goal, step: 'ask' })
  }
  const id = shown?.goal.id
  useEffect(() => {
    if (id) noteAsked([id])
  }, [id])

  const next = () => {
    setShown(null)
    setLooking(true)
  }

  // Answered elsewhere before anything was picked here: on to the next one.
  const over = shown?.step === 'ask' && !!goals && !overdue(goals).some((g) => g.id === shown.goal.id)
  if (over) next()

  // An installed app stays open for days: coming back to it is a new visit.
  const idle = !shown
  useEffect(() => {
    if (!idle) return
    const back = () => document.visibilityState === 'visible' && setLooking(true)
    document.addEventListener('visibilitychange', back)
    return () => document.removeEventListener('visibilitychange', back)
  }, [idle])

  return (
    <CheckInSheet
      goal={now}
      token={OWN}
      step={shown?.step ?? 'ask'}
      onStep={(step) => setShown((s) => s && { ...s, step })}
      onClose={() => {
        noteAsked(overdue(goals ?? []).map((g) => g.id))
        setShown(null)
      }}
      onAnswered={next}
    />
  )
}
