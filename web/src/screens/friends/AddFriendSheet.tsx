import { Sheet } from '../../components/Sheet'
import { PickPerson } from './PickPerson'

export function AddFriendSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} title="Add friend" onClose={onClose}>
      {/* Mounted only while open, so it starts anew each time. */}
      <PickPerson />
    </Sheet>
  )
}
