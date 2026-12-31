import { useState, type ReactNode } from 'react'
import { CategoryIcon } from '../../components/CategoryIcon'
import { Chip } from '../../components/Chip'
import { Sheet } from '../../components/Sheet'
import { defaultFilters, pointsOptions, sameCategory, statusOptions, type GoalFilters } from '../../lib/goalFilters'
import { categoryLabel } from '../../lib/categories'
import { t } from '../../lib/i18n'

type Props = {
  open: boolean
  filters: GoalFilters
  categories: string[]
  onApply: (f: GoalFilters) => void
  onClose: () => void
}

export function FilterSheet({ open, onClose, ...form }: Props) {
  return (
    <Sheet open={open} title={t('Filters')} onClose={onClose}>
      {/* Mounted only while open: closing forgets the choices not applied. */}
      <FilterForm {...form} />
    </Sheet>
  )
}

function FilterForm({ filters, categories, onApply }: Omit<Props, 'open' | 'onClose'>) {
  const [draft, setDraft] = useState(filters)
  const isOn = (c: string) => draft.categories.some((k) => sameCategory(k, c))
  const toggle = (c: string) =>
    setDraft({
      ...draft,
      categories: isOn(c) ? draft.categories.filter((k) => !sameCategory(k, c)) : [...draft.categories, c],
    })
  return (
    <>
      <Section title={t('Status')}>
        {statusOptions.map((o) => (
          <Chip
            key={o.value}
            selected={draft.status === o.value}
            onClick={() => setDraft({ ...draft, status: o.value })}
          >
            {t(o.label)}
          </Chip>
        ))}
      </Section>
      <Section title={t('Points')}>
        {pointsOptions.map((o) => (
          <Chip
            key={o.value}
            selected={draft.points === o.value}
            onClick={() => setDraft({ ...draft, points: o.value })}
          >
            {t(o.label)}
          </Chip>
        ))}
      </Section>
      <Section title={t('Category')}>
        <Chip selected={draft.categories.length === 0} onClick={() => setDraft({ ...draft, categories: [] })}>
          {t('Every category')}
        </Chip>
        {categories.map((c) => (
          <Chip key={c} selected={isOn(c)} onClick={() => toggle(c)} icon={<CategoryIcon category={c} />}>
            {categoryLabel(c)}
          </Chip>
        ))}
      </Section>
      <div className="mt-6 flex gap-pack">
        <button
          type="button"
          onClick={() => setDraft(defaultFilters)}
          className="h-[58px] flex-[124] rounded-full border-[1.5px] border-onyx text-action font-bold transition active:scale-97"
        >
          {t('Reset')}
        </button>
        <button
          type="button"
          onClick={() => onApply(draft)}
          className="h-[58px] flex-[218] rounded-full bg-onyx text-action font-bold text-white transition active:scale-97"
        >
          {t('Show goals')}
        </button>
      </div>
    </>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section
      role="group"
      aria-label={title}
      className="border-onyx/45 [section+&]:mt-[18px] [section+&]:border-t-2 [section+&]:border-dotted [section+&]:pt-5"
    >
      <h3 className="mb-3 font-display text-section">{title}</h3>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </section>
  )
}
