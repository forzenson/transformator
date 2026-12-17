import { useState } from 'react'
import { useProofPhoto } from '../api/hooks/goals'
import type { Proof } from '../api/types'
import { BlobImage } from './BlobImage'

/**
 * The proof of a finished goal: the participant's text and, when there is one,
 * the photo. With tapToLoad (Rating cards) the photo loads only on a tap, so a
 * long card does not download every photo on mobile data.
 */
export function ProofView({ goalId, proof, tapToLoad = false }: { goalId: string; proof: Proof; tapToLoad?: boolean }) {
  const [wanted, setWanted] = useState(!tapToLoad)
  const photo = useProofPhoto(goalId, proof.has_photo && wanted)
  return (
    <div className="flex flex-col gap-2 rounded-xl bg-emerald-50 p-3" data-testid="proof">
      <p className="text-xs font-semibold tracking-wide text-emerald-800 uppercase">Proof</p>
      <p className="text-sm whitespace-pre-wrap text-slate-800">{proof.text}</p>
      {proof.has_photo ? (
        !wanted ? (
          <button
            type="button"
            className="self-start text-sm font-medium text-emerald-800 underline"
            onClick={() => setWanted(true)}
          >
            Show photo
          </button>
        ) : photo.data ? (
          <BlobImage blob={photo.data} alt="Proof" className="max-h-80 w-full rounded-lg object-contain" />
        ) : photo.isError ? (
          <p className="text-xs text-slate-500">The photo could not be loaded.</p>
        ) : (
          <p className="text-xs text-slate-500">Loading photo…</p>
        )
      ) : null}
    </div>
  )
}
