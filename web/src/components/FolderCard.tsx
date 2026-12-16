import { Link } from 'react-router'
import type { Folder } from '../api/types'
import { plural } from '../lib/format'

export function FolderCard({ folder }: { folder: Folder }) {
  return (
    <Link
      to={`/folders/${folder.id}`}
      className="flex aspect-[4/3] flex-col justify-between rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 hover:ring-brand/40"
    >
      <span className="text-2xl" aria-hidden="true">
        📁
      </span>
      <div>
        <p className="truncate font-medium text-slate-900">{folder.name}</p>
        <p className="text-xs text-slate-500">{plural(folder.goal_count, 'goal')}</p>
      </div>
    </Link>
  )
}
