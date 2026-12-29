import { useEffect, useState } from 'react'
import { useGoals } from '../api/hooks/goals'
import { askedToday, checkingIn, noteAsked } from '../lib/checkIn'
import { CheckInSheet } from '../screens/goals/CheckInSheet'

/**
 * When the user comes in, asks about their goals past the target date, one
 * after another. Closing puts them all off until tomorrow; the goals keep the
 * question on their own screens.
 */
export function CheckIns() {
  const goals = useGoals().data
  // The goals to ask about in this visit; null until known.
  const [queue, setQueue] = useState<string[] | null>(null)
  if (goals && !queue) {
    const asked = askedToday()
    setQueue(goals.filter((g) => checkingIn(g) && !asked.includes(g.id)).map((g) => g.id))
  }
  // An installed app stays open for days: coming back to it is a new visit.
  useEffect(() => {
    const back = () => document.visibilityState === 'visible' && setQueue((q) => (q?.length ? q : null))
    document.addEventListener('visibilitychange', back)
    return () => document.removeEventListener('visibilitychange', back)
  }, [])
  // One answered elsewhere meanwhile is passed over.
  const goal = queue?.map((id) => goals?.find((g) => g.id === id)).find((g) => g && checkingIn(g)) ?? null
  const id = goal?.id
  useEffect(() => {
    if (id) noteAsked([id])
  }, [id])
  return (
    <CheckInSheet
      goal={goal}
      onClose={() => {
        noteAsked(queue ?? [])
        setQueue([])
      }}
      onAnswered={() => setQueue((q) => q?.filter((k) => k !== id) ?? null)}
    />
  )
}
