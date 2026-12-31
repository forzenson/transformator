import { ArrowUpRight, Check, MessageCircle, Users } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import type { Goal } from '../api/types'
import { checkingIn } from '../lib/checkIn'
import { cn } from '../lib/cn'
import { dateParts, statusLabel } from '../lib/format'
import { categoryTone, tones } from '../lib/tones'
import { BonusBadge } from './BonusBadge'
import { CategoryIcon } from './CategoryIcon'
import { CategoryPill } from './CategoryPill'
import { StatusBadge } from './StatusBadge'
import { ProgressBar } from './ProgressBar'
import { categoryLabel } from '../lib/categories'
import { t } from '../lib/i18n'

type Props = { goal: Goal; to: string }

/** The title's link covers the whole card, so the card is one target with a short name. */
function TitleLink({ to, className, children }: { to: string; className: string; children: string }) {
  return (
    <h2 className={cn('font-extrabold wrap-break-word', className)}>
      <Link
        to={to}
        viewTransition
        className="after:absolute after:inset-0 after:rounded-card focus-visible:shadow-none focus-visible:outline-none focus-visible:after:outline-3 focus-visible:after:-outline-offset-6 focus-visible:after:outline-current"
      >
        {children}
      </Link>
    </h2>
  )
}

/** Who the goal is done with, and whether the user waits for them. */
function With({ goal, className }: { goal: Goal; className: string }) {
  if (!goal.partner) return null
  const waits = goal.status === 'active' && goal.me_done
  return (
    <p className={cn('flex items-center gap-2 font-semibold', className)}>
      <Users aria-hidden="true" size={16} className="shrink-0" />
      <span className="w-0 flex-1 truncate">
        {waits ? t('Waiting for') : t('With')} {goal.partner.display_name}
      </span>
    </p>
  )
}

function Arrow() {
  return (
    <span
      aria-hidden="true"
      className="inline-flex size-11 shrink-0 items-center justify-center rounded-full border-[1.5px] border-current"
    >
      <ArrowUpRight size={18} />
    </span>
  )
}

/** One card of many: category, title, step count, points and progress. `wide` is the full-width first card. */
export function GoalCard({ goal, to, wide }: Props & { wide?: boolean }) {
  const { card, dark } = tones[categoryTone(goal.category)]
  const total = goal.steps.length
  const done = goal.steps_done.filter(Boolean).length
  const bar = (
    <ProgressBar label={t('Steps done')} value={done} max={total} dark={dark} className={wide ? 'flex-1' : ''} />
  )
  return (
    <article
      style={{ viewTransitionName: `goal-${goal.id}` }}
      className={cn(
        'relative flex h-full flex-col rounded-card transition active:scale-[0.99]',
        wide ? 'p-[18px] pt-4' : 'p-3.5',
        card,
      )}
    >
      <div className="flex items-center gap-1.5">
        <CategoryIcon category={goal.category} />
        {/* w-0 grow: a long label is cut rather than widening the card. */}
        <span className={cn('w-0 flex-1 truncate font-semibold', wide ? 'text-body' : 'text-label')}>
          {categoryLabel(goal.category) || t('No category')}
        </span>
        <Arrow />
      </div>
      <TitleLink to={to} className="mt-3 mb-4 line-clamp-3 text-goal-sm">
        {goal.title}
      </TitleLink>
      <With goal={goal} className="mb-3 text-label" />
      <div className="mt-auto flex flex-col gap-3">
        {checkingIn(goal) ? (
          <span>
            <StatusBadge goal={goal} small />
          </span>
        ) : null}
        <div className="flex min-h-8 flex-wrap items-center gap-x-3 gap-y-2">
          {total > 0 ? (
            <span
              className="font-display text-count"
              aria-label={t('{done} of {total} steps done', { done, total })}
              role="img"
            >
              {done}/{total}
            </span>
          ) : null}
          {total > 0 && wide ? bar : null}
          {goal.status !== 'active' ? (
            <span className="text-label font-bold">{t(statusLabel[goal.status])}</span>
          ) : null}
          {goal.points > 0 ? (
            <span className="ml-auto flex items-center gap-1">
              {goal.bonus ? <BonusBadge onDark={dark} /> : null}
              <span
                className={cn(
                  'rounded-full px-3 py-1.5 font-display text-badge whitespace-nowrap',
                  categoryTone(goal.category) === 'white' ? 'bg-lime' : 'border-[1.5px] border-current',
                )}
              >
                {t('{points} pts', { points: goal.points_each })}
              </span>
            </span>
          ) : null}
        </div>
        {total > 0 && !wide ? bar : null}
      </div>
    </article>
  )
}

/** The only goal in the list: the card with its description, then tiles for steps, points and the target date. */
export function GoalCardExpanded({ goal, to }: Props) {
  const { card, dark } = tones[categoryTone(goal.category)]
  return (
    <div className="flex flex-col gap-pack">
      <article
        style={{ viewTransitionName: `goal-${goal.id}` }}
        className={cn('relative rounded-card p-5 pt-[18px] transition active:scale-[0.99]', card)}
      >
        <div className="flex items-center gap-1.5">
          <CategoryPill category={goal.category} dark={dark} />
          <StatusBadge goal={goal} />
          <span className="ml-auto">
            <Arrow />
          </span>
        </div>
        <TitleLink to={to} className="mt-3.5 text-goal">
          {goal.title}
        </TitleLink>
        {goal.description ? (
          <p
            className={cn(
              'mt-3 line-clamp-2 text-body font-medium wrap-break-word',
              dark ? 'opacity-85' : 'opacity-72',
            )}
          >
            {goal.description}
          </p>
        ) : null}
        <With goal={goal} className="mt-3 text-body" />
        {goal.from_chat ? (
          <p className="mt-3 flex items-center gap-2 text-body font-semibold">
            <MessageCircle aria-hidden="true" size={16} />
            {t('From chat')}
          </p>
        ) : null}
      </article>
      <Tiles goal={goal} />
    </div>
  )
}

function Tiles({ goal }: { goal: Goal }) {
  const target = goal.target_date ? dateParts(goal.target_date) : null
  const points =
    goal.points > 0 ? (
      <Tile label={t('Points')} className={tones.crimson.card}>
        <div className="flex flex-wrap items-end justify-between gap-2">
          <p className="font-display text-figure">{goal.points_each}</p>
          {goal.bonus ? <BonusBadge onDark /> : null}
        </div>
      </Tile>
    ) : null
  const date = target ? (
    <Tile label={t('Target')} aside={target.year} className={tones.teal.card}>
      <p className="font-display text-figure-sm whitespace-nowrap">{target.day}</p>
    </Tile>
  ) : null
  const side = points || date
  if (goal.steps.length === 0) {
    return side ? (
      <div className="flex gap-pack *:flex-1">
        {points}
        {date}
      </div>
    ) : null
  }
  return (
    <div className="flex min-h-[264px] gap-pack">
      <StepsTile goal={goal} />
      {side ? (
        <div className="flex min-w-0 flex-[162] flex-col gap-pack *:flex-1">
          {points}
          {date}
        </div>
      ) : null}
    </div>
  )
}

function Tile(props: { label: string; aside?: string; className: string; children: ReactNode }) {
  return (
    <section
      aria-label={props.label}
      className={cn('flex min-h-32 min-w-0 flex-col justify-between gap-4 rounded-card p-[18px]', props.className)}
    >
      <div className="flex justify-between gap-2 text-body font-semibold">
        <h3>{props.label}</h3>
        {props.aside ? <span>{props.aside}</span> : null}
      </div>
      {props.children}
    </section>
  )
}

/** With up to this many steps each one is a block; more become a bar. */
const MAX_BLOCKS = 4

function StepsTile({ goal }: { goal: Goal }) {
  const total = goal.steps.length
  const done = goal.steps_done.filter(Boolean).length
  const figure = (
    <p className="font-display text-figure" role="img" aria-label={t('{done} of {total} steps done', { done, total })}>
      {done}/{total}
    </p>
  )
  const box = cn('flex min-w-0 flex-[188] rounded-card', tones.aqua.card)
  if (total > MAX_BLOCKS) {
    return (
      <section aria-label={t('Steps')} className={cn(box, 'flex-col justify-between p-[18px]')}>
        <h3 className="text-body font-semibold">{t('Steps')}</h3>
        <div className="flex flex-col gap-5">
          {figure}
          <ProgressBar label={t('Steps done')} value={done} max={total} />
        </div>
      </section>
    )
  }
  return (
    <section aria-label={t('Steps')} className={cn(box, 'justify-between gap-2 p-3.5 pl-[18px]')}>
      <div className="flex flex-col justify-between pt-1 pb-1.5">
        <h3 className="text-body font-semibold">{t('Steps')}</h3>
        {figure}
      </div>
      {/* Fills from the bottom up, like the count next to it. */}
      <div aria-hidden="true" className="flex w-[60px] shrink-0 flex-col gap-[5px]">
        {goal.steps.map((_, i) => {
          const filled = i >= total - done
          return (
            <span
              key={i}
              className={cn(
                'flex flex-1 items-center justify-center rounded-3xl border-[1.5px] border-onyx',
                filled && 'bg-onyx text-lime',
              )}
            >
              {filled ? <Check size={18} strokeWidth={2.5} /> : null}
            </span>
          )
        })}
      </div>
    </section>
  )
}
