import { useState, type FormEvent } from 'react'
import { useCreateGoal } from '../../api/hooks/goals'
import { Button } from '../../components/Button'
import { CategoryInput } from '../../components/CategoryInput'
import { Input, TextArea } from '../../components/Input'
import { Sheet } from '../../components/Sheet'
import { ErrorText } from '../../components/States'

type Props = { open: boolean; onClose: () => void; category?: string }

export function AddGoalSheet({ open, onClose, category }: Props) {
  return (
    <Sheet open={open} title="New goal" onClose={onClose}>
      {/* Mounted only while open, so the form starts empty each time. */}
      <AddGoalForm onDone={onClose} initialCategory={category} />
    </Sheet>
  )
}

function AddGoalForm({ onDone, initialCategory = '' }: { onDone: () => void; initialCategory?: string }) {
  const create = useCreateGoal()
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [targetDate, setTargetDate] = useState('')
  const [category, setCategory] = useState(initialCategory)

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    create.mutate(
      {
        title: title.trim(),
        description: description.trim(),
        target_date: targetDate || null,
        category: category.trim(),
      },
      { onSuccess: onDone },
    )
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      <Input
        label="Title"
        required
        maxLength={200}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        autoFocus
      />
      <TextArea label="Description" value={description} onChange={(e) => setDescription(e.target.value)} />
      <Input label="Target date" type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
      <CategoryInput value={category} onChange={setCategory} />
      <p className="text-body font-medium opacity-72">
        Goals added here earn no points. To score one in the Rating, set it with the Coach.
      </p>
      <ErrorText error={create.error} />
      <Button type="submit" block loading={create.isPending} disabled={!title.trim()}>
        Add goal
      </Button>
    </form>
  )
}
