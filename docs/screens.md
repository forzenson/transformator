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
  components/  small shared UI: Button, Input, Sheet, States, Screen, ScreenHeader, Card, GoalCard, CategoryInput, Avatar…
  screens/     one folder per area; a screen is a component a route renders
  lib/         formatting helpers
  test/        fetch mock, renderApp (the real routes in a memory router), fixtures
```

Every screen has a loading, an empty and an error state. Signed-in screens sit
inside the `AppShell` (bottom tabs Coach, My Goals, Rating, Profile); the sign-in
page does not. A 401 from any call drops the token and sends the
user to `/sign-in?from=<where they were>`.

Canvas colours: Coach aqua, My Goals onyx, a goal its category's colour, Rating
green yellow, Profile and How it works teal. A tapped goal card grows into its
screen (view transitions, off with reduced motion). What arrives moves in with
`animate-rise` (chat messages, created goals), a `Sheet` slides in and away, a toast
fades in and out (`lib/leave.ts` plays the way out of what React has removed), one lime
marker slides between the tabs, links and Back between a list and its screens are view transitions, and a goal
that becomes done while open gets a `Celebration`. Keep motion to 150–250 ms and
check `lessMotion()` where CSS cannot.

Screenshots from a real run are in [screenshots/](screenshots/).

## Sign in — `/sign-in`

`screens/SignInScreen.tsx`. Asks the server which methods are on
(`GET /api/config`): Google's own "Continue with Google" button
(`auth/GoogleButton.tsx`, Google Identity Services, popup) when
`GOOGLE_CLIENT_ID` is set; then "or with email": email and password, Sign in,
or "New here? Create an account" which adds a name (`auth/EmailSignIn.tsx`);
the dev form (a name and Continue) only when `DEV_LOGIN_ENABLED=true`. Returns
to `?from=` after.

- API: `GET /api/config` (`usePublicConfig`), `POST /api/auth/google`
  (`useGoogleLogin`), `POST /api/auth/login` (`usePasswordLogin`),
  `POST /api/auth/register` (`useRegister`), `POST /api/auth/dev-login` (`useDevLogin`); then the user
  goes straight into the `me` cache.
- Dev sign-in creates a new user every time, so signing out loses access to
  that user's data; keep it off in production.

The language switch (EN, RU, UA: `components/LanguageSwitch.tsx`) is above the
form and in the Profile. See "Texts and languages" below.

## Coach (chat) — `/` and `/chat/:conversationId`

`screens/chat/ConversationsScreen.tsx`: the conversations, newest first, and
New chat. `screens/chat/ConversationScreen.tsx`: the thread, message bubbles,
the composer pinned to the bottom (Enter sends, Shift+Enter new line). The
coach's replies render as Markdown (`components/Markdown.tsx`, react-markdown,
loaded lazily; raw HTML and images are never rendered, a line break stays one). Send empties the composer at once and
shows the message with "Coach is typing…"; a failed send keeps the message in
the thread with the error, Retry and Edit (back into the composer); the server
forgets a message the coach failed to answer, so Retry then makes no copy. Send is off
while a message is in flight or failed (Retry or Edit it first), and a double
tap sends once. `ConversationRoute` gives each chat a fresh screen. Under the latest message, when it is a proposal (`proposal: true`), two
equal buttons (`answer`: black is only for what is selected) send "Yes, create goal" or "No, I want to change something", and `VisibilityPicker`
(Everyone, Friends, Only me, without explanations) sets who sees the goal, starting from the choice in the Profile;
a typed answer carries it too. When the
reply created goals, an "Achievement created · N pts" card per goal, with its
first steps and an Open goal button, sits under the reply.

Delete chat: a bin button on each row of the list and in the thread's header
moves the chat to Recently deleted at once (`lib/trashChat.ts`); a toast
(`lib/toast.ts`, `components/Toaster.tsx` in `AppShell`) offers Undo for six
seconds. From the thread it goes back to the list. "Recently deleted" under the
list opens `/chats/deleted` (`screens/chat/RecentlyDeletedScreen.tsx`): each
chat with the days left, Restore, and Delete for good (asks first,
`lib/confirmDelete.ts`). The server purges chats deleted 30 days ago every hour
(`PurgeDeletedConversations`, started in `cmd/api`). Goals created in a chat
always stay.

- API: `GET/POST /api/conversations` (`useConversations`,
  `useCreateConversation`), `DELETE /api/conversations/{id}`
  (`useDeleteConversation`; a 404 counts as deleted), `GET /api/conversations/deleted`
  (`useDeletedConversations`), `POST …/restore` (`useRestoreConversation`),
  `DELETE …/forever` (`useDeleteConversationForever`), `GET/POST /api/conversations/{id}/messages`
  (`useMessages`, `useSendMessage`). Sending refreshes the conversation list
  (the first message titles it) and, when goals were created, goals and
  categories (the assistant may set a new category).
- TODO: the created-goal cards are known only from the POST answer, kept in the
  query cache (`useCreatedGoals`) for the session; after a reload they are gone,
  because `GET …/messages` does not say which goals a message created. The API
  would need e.g. `created_goal_ids` on assistant messages. Also: streaming
  replies, rename a conversation (no API yet).

## Goals — `/goals?status=done|abandoned|all&points=with|without&category=…&category=…`

`screens/goals/GoalsScreen.tsx`, titled My Goals, with the number of goals
shown. One goal is an expanded card with tiles for steps, points and target
date (`GoalCardExpanded`); two or more are compact cards, the first full width,
the rest two in a row (three on a wide screen); a card whose longest word does
not fit takes the row alone. A card's colour comes from its category
(`lib/tones.ts`); the participant's own categories and none are white.

The filter icon opens `FilterSheet`: Status (Active by default), Points and
Category (several at once: the standard set in `lib/categories.ts` and the
user's own). Only Show goals applies the choices; Reset sets the defaults in the
sheet. What differs from the defaults is in the URL (`lib/goalFilters.ts`),
counted on the icon and listed above the goals, each removable. When nothing
matches, a card offers Reset filters. Add goal starts a new chat with the
Coach, who forms the goal and scores it; there is no form to add one by hand.

A goal past its target date (`checkingIn` in `lib/checkIn.ts`) stays active, comes first
and carries the badge Checking In. When the user comes in, on any tab, `app/CheckIns.tsx`
opens `CheckInSheet` for each such goal in turn: "How did it go?" with I did it (the proof
form with the day it was done), Need more time (a new date, half the points) and Let it go
(confirm). It keeps the goal until answered or closed, and never opens over another sheet
(`lib/openSheets.ts`). Closing puts the question off until the next day. The server moves a goal with no answer for
14 days to Abandoned (`internal/httpapi/check_in.go`, hourly).

Proposals to do a goal together (`GoalRequests`) are at the top: those to
answer (Do it together / Decline) first, then the user's own (Take back). The My
Goals tab carries a dot while one waits for an answer.

- API: `GET /api/goals` (`useGoals`, filtered on the client),
  `GET /api/categories` (`useCategories`), `POST /api/conversations`
  (`useCreateConversation`).
- TODO: search, sort, pull to refresh.

## Goal — `/goals/:goalId`

`screens/goals/GoalDetailScreen.tsx`. A points note (worth / earned / none).
An active goal has its steps (edit the text, add up to 10, remove; a checkbox
each and a progress bar), the title / description / target date / category
form and Save changes, the main button: it sends only what changed (asking first
only when points would drop; steps never drop them) and goes back to My Goals,
or just goes back when nothing changed. A tick on steps whose text is not being
edited is saved at once, in order; while one is being saved the steps can only be ticked (text, Remove, Add step and Save wait). Steps not being edited follow the server's (a refused tick, a partner's changes; a shared goal reloads every 15 s); when the partner changed steps being edited here, Save says so and a second Save keeps these. Mark as done (opens `CompleteGoalSheet`: proof text
required, photo optional, resized to 1280 px JPEG) and Abandon (confirm) are
secondary, below. A done or abandoned goal is read only: its steps with their
ticks (`components/GoalSteps.tsx`) and its proof (`components/ProofView.tsx`). A shared goal the user has finished shows the same while it waits for the other
person, with Finish without them (`useFinishAlone`) in `TogetherCard`; once the
partner has finished, only steps can change. `BonusBadge` (×1.5) marks what gives
more for doing it together.
Delete (confirm). Who sees this goal (`VisibilityPicker`, owner only, scored goals): a tap saves at once,
also on a done goal.

Past its target date the goal asks "How did it go?" here too, in place of the date field, Mark
as done and Abandon; one that moved to Abandoned unanswered (`expired`) offers I did it and
Need more time. In a shared goal only the owner can move the date or let go.

`TogetherCard` shows the partner, or lets the owner invite a friend (`Invite`
sheet: find by name) and see who was asked. A partner edits steps, may finish
the goal and may leave it; the rest is read only for them, and a goal of two
cannot be deleted unless abandoned.

- API: `GET/PATCH/DELETE /api/goals/{id}` (`useGoal`, `useUpdateGoal`,
  `useDeleteGoal`), `POST /api/goals/{id}/complete` (`useCompleteGoal`),
  `POST /api/goals/{id}/abandon` (`useAbandonGoal`), `POST /api/goals/{id}/extend` (`useExtendGoal`), `PUT /api/goals/{id}/visibility` (`useSetVisibility`).
  Together: `api/hooks/sharedGoals.ts`. Every goal change refreshes the goal list, categories and the Rating.
- TODO: a nicer confirm than `window.confirm`; the chat message that created
  the goal.

## Rating — `/rating` and `/rating/:userId`

`screens/rating/RatingScreen.tsx`: every participant with a scored goal, ranked by the
points of their done goals (the first three as large cards, the rest as rows; ties share a place, the
signed-in user marked "(you)"), each with a rank badge. Ranks come from points
(`lib/rank.ts`: 0–99 Newbie, 100–199 Cool Guy, 200–299 Pro, 300+ Expert;
`components/Rank.tsx`). `screens/rating/ParticipantScreen.tsx`: a
participant's card with the rank and a bar to the next one, place, points and the number of goals in progress,
then an In progress section (scored goals not yet done) and the
achievements (with proof; the photo loads on a tap). Only the goals the viewer
may see are there; when none is, the card says so. Each goal has big up
and poop counts; on someone else's a tap gives, switches or takes back your
reaction (`ReactionBar`, `useReact`). A friend's goal in progress without a partner has
Do it together, which asks its owner. `RelationAction` on the card adds the person
as a friend or says where that stands. A friend has a card even before a scored goal.
People who blocked each other are missing from each other's Rating; places do not move.

- API: `GET /api/rating` (`useRating`), `GET /api/rating/{id}`
  (`useParticipant`), `GET /api/goals/{id}/proof/photo` (`useProofPhoto`).
- TODO: periods (this month / all time), pagination.

## How it works — `/how-it-works`

`screens/help/HowItWorksScreen.tsx`, opened by "How it works" in the Profile
header, and once by itself right after an account is made (`new_user` in the
sign-in answer): then the video plays at once and Skip or Start goes on to where
the user was heading. A minute-long phone-size video (`web/public/how-it-works.mp4`,
not in the PWA precache, loads on demand) about the coach, what earns points and
the ranks, and the same in words. The video is
recorded from the real app with made-up data by `scripts/record-how-it-works.mjs`
(Playwright against `npm run build && npx vite preview`; every `/api` call is
answered by the script), then `ffmpeg -c:v libx264 -crf 28 -movflags +faststart`.
Record it again when the screens change.

## Profile — `/profile`

`screens/profile/ProfileScreen.tsx`. Photo (upload: cropped to a square and
resized to 256×256 JPEG in the page by `lib/avatar.ts`; Remove goes back to the
Google photo) and email (from Google); an optional form: name, username, country, city,
about, height, weight, age, gender (`sex` in the API), and who sees new
goals; the Garmin personal API key (password field; once saved
only "key ending in …1234", Replace and Remove), then "The coach sees" (a
summary of the activities and steps the coach gets, `GarminActivity`) or an
alert that Garmin refused the key; Apple Watch (`AppleWatchSection`: make a key, shown once, the steps to
set up the iPhone Shortcut, the last day it sent, Disconnect); Sign out, app version (from
`web/package.json`). The coach reads the filled-in profile and the Garmin and Apple Watch data.

A tap in the Language card changes the language at once.

Under the photo: my points and rank with a bar to the next rank (from
`GET /api/rating`; not in it yet means 0 points, Newbie).

- API: `GET /api/rating` (`useRating`, for my rank).
  Also: `GET/PATCH /api/me`, `PUT/DELETE /api/me/avatar`, `PUT/DELETE /api/me/garmin`,
  `GET /api/me/garmin/activity`, `GET/PUT/DELETE /api/me/apple` (`hooks/auth.ts`).
- TODO: delete account.

## Friends — `/friends?tab=requests|blocked` and `/add/:username`

`screens/friends/`. `FriendsBlock` on the Profile shows how many, a few faces and
the number of new requests (also a dot on the Profile tab), and opens
`FriendsScreen`: Add friend, then Friends (search by name or username; a tap
opens the person's card, ⋯ has Remove friend and Block, both ask first),
Requests (Accept / Decline / Block, or Take back one's own) and Blocked
(Unblock). `AddFriendSheet` (also opened by `?add`) is a drop-down of the
participants who are not friends yet (`PickPerson`, search by name): everyone who
can sign in, also those without a scored goal, who are not in the Rating. Friend
links, `/add/<username>` (`AddFriendScreen`), are no longer handed out, but those
sent earlier work; someone who is not signed in comes back to it after signing in.

- API: `hooks/friends.ts`. Every change refreshes friends, the Rating, goals and
  goal requests.

## Where to add things

**A new screen.** Create `src/screens/<area>/<Name>Screen.tsx`, start it with
`<Screen tone=…><ScreenHeader title=… back=…/>` (the canvas colour, then the big title;
`written` for a title people wrote), render `Loading` / `ErrorState` / `EmptyState`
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
component per file, props typed, Tailwind classes; colours, fonts, sizes and
radii only from the tokens in `src/index.css`, icons from `lucide-react`; the
text colour of each card colour is in `src/lib/tones.ts`). A component used by one screen
stays next to that screen (e.g. `FilterSheet`). Helpers
that are not components go to `src/lib/` (fast refresh wants component files to
export only components).

**Texts and languages.** The app speaks English, Russian and Ukrainian
(`src/lib/i18n.ts`): the one chosen in the switch, else the phone's, else
English. English is written in the code and is the key: `t('Add friend')`,
`t('Step {n}', { n })`, `plural(n, 'chat')`. Add the translation to
`src/locales/ru.ts` and `uk.ts`; the build fails without it. Never build a
sentence from pieces, other languages order and decline them differently; a
name stays as written, so put it where it needs no ending. Constants outside
components hold a `Key` and are translated when shown. Errors stay English in
the code and on the server; `errorText` translates them (`ruServer`,
`ukServer`; a test finds a server message without one). Texts from people,
goals included, are shown as written. The How it works video is in English.

**Tests.** `npm test` (Vitest, jsdom). Mock `fetch` with `mockFetch` from
`src/test/fetch.ts` and render the real app at a path with `renderApp` from
`src/test/renderApp.tsx`; do not mock React Query.

**Icons.** Edit the SVG in `web/scripts/make-icons.mjs` and run
`npm run icons`; commit the files in `web/public/`.

## Open product questions

- Points come only from the assistant; a goal added by hand (old ones, or through
  the API) stays at 0, stays
  out of the Rating, and points cannot be edited. Editing the title,
  description or deadline of a scored goal drops its points to 0.
- `GET /api/conversations/{id}/messages` does not say which goals a message
  created, so the "Achievement created" cards are gone after a reload.
