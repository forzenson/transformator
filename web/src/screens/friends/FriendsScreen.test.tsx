import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import type { FriendLists, ListedPerson, Relation } from '../../api/types'
import { mockFetch, type Routes } from '../../test/fetch'
import { friend, friendLists, userFixture } from '../../test/fixtures'
import { renderApp } from '../../test/renderApp'

const bob = friend({ points: 120 })
const cat = friend({ id: 'u3', display_name: 'Cat', username: 'cat_77' })

/** The app at `path` with these lists, which a test may change. */
function open(path: string, lists: FriendLists, routes: Routes = {}) {
  mockFetch({
    'GET /api/me': { body: userFixture() },
    'GET /api/goal-requests': { body: { requests: [] } },
    'GET /api/friends': () => ({ body: lists }),
    ...routes,
  })
  return renderApp(path, { token: 't' })
}

it('lists friends, finds one by username and removes one after asking', async () => {
  const lists = friendLists({ friends: [bob, cat] })
  open('/friends', lists, {
    'DELETE /api/friends/u2': () => {
      lists.friends = [cat]
      return { status: 204 }
    },
  })
  const list = await screen.findByRole('list', { name: 'Friends' })
  expect(within(list).getByRole('link', { name: 'Bob' })).toHaveAttribute('href', '/rating/u2')
  expect(within(list).getByText('Cool Guy')).toBeInTheDocument()

  const find = screen.getByLabelText('Find a friend')
  await userEvent.type(find, '@cat_')
  expect(within(list).getAllByRole('listitem')).toHaveLength(1)
  await userEvent.clear(find)

  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
  await userEvent.click(screen.getByRole('button', { name: 'More about Bob' }))
  const menu = screen.getByRole('dialog', { name: 'Bob' })
  await userEvent.click(within(menu).getByRole('button', { name: 'Remove friend' }))
  expect(lists.friends).toHaveLength(2)
  confirm.mockReturnValue(true)
  await userEvent.click(within(menu).getByRole('button', { name: 'Remove friend' }))
  await waitFor(() => expect(screen.queryByRole('link', { name: 'Bob' })).not.toBeInTheDocument())
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

it('does not open the menu of a friend who left the list and came back', async () => {
  const lists = friendLists({ friends: [bob] })
  const { queryClient } = open('/friends', lists)
  await userEvent.click(await screen.findByRole('button', { name: 'More about Bob' }))
  for (const friends of [[], [bob]]) {
    lists.friends = friends
    await act(() => queryClient.invalidateQueries())
    if (friends.length) await screen.findByRole('link', { name: 'Bob' })
    else await screen.findByText('No friends yet')
  }
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

it('says so when a friend link has no username', async () => {
  open('/add/@', friendLists({}))
  expect(await screen.findByText('Nobody found')).toBeInTheDocument()
})

it('shows new requests on the Profile and accepts one', async () => {
  const lists = friendLists({ incoming: [bob], outgoing: [cat] })
  open('/profile', lists, {
    'GET /api/rating': { body: { participants: [] } },
    'POST /api/friends/u2/accept': () => {
      lists.incoming = []
      lists.friends = [bob]
      return { status: 204 }
    },
  })
  await userEvent.click(await screen.findByRole('link', { name: /Friends.*1 new request/ }))
  const list = await screen.findByRole('list', { name: 'Requests' })
  expect(within(list).getByRole('button', { name: 'Take back the request to Cat' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /Profile.*1 to answer/ })).toBeInTheDocument()
  await userEvent.click(within(list).getByRole('button', { name: 'Accept Bob' }))
  await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(1))
  await userEvent.click(screen.getByRole('button', { name: 'Friends' }))
  expect(await screen.findByRole('link', { name: 'Bob' })).toBeInTheDocument()
})

it('blocks someone who asks, and unblocks them', async () => {
  const lists = friendLists({ incoming: [bob] })
  open('/friends?tab=requests', lists, {
    'PUT /api/blocks/u2': () => {
      lists.incoming = []
      lists.blocked = [bob]
      return { status: 204 }
    },
    'DELETE /api/blocks/u2': () => {
      lists.blocked = []
      return { status: 204 }
    },
  })
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  await userEvent.click(await screen.findByRole('button', { name: 'Block Bob' }))
  await waitFor(() => expect(screen.queryByText('Bob')).not.toBeInTheDocument())
  await userEvent.click(screen.getByRole('button', { name: 'Blocked' }))
  await userEvent.click(await screen.findByRole('button', { name: 'Unblock Bob' }))
  await waitFor(() => expect(screen.queryByText('Bob')).not.toBeInTheDocument())
})

it('adds a friend by a pasted link', async () => {
  let relation: Relation = 'none'
  const asked = vi.fn()
  open('/friends', friendLists(), {
    'GET /api/users/cat_77': () => ({ body: { person: cat, username: 'cat_77', relation } }),
    'POST /api/friends': (body) => {
      asked(body)
      relation = 'outgoing'
      return { status: 204 }
    },
  })
  // With no friends the screen says what they are for and offers to add one.
  const [first] = await screen.findAllByRole('button', { name: 'Add friend' })
  await userEvent.click(first!)
  const sheet = screen.getByRole('dialog', { name: 'Add friend' })
  expect(await within(sheet).findByText(/\/add\/ann$/)).toBeInTheDocument()
  await userEvent.type(
    within(sheet).getByLabelText('Or a username or friend link'),
    'https://transformator.live/add/Cat_77',
  )
  await userEvent.click(within(sheet).getByRole('button', { name: 'Find' }))
  await userEvent.click(await within(sheet).findByRole('button', { name: 'Add friend' }))
  await waitFor(() => expect(within(sheet).queryByRole('button', { name: 'Add friend' })).not.toBeInTheDocument())
  expect(asked).toHaveBeenCalledWith({ user_id: 'u3' })
})

it('adds a friend picked from the participants', async () => {
  const dan = { id: 'u4', display_name: 'Dan', avatar_url: '' }
  const people: ListedPerson[] = [
    { person: { id: 'u3', display_name: 'Cat', avatar_url: '' }, relation: 'none' },
    { person: dan, relation: 'incoming' },
  ]
  const asked = vi.fn()
  open('/friends?add', friendLists(), {
    'GET /api/people': () => ({ body: { people } }),
    'POST /api/friends': (body) => {
      asked(body)
      people[0]!.relation = 'outgoing'
      return { status: 204 }
    },
    'POST /api/friends/u4/accept': () => {
      people.pop()
      return { status: 204 }
    },
  })
  const sheet = await screen.findByRole('dialog', { name: 'Add friend' })
  await userEvent.click(within(sheet).getByRole('button', { name: 'Choose a participant' }))
  const list = await within(sheet).findByRole('list', { name: 'Participants' })
  expect(within(list).getByRole('button', { name: 'Accept Dan' })).toBeInTheDocument()
  await userEvent.type(within(sheet).getByLabelText('Find by name'), 'ca')
  expect(within(list).getAllByRole('listitem')).toHaveLength(1)
  await userEvent.click(within(list).getByRole('button', { name: 'Add Cat' }))
  expect(await within(list).findByText('Request sent')).toBeInTheDocument()
  expect(asked).toHaveBeenCalledWith({ user_id: 'u3' })
  expect(sheet).toContainElement(document.activeElement as HTMLElement)

  // Accepting the only one found leaves no list, but what happened is said and the focus stays.
  const find = within(sheet).getByLabelText('Find by name')
  await userEvent.clear(find)
  await userEvent.type(find, 'dan')
  await userEvent.click(within(sheet).getByRole('button', { name: 'Accept Dan' }))
  expect(await within(sheet).findByText(/You and Dan are friends/)).toBeInTheDocument()
  await waitFor(() => expect(within(sheet).queryByRole('list')).not.toBeInTheDocument())
  expect(sheet).toContainElement(document.activeElement as HTMLElement)
})

it('says why a person who can no longer be added left the list', async () => {
  let people: ListedPerson[] = [{ person: { id: 'u4', display_name: 'Dan', avatar_url: '' }, relation: 'incoming' }]
  open('/friends?add', friendLists(), {
    'GET /api/people': () => ({ body: { people } }),
    'POST /api/friends/u4/accept': () => {
      people = []
      return { status: 404, body: { error: { code: 'not_found', message: 'this request is no longer open' } } }
    },
  })
  const sheet = await screen.findByRole('dialog', { name: 'Add friend' })
  await userEvent.click(within(sheet).getByRole('button', { name: 'Choose a participant' }))
  await userEvent.click(await within(sheet).findByRole('button', { name: 'Accept Dan' }))
  expect(await within(sheet).findByRole('alert')).toBeInTheDocument()
  expect(within(sheet).queryByRole('list')).not.toBeInTheDocument()
})

it('opens a friend link after signing in', async () => {
  mockFetch({ 'GET /api/config': { body: { google_client_id: '', dev_login_enabled: false } } })
  const { router } = renderApp('/add/cat_77')
  await waitFor(() => expect(router.state.location.pathname).toBe('/sign-in'))
  expect(new URLSearchParams(router.state.location.search).get('from')).toBe('/add/cat_77')
})
