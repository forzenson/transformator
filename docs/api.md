# API

REST + JSON under `/api`. The SPA calls it on the same origin (in dev Vite
proxies `/api` to `localhost:8080`).

- Auth: `Authorization: Bearer <token>` on every endpoint except
  `GET /api/config`, `POST /api/auth/google`, `POST /api/auth/register`,
  `POST /api/auth/login` and `POST /api/auth/dev-login`.
- Errors: `{"error": {"code": "not_found", "message": "…"}}` with a matching
  HTTP status (`400 invalid|bad_json`, `401 unauthenticated`, `404 not_found`, `409 email_taken` (register),
  `503 unavailable` when the server lacks a setting or the AI coach is busy,
  `500 internal`).
- Ids are UUIDs, times RFC 3339, `target_date` is `YYYY-MM-DD` or `null`.

## Shapes

```ts
// The signed-in user's own profile. The Garmin key never comes back, only
// whether one is saved and its last four characters.
// Every profile field is optional; the coach reads them as data.
type User = {
  id: string; display_name: string; username: string; email: string
  avatar_url: string          // uploaded picture (/api/avatars/…) if any, else Google photo, else ''
  custom_avatar: boolean      // a picture was uploaded
  country: string; city: string; about: string
  height_cm: number | null; weight_kg: number | null; age: number | null
  sex: '' | 'male' | 'female' | 'other'
  goal_visibility: Visibility // what new goals start with
  garmin: { connected: boolean; last4: string; set_at: string | null; rejected: boolean }  // rejected: Garmin refused the key
  apple: { connected: boolean; set_at: string | null; last_data_at: string | null }  // the Apple Watch key
}
// Who else sees a goal with its proof: everyone, its owner's friends, or nobody.
// The points count in the Rating either way.
type Visibility = 'everyone' | 'friends' | 'me'
type Goal = {
  visibility: Visibility
  id: string; category: string  // '' when none
  title: string; description: string
  status: 'active' | 'done' | 'abandoned'; target_date: string | null  // one way: active → done or abandoned, then fixed, except an `expired` one
  points: number              // 0–100, set by the assistant; 0 for goals added by hand
  points_each: number         // what each person gets: points, or 1.5 times as many (rounded up) of a shared goal
  bonus: boolean              // points_each is the 1.5 times; false on shared goals done before it, which give half
  me_done: boolean            // the user / the other person has finished a shared goal; done once both have
  partner_done: boolean
  parted: boolean             // was shared until one of the two finished it alone; cannot be shared again
  owner: boolean              // false: someone else made it and the user is its partner
  partner: Person | null      // the other person of a shared goal
  completed_at: string | null // set when the goal is done
  check_in_until: string | null // past its target date: moves to abandoned then unless answered (null until that date is over everywhere on Earth and the hourly job has run)
  expired: boolean            // abandoned that way: can still be completed or extended
  from_chat: boolean          // created by the assistant
  steps: string[]             // the goal's steps, in order (the coach's first steps to start with)
  steps_done: boolean[]       // ticked steps, one entry per step
  created_at: string; updated_at: string
  proof?: Proof               // GET /api/goals/{id}: the user's (of a goal both did before each gave their own: that one)
  partner_proof?: Proof       // and the other person's
}
type Proof = { text: string; has_photo: boolean }  // photo at GET /api/goals/{id}/proof/photo?by={user id}
type Person = { id: string; display_name: string; avatar_url: string }  // what everyone signed in may see of someone else
type Friend = Person & { username: string; points: number }  // points earned in the Rating
// What someone is to the user: incoming = they asked, outgoing = the user asked,
// blocked = by the user, '' = cannot be asked (nobody can sign in to that account).
type Relation = '' | 'self' | 'none' | 'friend' | 'incoming' | 'outgoing' | 'blocked'
type GoalRequest = {          // a proposal to do a goal together, waiting for an answer
  id: string; kind: 'invite' | 'ask'  // from the goal's owner, or from the other person to them
  incoming: boolean           // made to the user, who accepts or declines it
  person: Person              // the other side
  goal: { id: string; title: string; category: string; visibility: Visibility; points: number; points_each: number; target_date: string | null }
  created_at: string
}
type Participant = {          // a row of the Rating; ties share a rank
  id: string; display_name: string; rank: number
  avatar_url: string          // as in User
  points: number              // sum of points of done goals
  completed: number; active: number  // scored goals only
}
type Achievement = {
  visibility: Visibility
  id: string; title: string; category: string; points: number
  status: 'active' | 'done'   // in progress or reached; abandoned goals leave the card
  target_date: string | null; completed_at: string | null
  reactions: { up: number; poop: number; mine: '' | 'up' | 'poop' }  // others' reactions; never change points
  proof: Proof | null         // this participant's; null until done, and for goals finished before proofs
  partner: Person | null      // who it is shared with
  bonus: boolean              // points are 1.5 times the goal's, for doing it together
  join: '' | 'open' | 'asked' | 'invited'  // may the viewer do it together with its owner, and where that stands
}
type Conversation = { id: string; title: string; created_at: string; deleted_at?: string } // deleted_at: set while in Recently deleted
// proposal: an assistant message that proposes a goal and asks whether to create it
type Message = { id: string; role: 'user' | 'assistant'; content: string; proposal: boolean; created_at: string }
```

## Endpoints

| Method | Path | Body | Answer |
|---|---|---|---|
| GET | `/api/config` | | `{google_client_id, dev_login_enabled}`: which sign-in methods are on |
| POST | `/api/auth/google` | `{credential}` (Google ID token) | `{token, user, new_user}` (`new_user`: this sign-in made the account); 401 if Google does not confirm it, 404 without `GOOGLE_CLIENT_ID`. One Google account is one user; email and photo follow Google, the name is the user's |
| POST | `/api/auth/register` | `{email, password, display_name}` | `{token, user, new_user}`; any non-empty password up to 72 bytes, no email check; 409 `email_taken` if a password account has this email (case ignored); a Google account with the same email is a separate user |
| POST | `/api/auth/login` | `{email, password}` | `{token, user, new_user}`; 401 "wrong email or password" for either mistake |
| POST | `/api/auth/dev-login` | `{display_name}` | `{token, user, new_user}` — only with `DEV_LOGIN_ENABLED=true`; creates a new user each time |
| GET | `/api/me` | | `User` |
| PATCH | `/api/me` | any of `display_name` (1–80), `username` (3–20 of a–z, 0–9, `_`; saved in lower case; 409 `username_taken`), `country` (≤80), `city` (≤80), `about` (≤500), `height_cm` (50–260), `weight_kg` (20–400), `age` (5–120), `sex`, `goal_visibility` | `User`; a field left out is kept, `null` clears a number. Web apps cached before `goal_visibility` still read and send `goals_public` (false: `me`, and it hides the goals there are, as it did for them) |
| PUT | `/api/me/avatar` | the picture's bytes (JPEG, PNG or WebP by content, ≤512 KB) | `User`; the web app uploads a 256×256 JPEG |
| DELETE | `/api/me/avatar` | | `User`; back to the Google photo |
| GET | `/api/avatars/{user_id}/{version}` | | the picture; no token (loaded by `<img>`), cached for good since the version changes with each upload |
| PUT | `/api/me/garmin` | `{api_key}` (16–512 printable ASCII, no spaces) | `User`; stored AES-GCM encrypted under `GARMIN_ENCRYPTION_KEY`; 503 without it |
| DELETE | `/api/me/garmin` | | `User` |
| PUT | `/api/me/apple` | `{time_zone}` (IANA; an unknown one counts as UTC) | `{user: User, key}`: a new Apple Watch key, replacing any earlier one; `key` is never shown again |
| DELETE | `/api/me/apple` | | `User`; the key stops working and its data is deleted |
| GET | `/api/me/apple` | | `{days: AppleDay[]}`: the last 28 days, newest first, as the coach gets them |
| POST | `/api/health/apple` | any of `steps`, `distance`, `exercise`, `energy` | the saved `AppleDay`; `Authorization: Bearer <Apple Watch key>`, not a session; see Apple Watch |
| GET | `/api/me/garmin/activity` | | `{from, to, activities: [...], daily_steps?: [...]}`: what the coach gets (activities of the last 4 weeks, steps of the last week; plain fields as Garmin names them); 404 without a key, 409 `garmin_rejected` when Garmin refused it, 502 when Garmin does not answer (remembered for 5 min), 503 when the server has no `GARMIN_ENCRYPTION_KEY` |
| GET | `/api/conversations` | | `{conversations: Conversation[]}` newest first |
| POST | `/api/conversations` | `{}` | `Conversation` (201) |
| DELETE | `/api/conversations/{id}` | | 204; moves the chat to Recently deleted: out of the list, its messages 404 and it takes none; 404 if not yours or already deleted |
| GET | `/api/conversations/deleted` | | `{conversations: Conversation[]}` in Recently deleted (with `deleted_at`), most recently deleted first; only the last 30 days |
| POST | `/api/conversations/{id}/restore` | | `Conversation`, back in the list with its messages; 404 if not in your Recently deleted (or deleted over 30 days ago) |
| DELETE | `/api/conversations/{id}/forever` | | 204; deletes a chat in Recently deleted with its messages for good, the goals created in it stay (`from_chat` stays true); 404 otherwise |
| GET | `/api/conversations/{id}/messages` | | `{messages: Message[]}` oldest first |
| POST | `/api/conversations/{id}/messages` | `{content, visibility?}` (of the goals this message creates; else the user's `goal_visibility`) | `{messages: [user, assistant], created_goals: Goal[]}` |
| GET | `/api/goals?category=` | | `{goals: Goal[]}` newest first; `category` matches ignoring case |
| POST | `/api/goals` | `{title, description?, target_date?, category?, visibility?}` | `Goal` (201), 0 points |
| GET | `/api/goals/{id}` | | `Goal`; for a partner whose shared goal became one of their own (`finish-alone`, `abandon`, a block, 14 days without the other's answer), the old id answers with that goal, under its new `id` |
| PATCH | `/api/goals/{id}` | any of `title, description, target_date, category, steps, steps_done` | `Goal`; `null` clears `target_date` and leaves the other fields as they are; `points` is not editable, and changing `title`, `description` or `target_date` drops them to 0 (steps and ticks keep them); `steps`: at most 10, each trimmed to 1–300 characters (the coach's are fitted to these limits when created), new steps start unticked unless `steps_done` comes along; `steps_done` needs one entry per step (400 with `steps`, 409 `steps_changed` against the stored steps); `base: {steps, steps_done}`, the steps an edit started from, makes it 409 `steps_changed` when they are no longer the stored ones; `tick: {step, text, done}`, sent alone, ticks one step (from 1) that still has this text, else 409 `steps_changed`; a partner may send only steps and ticks (403 `owner_only`); `status` is refused (400); 409 `not_active` for a done or abandoned goal; 409 `already_done` for all but steps and ticks once either person of a shared goal has finished it |
| POST | `/api/goals/{id}/complete` | multipart form: `text` (1–1000 chars, required), `photo` (optional JPEG/PNG/WebP, ≤ 1 MB), `done_on` (optional `YYYY-MM-DD`, from the day the goal was set to today, the default) | `Goal` with `proof`; active and `expired` goals only, else 409 `not_active`; 413 for a larger photo. A shared goal stays active, `me_done`, until the other person finishes it too; 409 `already_done` the second time. This and `extend` also take the old id of a goal that went on under a new one |
| PUT | `/api/goals/{id}/visibility` | `{visibility}` | `Goal`; who sees it, at any time; points stay; its owner only (403 `owner_only`) |
| POST | `/api/goals/{id}/extend` | `{target_date}`: today or later | `Goal`, active again, for half the points (rounded up); only for a goal past its target date, active (409 `not_due` before that) or `expired`; its owner only (403 `owner_only`); 409 `already_done` once either person has finished it, `not_active` for other finished goals |
| POST | `/api/goals/{id}/abandon` | | `Goal`; active goals only, else 409; no points; its owner only (403 `owner_only`), and it ends for the partner too, unless they have finished it: they get a done goal of their own with its plain points; 409 `already_done` when the owner has finished it |
| GET | `/api/goals/{id}/proof/photo` | | the photo, `?by=` one of the two people (the owner without it); for the goal's owner and partner, or once done for those who may see it in the Rating; else 404. Cached privately for an hour, so a viewer who already loaded it may still see it that long after the owner goes private |
| DELETE | `/api/goals/{id}` | | 204; 409 `shared` while it has a partner, unless abandoned |
| POST | `/api/goals/{id}/invite` | `{user_id}` | 204; the owner proposes an active goal without a partner to a friend; 404 for anyone else; 409 `already_requested`, `shared`, `parted` or `not_active` |
| POST | `/api/goals/{id}/join` | | 204; asks the owner of a goal in progress in the Rating to do it together; 404 when it is hidden, finished, one's own, has a partner or its owner is not a friend; 409 `already_requested` |
| POST | `/api/goals/{id}/leave` | | 204; the partner of an active goal steps out and its owner goes on alone; 409 `not_partner` for its owner, `not_active` when finished, `already_done` when the partner has finished it (see `finish-alone`); an owner who has finished gets it done with plain points |
| POST | `/api/goals/{id}/finish-alone` | | `Goal`, the user's (a new id for a partner), done with plain points; the user has finished an active shared goal and stops waiting; the other person goes on alone (an owner's partner with a goal of their own), and neither goal can be shared again (`parted`); 409 `not_done` before their proof |
| GET | `/api/goal-requests` | | `{requests: GoalRequest[]}` to and from the user, newest first; only between friends and about goals still open to a partner |
| POST | `/api/goal-requests/{id}/accept` | | `Goal`, now shared; only the side it was made to; the goal's other requests are dropped; 404 when it is no longer open |
| DELETE | `/api/goal-requests/{id}` | | 204; declines a request, or takes back one's own |
| GET | `/api/friends` | | `{friends, incoming, outgoing, blocked}`, each `Friend[]`, A–Z: friends, requests to and from the user, people the user blocked (`username` '' and 0 points for one who blocked the user too) |
| GET | `/api/people` | | `{people: {person: Person, relation}[]}`, A–Z: every participant the user may still add, `relation` `none`, `incoming` or `outgoing`; without friends, blocks either way and, unless there is an open request, accounts nobody can sign in to. No usernames |
| GET | `/api/users/{username}` | | `{person: Person, username, relation}`; exact match, any case, `@` allowed; 404 also when they blocked the user or cannot sign in |
| POST | `/api/friends` | `{user_id}` | 204; asks someone to be friends, or accepts when they have asked already; 404 as above, 409 `already_requested` or `blocked` (by the user) |
| POST | `/api/friends/{id}/accept` | | 204; accepts the request from that person; 404 when there is none |
| DELETE | `/api/friends/{id}` | | 204; ends a friendship, declines a request or takes back one's own; open goal requests between the two go too, goals they do together go on |
| PUT | `/api/blocks/{id}` | | 204; the two no longer see each other (Rating, goals, photos) nor can send requests; ends the friendship, goal requests, and goals in progress together (as with `finish-alone` when one has finished, else they go on as their owners'). Goals they finished together stay in both their My Goals as they were, with the other's name and proof. |
| DELETE | `/api/blocks/{id}` | | 204; they see each other again, and are not friends |
| GET | `/api/categories` | | `{categories: string[]}` the user's non-empty categories, A–Z |
| GET | `/api/rating` | | `{participants: Participant[]}` every user with a scored goal (points > 0), by points; people the user blocked, or who blocked them, are left out and their place stays empty; goals added by hand are not counted |
| GET | `/api/rating/{user_id}` | | `{participant, relation: Relation, achievements: Achievement[]}` scored goals in progress, then done ones newest first (only those the user may see, `can_see_goal`); 404 for a user with no scored goals, unless a friend (then `rank` is 0), and when either blocked the other |
| PUT | `/api/achievements/{goal_id}/reaction` | `{kind}`: `up`, `poop`, or `''` to take it back | `{up, poop, mine}`; one per person; 404 for your own (either person of a shared goal), one the user may not see, an abandoned one or one added by hand (taking back always works) |
| GET | `/healthz` | | `ok` when the database answers |

## Shared goals

A goal has its owner and at most one partner, who joins by an accepted
request. Both see it in My Goals, change and tick its steps and may finish it
each with their own proof; the title, description, date and category stay the
owner's, and nobody's once either has finished. When both have, the goal is done
and each gets 1.5 times the points, rounded up (25 → 38 and 38). Both cards in the
Rating show it, each with that person's proof, to those its `visibility` lets see
it; the points count either way. Someone who has finished may stop waiting
(`finish-alone`). Shared goals done before this gave each half of the points and
keep that.

## The chat

`POST /api/conversations/{id}/messages` stores the message, sends the whole
conversation to the AI provider (`internal/ai`), stores its reply and creates
the goals it proposed, with the category and points it chose.
A client sends the app's language in `Accept-Language` (`en`, `ru` or `uk`; the
first one counts, anything else is English): the coach writes the goals it
creates in it, and others see them in the language of whoever made them. A
standard category goes by its English name (`Sport`, `Health`…): the web app
and the coach send that, the server keeps what it is given, and the web app
knows the name in every language and shows its own. Error messages are in
English; the web app translates them.
With `AI_PROVIDER=claude` the coach (Claude Sonnet 5.5 by default) talks the
participant into a concrete, measurable, time-bound and realistic achievement,
proposes it (title, deadline, points, first steps) and asks, calling the
`propose_goal` tool so the reply is stored with `proposal: true` (not when the
same reply created a goal, was refused or has no text); its replies are Markdown (bold, numbered steps,
bullets). Only after a yes
does it create it through the `create_goal` tool with a category, 10–100
points and up to six steps (the description holds the goal itself); an unrealistic request gets a realistic counter-proposal instead. The
server checks every call (title, points range, date) and tells the model what
was wrong. With `AI_PROVIDER=fake` (tests, local runs without a key) a message
like "I want to …", "Goal: …" or "Хочу …" gets a proposal (`proposal: true`); "yes" (or "ok", "да",
"так") to it creates a goal worth 0 points with three steps (it checks nothing;
tests give it points), "no" drops it; anything else gets a follow-up question.

The coach also gets the participant's scored goals in progress (as data), so
it never creates one twice. A reply has 90 seconds; when the provider is rate-limited,
overloaded, unreachable or too slow the answer is `503` with code
`unavailable`, and the message is not stored (the client keeps the draft to
resend).

## Apple Watch

Apple has no web API for Health data, so the participant's iPhone sends it: a
Shortcut posts today's totals to `/api/health/apple` with a personal key. The
server stores only the key's SHA-256; the key can add data and nothing else.
The day is the participant's date in the time zone saved with the key; a later
run on the same day replaces its numbers, and a field left out keeps its value.
Each field is a number or text as Shortcuts writes it (`"8 432"`, `"5,3 km"`,
`"1 hr 5 min"`; several lines add up); without a unit distance is km, exercise
minutes and energy kcal. A line that is not an amount
in a known unit is refused (400), as is a request with nothing in it. Days older than 28 are
deleted. Shortcuts cannot read single workouts.

```ts
type AppleDay = { date: string; steps: number | null; distance_m: number | null; exercise_min: number | null; energy_kcal: number | null }
```

## Garmin

With a saved key the server reads the participant's data from the Garmin
Connect Personal API (`internal/garmin`; `GARMIN_API_URL` overrides the base
URL for tests): the key is exchanged for a JWT bearer token (cached in memory
until an hour before it expires), then activities of the last 28 days and
steps of the last 7 days are read and kept for 30 minutes per participant.
The coach gets them as data with each message; Garmin trouble never fails the
chat; a failed read is remembered for 5 minutes so a struggling Garmin does
not slow every message. A key the token exchange refuses (401) is marked
`rejected` until a new key is saved, and so is a key the server can no longer
read (sealed under another `GARMIN_ENCRYPTION_KEY`); a 403, a 5xx or a read
slower than the chat's 4 s is a passing error. Garmin publishes no response schema, so known fields are kept and,
failing those, a few plain fields with telling names.

Garmin intends the Personal API for a person's own data, not for commercial
apps serving many users; TRANSFORMATOR uses it for a closed, non-commercial
group. A public launch needs the Garmin Connect Developer Program instead.
