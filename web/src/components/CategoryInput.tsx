import { useId, useState } from 'react'
import { useCategories } from '../api/hooks/goals'
import { categoryKey, categoryLabel, withStandard } from '../lib/categories'
import { Input } from './Input'
import { t } from '../lib/i18n'

type Props = { value: string; onChange: (value: string) => void }

/** A free-text category with the standard and the user's own categories as suggestions. */
export function CategoryInput({ value, onChange }: Props) {
  const categories = useCategories()
  const listId = useId()
  // What is typed stays as it is, though a standard category is kept by its English name.
  const [typed, setTyped] = useState(() => categoryLabel(value))
  const text = categoryKey(typed) === value ? typed : categoryLabel(value)
  return (
    <>
      <Input
        label={t('Category')}
        placeholder={t('Health, Career, Learning…')}
        maxLength={60}
        list={listId}
        value={text}
        onChange={(e) => {
          setTyped(e.target.value)
          onChange(categoryKey(e.target.value))
        }}
      />
      <datalist id={listId}>
        {withStandard(categories.data).map((c) => (
          <option key={c} value={categoryLabel(c)} />
        ))}
      </datalist>
    </>
  )
}
