import { useState } from 'react'
import { useCreateFolder, useFolders } from '../../api/hooks/folders'
import { Button } from '../../components/Button'
import { FolderCard } from '../../components/FolderCard'
import { PageHeader } from '../../components/PageHeader'
import { EmptyState, ErrorState, Loading } from '../../components/States'
import { FolderNameSheet } from './FolderNameSheet'

export function FoldersScreen() {
  const folders = useFolders()
  const create = useCreateFolder()
  const [creating, setCreating] = useState(false)

  const close = () => {
    setCreating(false)
    create.reset()
  }

  return (
    <>
      <PageHeader
        title="Folders"
        actions={
          <Button onClick={() => setCreating(true)} className="min-h-9 px-3">
            New folder
          </Button>
        }
      />
      <div className="p-4">
        {folders.isPending ? (
          <Loading />
        ) : folders.isError ? (
          <ErrorState error={folders.error} onRetry={() => folders.refetch()} />
        ) : folders.data.length === 0 ? (
          <EmptyState title="No folders yet">
            Group goals into folders, e.g. Health or Work. The assistant also files goals into folders.
          </EmptyState>
        ) : (
          <ul className="grid grid-cols-2 gap-3">
            {folders.data.map((f) => (
              <li key={f.id}>
                <FolderCard folder={f} />
              </li>
            ))}
          </ul>
        )}
      </div>
      <FolderNameSheet
        open={creating}
        title="New folder"
        submitLabel="Create folder"
        pending={create.isPending}
        error={create.error}
        onSubmit={(name) => create.mutate(name, { onSuccess: close })}
        onClose={close}
      />
    </>
  )
}
