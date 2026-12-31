import { Link, useLocation } from 'react-router'
import { Card } from '../../components/Card'
import { GoalSteps } from '../../components/GoalSteps'
import { Screen } from '../../components/Screen'
import { ScreenHeader } from '../../components/ScreenHeader'
import { lessMotion } from '../../lib/motion'
import { RANKS } from '../../lib/rank'
import { t } from '../../lib/i18n'

const steps = () => [
  t(
    'Tell the Coach what you want to achieve. It checks that the goal is realistic for you and proposes it with points and first steps.',
  ),
  t('Say yes and the goal lands in My Goals. Nothing is created until you agree.'),
  t(
    'Points show how hard a goal is, from 10 to 100. Changing the title, description or date of a goal later drops them to 0.',
  ),
  t(
    'When you finish, mark the goal done with a short proof: text and, if you like, a photo. Only then the points are yours.',
  ),
  t(
    'If its date passes first, the app asks how it went: you did it, need more time (a new date, half the points) or let it go. With no answer for 14 days it moves to Abandoned, where you can still bring it back.',
  ),
  t('Points add up to your rank: {ranks}.', {
    ranks: RANKS.map((r) => t('{rank} from {points}', { rank: t(r.name), points: r.from })).join(', '),
  }),
  t(
    'Do a goal together with a friend: you share the steps, and once you have both done it, each of you gets 1.5 times the points.',
  ),
  t('Fill in your Profile and connect Garmin or Apple Watch, so the Coach knows where you start from.'),
]

/**
 * A short video of the app, and the same in words. Right after signing up it
 * opens by itself and plays; `next` in the location state is where to go then.
 */
export function HowItWorksScreen() {
  const next = (useLocation().state as { next?: string } | null)?.next
  const still = lessMotion()
  return (
    <Screen tone="teal">
      <ScreenHeader
        title={t('How it works')}
        back={next ? undefined : '/profile'}
        actions={
          next ? (
            <Link
              to={next}
              replace
              className="inline-flex min-h-[46px] shrink-0 items-center rounded-full border-[1.5px] border-current px-5 text-body font-bold transition active:scale-97"
            >
              {t('Skip')}
            </Link>
          ) : null
        }
      />
      <div className="flex flex-col gap-pack">
        <video
          // The number is new with each recording, so no browser plays an old copy.
          src="/how-it-works.mp4?v=5"
          controls
          playsInline
          // It has no sound; browsers start only muted video by themselves.
          muted
          autoPlay={!!next && !still}
          preload="metadata"
          aria-label={t('How TRANSFORMATOR works')}
          className="aspect-[390/844] w-full rounded-card bg-onyx"
        />
        <Card>
          <GoalSteps steps={steps()} />
        </Card>
        {next ? (
          <Link
            to={next}
            replace
            className="mt-2 inline-flex min-h-14 items-center justify-center rounded-full bg-lime px-6 text-action font-extrabold text-onyx transition active:scale-[0.98]"
          >
            {t('Start')}
          </Link>
        ) : null}
      </div>
    </Screen>
  )
}
