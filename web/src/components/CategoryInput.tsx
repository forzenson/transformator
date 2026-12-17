import { useId } from 'react'
import { useCategories } from '../api/hooks/goals'
import { Input } from './Input'

type Props = { value: string; onChange: (value: string) => void }

/** A free-text category with the user's existing categories as suggestions. */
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
        {categories.data?.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
    </>
  )
}
