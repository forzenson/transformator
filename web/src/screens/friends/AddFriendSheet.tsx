import { Sheet } from '../../components/Sheet'
import { PickPerson } from './PickPerson'
import { t } from '../../lib/i18n'

export function AddFriendSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} title={t('Add friend')} onClose={onClose}>
      {/* Mounted only while open, so it starts anew each time. */}
      <PickPerson />
    </Sheet>
  )
}
