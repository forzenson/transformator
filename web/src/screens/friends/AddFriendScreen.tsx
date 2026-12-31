import { useParams } from 'react-router'
import { Screen } from '../../components/Screen'
import { ScreenHeader } from '../../components/ScreenHeader'
import { cleanUsername } from '../../lib/username'
import { FoundPerson } from './FoundPerson'
import { t } from '../../lib/i18n'

/** Where a friend link leads. The app no longer hands them out; the ones sent earlier still work. */
export function AddFriendScreen() {
  const { username = '' } = useParams()
  return (
    <Screen tone="teal">
      <ScreenHeader title={t('Add friend')} back="/friends" />
      <FoundPerson username={cleanUsername(username)} />
    </Screen>
  )
}
