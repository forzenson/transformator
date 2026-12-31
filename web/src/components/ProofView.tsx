import { useState } from 'react'
import { useProofPhoto } from '../api/hooks/goals'
import type { Proof } from '../api/types'
import { BlobImage } from './BlobImage'
import { t } from '../lib/i18n'

type Props = { goalId: string; proof: Proof; title?: string; by?: string; tapToLoad?: boolean }

/**
 * The proof of a finished goal: the participant's text and, when there is one,
 * the photo. With tapToLoad (Rating cards) the photo loads only on a tap, so a
 * long card does not download every photo on mobile data.
 * `by` is whose it is, for a shared goal.
 */
export function ProofView({ goalId, proof, title = t('Proof'), by, tapToLoad = false }: Props) {
  const [wanted, setWanted] = useState(!tapToLoad)
  const photo = useProofPhoto(goalId, by, proof.has_photo && wanted)
  return (
    <div className="flex flex-col gap-2 rounded-field bg-aqua p-4 text-onyx" data-testid="proof">
      <p className="font-display text-badge">{title}</p>
      <p className="text-body font-medium wrap-break-word whitespace-pre-wrap">{proof.text}</p>
      {proof.has_photo ? (
        !wanted ? (
          <button
            type="button"
            className="min-h-11 self-start text-body font-bold underline underline-offset-4"
            onClick={() => setWanted(true)}
          >
            {t('Show photo')}
          </button>
        ) : photo.data ? (
          <BlobImage blob={photo.data} alt={t('Proof')} className="max-h-80 w-full rounded-2xl object-contain" />
        ) : photo.isError ? (
          <p className="text-body font-medium opacity-72">{t('The photo could not be loaded.')}</p>
        ) : (
          <p className="text-body font-medium opacity-72">{t('Loading photo…')}</p>
        )
      ) : null}
    </div>
  )
}
