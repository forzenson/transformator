# API

REST + JSON under `/api`. The SPA calls it on the same origin (in dev Vite
proxies `/api` to `localhost:8080`).

- Auth: `Authorization: Bearer <token>` on every endpoint except
  `POST /api/auth/dev-login` and `GET /api/public/shares/{token}`.
- Errors: `{"error": {"code": "not_found", "message": "…"}}` with a matching
  HTTP status (`400 invalid|bad_json`, `401 unauthenticated`, `404 not_found`,
  `500 internal`).
- Ids are UUIDs, times RFC 3339, `target_date` is `YYYY-MM-DD` or `null`.

## Shapes

```ts
type User = { id: string; display_name: string }
type Goal = {
  id: string; folder_id: string | null; title: string; description: string
  status: 'active' | 'done' | 'archived'; target_date: string | null
  from_chat: boolean          // created by the assistant
  created_at: string; updated_at: string
}
type Folder = { id: string; name: string; goal_count: number; created_at: string }
type Conversation = { id: string; title: string; created_at: string }
type Message = { id: string; role: 'user' | 'assistant'; content: string; created_at: string }
```

## Endpoints

| Method | Path | Body | Answer |
|---|---|---|---|
| POST | `/api/auth/dev-login` | `{display_name}` | `{token, user}` — only with `DEV_LOGIN_ENABLED=true`; creates a new user each time |
| GET | `/api/me` | | `User` |
| GET | `/api/conversations` | | `{conversations: Conversation[]}` newest first |
| POST | `/api/conversations` | `{}` | `Conversation` (201) |
| GET | `/api/conversations/{id}/messages` | | `{messages: Message[]}` oldest first |
| POST | `/api/conversations/{id}/messages` | `{content}` | `{messages: [user, assistant], created_goals: Goal[]}` |
| GET | `/api/goals?folder_id=` | | `{goals: Goal[]}` newest first |
| POST | `/api/goals` | `{title, description?, target_date?, folder_id?}` | `Goal` (201) |
| GET | `/api/goals/{id}` | | `Goal` |
| PATCH | `/api/goals/{id}` | any of `title, description, status, target_date, folder_id` | `Goal`; `null` clears `target_date`/`folder_id` |
| DELETE | `/api/goals/{id}` | | 204 |
| GET | `/api/folders` | | `{folders: Folder[]}` by name |
| POST | `/api/folders` | `{name}` | `Folder` (201) |
| GET | `/api/folders/{id}` | | `{folder: Folder, goals: Goal[]}` |
| PATCH | `/api/folders/{id}` | `{name}` | `Folder` |
| DELETE | `/api/folders/{id}` | | 204; its goals stay, without a folder |
| POST | `/api/shares` | `{goal_id}` or `{folder_id}` | `{token, url}` (201); `url` = `PUBLIC_BASE_URL/s/<token>` |
| DELETE | `/api/shares/{token}` | | 204 (revoked) |
| GET | `/api/public/shares/{token}` | | `{kind:'goal', owner, goal}` or `{kind:'folder', owner, folder, goals}` |
| GET | `/healthz` | | `ok` when the database answers |

## The chat

`POST /api/conversations/{id}/messages` stores the message, sends the whole
conversation to the AI provider (`internal/ai`), stores its reply and creates
the goals it proposed — filed into a folder by name, created if missing.
With `AI_PROVIDER=fake` (the only one yet) a message like "I want to …",
"Goal: …" or "Хочу …" becomes a goal; anything else gets a follow-up question.
