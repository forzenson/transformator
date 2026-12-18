import { useId } from 'react'
import { useCategories } from '../api/hooks/goals'
import { withStandard } from '../lib/categories'
import { Input } from './Input'

type Props = { value: string; onChange: (value: string) => void }

/** A free-text category with the standard and the user's own categories as suggestions. */
export function CategoryInput({ value, onChange }: Props) {
  const categories = useCategories()
  const listId = useId()
  return (
    <>
      <Input
        label="Category"
        placeholder="Health, Career, Learning…"
        maxLength={60}
        list={listId}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <datalist id={listId}>
        {withStandard(categories.data).map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
    </>
  )
}
