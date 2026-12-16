# Screens

The web app is a mobile-first React PWA in `web/` (Vite, React 19, TypeScript,
react-router, TanStack Query, Tailwind v4). It talks to the API in
[api.md](api.md) on the same origin; in dev Vite proxies `/api` and `/healthz`
to `localhost:8080`.

```
web/src/
  app/         App (providers), routes.tsx (every route), router.ts, AppShell (tab bar), queryClient
  api/         client.ts (fetch + ApiError), types.ts (mirror of api.md), keys.ts, hooks/<resource>.ts
  auth/        token storage (localStorage), AuthProvider, useAuth, RequireAuth
  components/  small shared UI: Button, Input, Sheet, States, PageHeader, GoalCard, FolderCard, ShareButton…
  screens/     one folder per area; a screen is a component a route renders
  lib/         formatting helpers
  test/        fetch mock, renderApp (the real routes in a memory router), fixtures
```

Every screen has a loading, an empty and an error state. Signed-in screens sit
inside the `AppShell` (bottom tabs Chat, Goals, Folders, Profile); the sign-in
and shared-link pages do not. A 401 from any call drops the token and sends the
user to `/sign-in?from=<where they were>`.

Screenshots from a real run are in [screenshots/](screenshots/).

## Sign in — `/sign-in`

`screens/SignInScreen.tsx`. A display name and Continue; says plainly that this
is a dev sign-in. Returns to `?from=` after.

- API: `POST /api/auth/dev-login` (`useDevLogin`), then the user goes straight
  into the `me` cache.
- TODO: real sign-in (e.g. Google) once the API has it; remove the dev notice.
  Every dev sign-in creates a new user, so signing out loses access to your data.

## Chat — `/` and `/chat/:conversationId`

`screens/chat/ConversationsScreen.tsx`: the conversations, newest first, and
New chat. `screens/chat/ConversationScreen.tsx`: the thread, message bubbles,
the composer pinned to the bottom (Enter sends, Shift+Enter new line). While a
message is in flight the user's bubble shows faded with "Assistant is
thinking…". When the reply created goals, a "Goal created" card per goal sits
under the reply and links to the goal.

- API: `GET/POST /api/conversations` (`useConversations`,
  `useCreateConversation`), `GET/POST /api/conversations/{id}/messages`
  (`useMessages`, `useSendMessage`). Sending refreshes the conversation list
  (the first message titles it) and, when goals were created, goals and folders
  (the assistant may file them into a new folder).
- TODO: the created-goal cards are known only from the POST answer, kept in the
  query cache (`useCreatedGoals`) for the session; after a reload they are gone,
  because `GET …/messages` does not say which goals a message created. The API
  would need e.g. `created_goal_ids` on assistant messages. Also: streaming
  replies, retry of a failed send, rename/delete conversation (no API yet).

## Goals — `/goals?status=active|done|archived|all`

`screens/goals/GoalsScreen.tsx`. Filter chips (Active by default; the filter is
in the URL), goal cards, Add goal opens `AddGoalSheet` (title, description,
target date, folder).

- API: `GET /api/goals` (`useGoals`, filtered on the client), `POST /api/goals`
  (`useCreateGoal`), `GET /api/folders` for the folder select.
- TODO: search, sort, showing the folder name on cards, pull to refresh.

## Goal — `/goals/:goalId`

`screens/goals/GoalDetailScreen.tsx`. Status toggle (Active / Done / Archived,
saved at once), title / description / target date with Save changes, folder
select (saved at once), Share read-only link, Delete (confirm).

- API: `GET/PATCH/DELETE /api/goals/{id}` (`useGoal`, `useUpdateGoal`,
  `useDeleteGoal`), `GET /api/folders`, `POST/DELETE /api/shares`. Every goal
  change refreshes the goal list and folders (counts).
- TODO: the form is keyed on `updated_at`, so a status or folder change resets
  unsaved text edits; "New folder…" from the folder select; a nicer confirm than
  `window.confirm`; the chat message that created the goal.

## Folders — `/folders` and `/folders/:folderId`

`screens/folders/FoldersScreen.tsx`: a two-column grid with goal counts, New
folder (sheet). `screens/folders/FolderDetailScreen.tsx`: its goals, Add goal
(pre-filed into the folder), Rename (sheet), Share read-only link, Delete
(confirm; its goals stay, without a folder). `FolderNameSheet` serves create and
rename.

- API: `GET/POST /api/folders`, `GET/PATCH/DELETE /api/folders/{id}`
  (`useFolders`, `useCreateFolder`, `useFolder`, `useRenameFolder`,
  `useDeleteFolder`), `POST/DELETE /api/shares`.
- TODO: folder names are not unique in the API (two "Health" folders are
  possible; the assistant files into the oldest); reorder, icons/colours.

## Shared link — `/s/:token`

`screens/shared/SharedViewScreen.tsx`. Public, no sign-in, no tab bar. "Shared
by <owner>", then the goal, or the folder with its goals, as read-only cards. A
404 shows "This link no longer works" (revoked or never existed).

- API: `GET /api/public/shares/{token}` (`usePublicShare`, sent without the
  token, 404 not retried).
- TODO: Open Graph tags for link previews (needs the server to render them);
  hide archived goals in shared folders if that is wanted (the API returns all).

## Profile — `/profile`

`screens/profile/ProfileScreen.tsx`. Name, Sign out, app version (from
`web/package.json`).

- API: `GET /api/me` (`useMe`).
- TODO: edit name, list and revoke the user's share links (no list endpoint
  yet; `ShareButton` can revoke only the link it just made), delete account.

## Where to add things

**A new screen.** Create `src/screens/<area>/<Name>Screen.tsx`, start it with
`<PageHeader title=… back=…/>`, render `Loading` / `ErrorState` / `EmptyState`
from `components/States` for the three states, and add a route in
`src/app/routes.tsx`: inside the `AppShell` children for a signed-in screen
with the tab bar, at the top level for a public one. A new tab goes into the
`tabs` array in `src/app/AppShell.tsx`.

**A new API call.** Add the shapes to `src/api/types.ts` (and to
`docs/api.md`, which it mirrors), a key to `src/api/keys.ts`, and a hook to
`src/api/hooks/<resource>.ts` built on `request()` from `src/api/client.ts`.
Queries pass `signal`; mutations either write the answer into the cache
(`setQueryData`) or invalidate what they change; say which in a comment when it
is not obvious. Re-export new hook files from `src/api/index.ts`. Never call
`fetch` from a screen.

**A new component.** Put shared, data-free UI in `src/components/` (one
component per file, props typed, Tailwind classes; the brand colour is
`brand`/`brand-dark` from `src/index.css`). A component used by one screen
stays next to that screen (e.g. `AddGoalSheet`, `FolderNameSheet`). Helpers
that are not components go to `src/lib/` (fast refresh wants component files to
export only components).

**Tests.** `npm test` (Vitest, jsdom). Mock `fetch` with `mockFetch` from
`src/test/fetch.ts` and render the real app at a path with `renderApp` from
`src/test/renderApp.tsx`; do not mock React Query.

**Icons.** Edit the SVG in `web/scripts/make-icons.mjs` and run
`npm run icons`; commit the files in `web/public/`.

## Open product questions

- Folder names are not unique (not even ignoring case); the assistant files a
  goal into the oldest folder with a matching name.
- A shared folder also shows its archived goals.
- There is no endpoint listing a user's shares, so the UI can revoke only the
  link it just created.
- `GET /api/conversations/{id}/messages` does not say which goals a message
  created, so the "Goal created" cards are gone after a reload.
