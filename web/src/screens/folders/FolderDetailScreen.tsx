import { useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { isApiError } from '../../api/client'
import { useDeleteFolder, useFolder, useRenameFolder } from '../../api/hooks/folders'
import { Button } from '../../components/Button'
import { GoalCard } from '../../components/GoalCard'
import { PageHeader } from '../../components/PageHeader'
import { ShareButton } from '../../components/ShareButton'
import { EmptyState, ErrorState, ErrorText, Loading } from '../../components/States'
import { plural } from '../../lib/format'
import { AddGoalSheet } from '../goals/AddGoalSheet'
import { FolderNameSheet } from './FolderNameSheet'

export function FolderDetailScreen() {
  const { folderId = '' } = useParams()
  const folder = useFolder(folderId)
  const rename = useRenameFolder(folderId)
  const remove = useDeleteFolder(folderId)
  const navigate = useNavigate()
  const [renaming, setRenaming] = useState(false)
  const [adding, setAdding] = useState(false)

  const closeRename = () => {
    setRenaming(false)
    rename.reset()
  }

  if (folder.isPending || folder.isError) {
    return (
      <>
        <PageHeader title="Folder" back="/folders" />
        {folder.isPending ? (
          <Loading />
        ) : isApiError(folder.error, 404) ? (
          <EmptyState title="Folder not found">It may have been deleted.</EmptyState>
        ) : (
          <ErrorState error={folder.error} onRetry={() => folder.refetch()} />
        )}
      </>
    )
  }

  const { folder: f, goals } = folder.data

  function onDelete() {
    if (!window.confirm(`Delete folder “${f.name}”? Its goals stay, without a folder.`)) return
    remove.mutate(undefined, { onSuccess: () => navigate('/folders', { replace: true }) })
  }

  return (
    <>
      <PageHeader
        title={f.name}
        back="/folders"
        actions={
          <Button variant="ghost" onClick={() => setRenaming(true)} className="min-h-9 px-3">
            Rename
          </Button>
        }
      />
      <div className="flex flex-col gap-4 p-4">
        <div className="flex items-center justify-between">
          <p className="text-sm text-slate-500">{plural(goals.length, 'goal')}</p>
          <Button variant="ghost" onClick={() => setAdding(true)} className="min-h-9 px-3">
            Add goal
          </Button>
        </div>
        {goals.length === 0 ? (
          <EmptyState title="No goals in this folder">Add one here, or move a goal in from its page.</EmptyState>
        ) : (
          <ul className="flex flex-col gap-3">
            {goals.map((g) => (
              <li key={g.id}>
                <GoalCard goal={g} to={`/goals/${g.id}`} />
              </li>
            ))}
          </ul>
        )}
        <ShareButton target={{ folder_id: f.id }} title={f.name} />
        <Button variant="danger" onClick={onDelete} loading={remove.isPending}>
          Delete folder
        </Button>
        <ErrorText error={remove.error} />
      </div>
      <FolderNameSheet
        open={renaming}
        title="Rename folder"
        submitLabel="Save"
        initialName={f.name}
        pending={rename.isPending}
        error={rename.error}
        onSubmit={(name) => rename.mutate(name, { onSuccess: closeRename })}
        onClose={closeRename}
      />
      <AddGoalSheet open={adding} onClose={() => setAdding(false)} folderId={f.id} />
    </>
  )
}
