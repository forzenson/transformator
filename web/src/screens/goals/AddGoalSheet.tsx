import { useState, type FormEvent } from 'react'
import { useFolders } from '../../api/hooks/folders'
import { useCreateGoal } from '../../api/hooks/goals'
import { Button } from '../../components/Button'
import { Input, Select, TextArea } from '../../components/Input'
import { Sheet } from '../../components/Sheet'
import { ErrorText } from '../../components/States'

type Props = { open: boolean; onClose: () => void; folderId?: string }

export function AddGoalSheet({ open, onClose, folderId }: Props) {
  return (
    <Sheet open={open} title="New goal" onClose={onClose}>
      {/* Mounted only while open, so the form starts empty each time. */}
      <AddGoalForm onDone={onClose} folderId={folderId} />
    </Sheet>
  )
}

function AddGoalForm({ onDone, folderId = '' }: { onDone: () => void; folderId?: string }) {
  const create = useCreateGoal()
  const folders = useFolders()
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [targetDate, setTargetDate] = useState('')
  const [folder, setFolder] = useState(folderId)

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    create.mutate(
      {
        title: title.trim(),
        description: description.trim(),
        target_date: targetDate || null,
        folder_id: folder || null,
      },
      { onSuccess: onDone },
    )
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      <Input label="Title" required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
      <TextArea label="Description" value={description} onChange={(e) => setDescription(e.target.value)} />
      <Input label="Target date" type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
      <Select label="Folder" value={folder} onChange={(e) => setFolder(e.target.value)}>
        <option value="">No folder</option>
        {folders.data?.map((f) => (
          <option key={f.id} value={f.id}>
            {f.name}
          </option>
        ))}
      </Select>
      <ErrorText error={create.error} />
      <Button type="submit" block loading={create.isPending} disabled={!title.trim()}>
        Add goal
      </Button>
    </form>
  )
}
