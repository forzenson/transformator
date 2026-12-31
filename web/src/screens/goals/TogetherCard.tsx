import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useFriends } from '../../api/hooks/friends'
import { useFinishAlone } from '../../api/hooks/goals'
import { useDropRequest, useGoalRequests, useInvite, useLeaveGoal } from '../../api/hooks/sharedGoals'
import { keys } from '../../api/keys'
import type { Goal } from '../../api/types'
import { Avatar } from '../../components/Avatar'
import { BonusBadge } from '../../components/BonusBadge'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { Input } from '../../components/Input'
import { Sheet } from '../../components/Sheet'
import { ErrorState, ErrorText, Loading } from '../../components/States'
import type { Tone } from '../../lib/tones'
import { t } from '../../lib/i18n'

/** What each of the two gets; the server counts it the same way. */
const withFriend = (points: number) => Math.ceil(points * 1.5)

/** Who the goal is shared with; its owner can invite someone here. */
export function TogetherCard({ goal, tone }: { goal: Goal; tone: Tone }) {
  const [inviting, setInviting] = useState(false)
  // Once parted a goal is not shared again: whoever finished it has its points.
  if (!goal.partner && (goal.status !== 'active' || goal.parted)) return null
  return (
    <Card tone={tone} className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-display text-section">{t('Together')}</h2>
        {goal.points > 0 && (goal.bonus || !goal.partner) ? <BonusBadge /> : null}
      </div>
      {goal.partner ? (
        <Partner goal={goal} name={goal.partner.display_name} avatar={goal.partner.avatar_url} />
      ) : (
        <>
          <p className="text-body font-medium">
            {goal.points > 0
              ? t(
                  'Do it with a friend: you share the steps, and once you have both done it, each of you gets {each} points, not {points}.',
                  { each: withFriend(goal.points), points: goal.points },
                )
              : t('Do it with a friend: you share the steps.')}
          </p>
          <Invited goalId={goal.id} />
          <Button variant="secondary" className="self-start" onClick={() => setInviting(true)}>
            {t('Invite a friend')}
          </Button>
          <InviteSheet goalId={goal.id} open={inviting} onClose={() => setInviting(false)} />
        </>
      )}
    </Card>
  )
}

function Partner({ goal, name, avatar }: { goal: Goal; name: string; avatar: string }) {
  const leave = useLeaveGoal(goal.id)
  const alone = useFinishAlone(goal.id)
  const navigate = useNavigate()
  function onLeave() {
    const ask = goal.partner_done
      ? t('Leave “{title}”? It is done for {name}, and you get no points for it.', { title: goal.title, name })
      : t('Leave “{title}”? {name} goes on alone, and you get no points for it.', { title: goal.title, name })
    if (!window.confirm(ask)) return
    leave.mutate(undefined, { onSuccess: () => navigate('/goals', { replace: true, viewTransition: true }) })
  }
  function onAlone() {
    const ask =
      goal.points > 0
        ? t('Stop waiting for {name}? You get {points} points, not {each}. {name} goes on alone.', {
            name,
            points: goal.points,
            each: goal.points_each,
          })
        : t('Stop waiting for {name}? {name} goes on alone.', { name })
    if (!window.confirm(ask)) return
    alone.mutate(undefined, {
      onSuccess: (g) => navigate(`/goals/${g.id}`, { replace: true, state: { from: goal.id } }),
    })
  }
  return (
    <>
      <div className="flex items-center gap-3">
        <Avatar name={name} url={avatar} size="size-11 text-body border-[1.5px] border-onyx" />
        <p className="min-w-0 flex-1 text-body font-bold wrap-break-word">
          {name}
          <span className="block font-medium opacity-72">
            {goal.owner ? t('Your partner') : t('Made this goal')}
            {goal.points > 0 ? ` · ${t('{points} pts for each of you', { points: goal.points_each })}` : ''}
          </span>
        </p>
      </div>
      {goal.status === 'active' && (goal.me_done || goal.partner_done) ? (
        <p role="status" className="text-body font-medium">
          {goal.me_done
            ? goal.points > 0
              ? t('You have done it. Waiting for {name} to finish: then you both get the points.', { name })
              : t('You have done it. Waiting for {name} to finish.', { name })
            : goal.points > 0
              ? t('{name} has done it. Your turn: mark it as done with your own proof, and you both get the points.', {
                  name,
                })
              : t('{name} has done it. Your turn: mark it as done with your own proof.', { name })}
        </p>
      ) : null}
      {goal.status === 'active' && goal.me_done ? (
        <Button variant="secondary" className="self-start" onClick={onAlone} loading={alone.isPending}>
          {t('Finish without {name}', { name })}
        </Button>
      ) : null}
      {!goal.owner && goal.status === 'active' && !goal.me_done ? (
        <Button variant="secondary" className="self-start" onClick={onLeave} loading={leave.isPending}>
          {t('Leave this goal')}
        </Button>
      ) : null}
      <ErrorText error={leave.error ?? alone.error} />
    </>
  )
}

/** People already invited to the goal, or asking to join it. */
function Invited({ goalId }: { goalId: string }) {
  const requests = useGoalRequests()
  const drop = useDropRequest()
  const mine = requests.data?.filter((q) => q.goal.id === goalId) ?? []
  // A request that is gone may have been accepted: then the goal has a partner.
  const qc = useQueryClient()
  const count = requests.data ? mine.length : null
  const before = useRef(count)
  useEffect(() => {
    if (before.current !== null && count !== null && count < before.current)
      void qc.invalidateQueries({ queryKey: keys.goal(goalId), exact: true })
    before.current = count
  }, [count, goalId, qc])
  if (mine.length === 0) return null
  return (
    <>
      <ul aria-label={t('Waiting')} className="flex flex-col gap-2">
        {mine.map((q) => (
          <li key={q.id} className="flex items-center gap-3">
            <Avatar
              name={q.person.display_name}
              url={q.person.avatar_url}
              size="size-11 text-body border-[1.5px] border-onyx"
            />
            <p className="min-w-0 flex-1 text-body font-bold wrap-break-word">
              {q.person.display_name}
              <span className="block font-medium opacity-72">
                {q.incoming ? t('Asks to join: answer in My Goals') : t('Invited, no answer yet')}
              </span>
            </p>
            {q.incoming ? null : (
              <Button
                variant="ghost"
                aria-label={t('Take back the invitation to {name}', { name: q.person.display_name })}
                disabled={drop.isPending}
                onClick={() => drop.mutate(q.id)}
              >
                {t('Take back')}
              </Button>
            )}
          </li>
        ))}
      </ul>
      <ErrorText error={drop.error} />
    </>
  )
}

function InviteSheet({ goalId, open, onClose }: { goalId: string; open: boolean; onClose: () => void }) {
  const lists = useFriends()
  const friends = lists.data?.friends
  const requests = useGoalRequests()
  const invite = useInvite(goalId)
  const [find, setFind] = useState('')
  const asked = new Set(requests.data?.filter((q) => q.goal.id === goalId).map((q) => q.person.id))
  const wanted = find.trim().toLowerCase()
  const shown = friends?.filter((p) => p.display_name.toLowerCase().includes(wanted)) ?? []
  return (
    <Sheet open={open} title={t('Invite')} onClose={onClose}>
      <div className="flex flex-col gap-4">
        {friends?.length ? (
          <Input label={t('Find by name')} type="search" value={find} onChange={(e) => setFind(e.target.value)} />
        ) : null}
        <ErrorText error={invite.error} />
        {lists.isPending ? (
          <Loading />
        ) : !friends ? (
          <ErrorState error={lists.error} onRetry={() => lists.refetch()} />
        ) : friends.length === 0 ? (
          <>
            <p className="text-body font-medium">
              {t('Goals are done together with friends, and you have none here yet.')}
            </p>
            <Link
              to="/friends?add"
              className="inline-flex min-h-[58px] items-center justify-center rounded-full bg-onyx px-5 text-action font-bold text-white transition active:scale-97"
            >
              {t('Add friend')}
            </Link>
          </>
        ) : shown.length === 0 ? (
          <p className="text-body font-medium opacity-72">{t('None of your friends has this name.')}</p>
        ) : (
          <ul aria-label={t('Friends')} className="flex flex-col gap-2">
            {shown.map((p) => (
              <li key={p.id} className="flex items-center gap-3 rounded-field bg-white py-2 pr-2 pl-3">
                <Avatar name={p.display_name} url={p.avatar_url} size="size-11 text-body" />
                <span className="min-w-0 flex-1 text-body font-bold wrap-break-word">{p.display_name}</span>
                {asked.has(p.id) ? (
                  <span className="px-3 text-body font-semibold opacity-72">{t('Waiting')}</span>
                ) : (
                  <Button
                    variant="secondary"
                    aria-label={t('Invite {name}', { name: p.display_name })}
                    disabled={invite.isPending}
                    loading={invite.isPending && invite.variables === p.id}
                    onClick={() => invite.mutate(p.id)}
                  >
                    {t('Invite')}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Sheet>
  )
}
