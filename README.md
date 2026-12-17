# TRANSFORMATOR

A mobile PWA where you talk with an AI coach and it turns the conversation into **goals**. Goals
carry **points** for a **Rating** of participants, and a goal can be **shared** as a read-only link.

| | |
|---|---|
| Frontend | React + TypeScript, Vite, Tailwind, TanStack Query, PWA (`web/`) |
| Backend | Go, standard `net/http`, pgx, sqlc, goose (`cmd/api`, `internal/`) |
| Database | PostgreSQL 18 |
| AI | Claude Sonnet 5.5 through the Anthropic Go SDK (`internal/ai`), tool calling with `create_goal`; a rule-based fake for tests and local runs without a key |
| Deploy | Railway (app + Postgres) at https://transformator.live; Terraform for GCP kept as an alternative (`terraform/`) |

This repo is the starting **layout**: every screen exists and works end to end against the API, so
the work from here is filling it out. Read [`docs/screens.md`](docs/screens.md) for the screens and
[`docs/api.md`](docs/api.md) for the API.

<p>
  <img src="docs/screenshots/04-chat-goal-created.png" width="200" alt="Chat creates a goal">
  <img src="docs/screenshots/05-goal-detail.png" width="200" alt="Goal">
</p>

## Run it locally

### Install once

| Tool | Version | macOS | Check |
|---|---|---|---|
| Go | 1.27+ | `brew install go` | `go version` |
| Node.js + npm | 26 | `brew install node` | `node -v` |
| Docker Desktop (or OrbStack / Colima) | any recent | `brew install --cask docker` | `docker compose version` |
| make, git | | Xcode CLT: `xcode-select --install` | |
| GitHub CLI *(for issues/PRs)* | | `brew install gh` then `gh auth login` | |
| gcloud *(only to deploy)* | | `brew install --cask google-cloud-sdk` | |

On Linux use your package manager; on Windows use WSL2. sqlc and Terraform need no install: sqlc runs
through `go tool sqlc` (pinned in `go.mod`), Terraform is downloaded into `bin/` by `make`.

### Start

```bash
git clone https://github.com/forzenson/transformator.git
cd transformator
cp .env.example .env      # local settings; the defaults work
make web-install          # npm ci in web/
make dev                  # Postgres in Docker + API on :8080 + web on :5173
```

Open http://localhost:5173 (if another app holds port 5173 on 127.0.0.1, stop it first; on a phone in the same network: `http://<your-ip>:5173`). Sign in with
any name (dev sign-in), start a chat and write **"I want to run a 10k by June"**: the fake AI (`AI_PROVIDER=fake`, the default)
creates the goal. Migrations run on start (`MIGRATE_ON_START=true` in `.env`).

Or run the parts separately: `make db`, `make api`, `make web`.

### Everyday commands

| Command | What |
|---|---|
| `make dev` | everything for local development |
| `make test` | Go unit tests + web tests |
| `make test-integration` | API tests against the local Postgres |
| `make lint` | `go vet` + ESLint + TypeScript |
| `make sqlc` | regenerate `internal/db` after changing `db/query/*.sql` or a migration |
| `make db-reset` | wipe the local database |
| `make build` / `make docker` | production binary / image (API + SPA in one) |
| `make help` | all targets |

### Settings (`.env`)

| Variable | Meaning |
|---|---|
| `DATABASE_URL` | Postgres connection string (compose exposes it on port 5433) |
| `PORT` | API port, default 8080 |
| `DEV_LOGIN_ENABLED` | password-less sign-in by name; for development only, keep it off in production |
| `GOOGLE_CLIENT_ID` | OAuth 2.0 web client id from Google Cloud Console; turns on "Sign in with Google" |
| `GARMIN_ENCRYPTION_KEY` | 64 hex characters (`openssl rand -hex 32`); encrypts participants' Garmin keys. Changing it makes saved keys unreadable |
| `GARMIN_API_URL` | Optional; the Garmin Personal API base URL (default `https://personal.connectapi.garmin.com`), for tests |
| `MIGRATE_ON_START` | apply migrations when the API starts |
| `TRANSLATE_GOALS` | one-off (#23): `dry` logs goals with Cyrillic put into English by Claude, `apply` also writes them (points, status and dates stay); remove it afterwards. It runs beside the server, so use it on a host that keeps one instance running with CPU (Railway); on Cloud Run set `--no-cpu-throttling --max-instances=1` for the run |
| `AI_PROVIDER` | `claude` (needs `ANTHROPIC_API_KEY`) or `fake` (default) |
| `ANTHROPIC_API_KEY` | Anthropic API key, for `AI_PROVIDER=claude` |
| `AI_MODEL` | Claude model; default `claude-sonnet-5-5` |
| `PUBLIC_BASE_URL` | origin used in share links; empty = the request's own origin |
| `STATIC_DIR` | serve the built SPA from here (set in the Docker image) |

## How it fits together

```
web (React PWA) ──/api──▶ Go API ──▶ Postgres
                             │
                             └──▶ ai.Provider (Claude via tool calling; fake in tests)
```

- The chat: `POST /api/conversations/{id}/messages` sends the conversation to the provider, which
  answers with text and the goals to create (`create_goal` tool); the API stores both.
- Sharing: `POST /api/shares` makes a random token; `/s/<token>` is a public read-only page until
  the owner revokes it.
- Database: `db/migration` (goose, embedded in the binary) and `db/query` → `internal/db` (sqlc).

## Project layout

```
cmd/api/            entry point (serve | migrate)
internal/httpapi/   handlers, auth, sharing
internal/ai/        Provider interface, Claude and fake providers, system prompt, create_goal schema
internal/db/        generated by sqlc: do not edit
internal/store/     Postgres pool + migrations
db/migration/       goose migrations
db/query/           SQL for sqlc
web/                the PWA (see docs/screens.md)
terraform/          GCP infrastructure (see terraform/README.md)
docs/               api.md, screens.md, screenshots
.github/workflows/  ci.yml (tests, lint, sqlc diff, terraform validate), deploy.yml
```

## Deploy

Production runs on **Railway**: project `transformator`, a Postgres service and the `app` service
built from the `Dockerfile`, at https://transformator.live. Variables are set on the `app` service in
Railway (`DATABASE_URL` from Postgres, `MIGRATE_ON_START=true`, `AI_PROVIDER=claude`,
`ANTHROPIC_API_KEY`, `GOOGLE_CLIENT_ID`, …); `railway up --service app` deploys the working tree.

The GCP setup in `terraform/` (Cloud Run, Cloud SQL, Secret Manager, keyless GitHub deploys) is an
unused alternative; it still configures the fake AI. Step by step: [`terraform/README.md`](terraform/README.md).

## Working with Claude Code

The repo is set up for [Claude Code](https://claude.com/claude-code):

- `CLAUDE.md` — project rules; `.claude/rules/engineering.md` — engineering rules.
- `.claude/settings.json` — when you open the repo and trust the folder, Claude Code offers to add
  our plugins: the [`dev-workflow`](https://github.com/yatsinaba/claude-dev-kit) kit (PRD → issues →
  implementer → reviewer → shipper agents, pre-push review, grilling), engineering skills,
  understand-anything, Go and TypeScript LSPs. Details: https://github.com/yatsinaba/claude-dev-kit.
- Tasks live in GitHub Issues. `/dev-workflow:prd` writes a PRD, `/dev-workflow:breakdown` turns it
  into issues.

## What's next (good first issues)

1. Goal steps / progress, reminders (push notifications from the PWA).
2. Sharing with specific people (not only by link).
3. Offline: cache goals in the service worker.
4. A public launch with Garmin needs the Garmin Connect Developer Program (the Personal API is for a person's own data).
