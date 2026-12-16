import { useState, type FormEvent } from 'react'
import { Button } from '../../components/Button'
import { Input } from '../../components/Input'
import { Sheet } from '../../components/Sheet'
import { ErrorText } from '../../components/States'

type Props = {
  open: boolean
  title: string
  submitLabel: string
  initialName?: string
  pending: boolean
  error: unknown
  onSubmit: (name: string) => void
  onClose: () => void
}

/** One name field: used to create and to rename a folder. */
export function FolderNameSheet({ open, title, onClose, ...form }: Props) {
  return (
    <Sheet open={open} title={title} onClose={onClose}>
      <NameForm {...form} />
    </Sheet>
  )
}

function NameForm({ submitLabel, initialName = '', pending, error, onSubmit }: Omit<Props, 'open' | 'title' | 'onClose'>) {
  const [name, setName] = useState(initialName)
  const submit = (e: FormEvent) => {
    e.preventDefault()
    onSubmit(name.trim())
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <Input label="Name" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      <ErrorText error={error} />
      <Button type="submit" block loading={pending} disabled={!name.trim()}>
        {submitLabel}
      </Button>
    </form>
  )
}
