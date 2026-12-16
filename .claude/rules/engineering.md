# Engineering rules for Claude Code

Drop-in rules. Copy this file into your repo (as `CLAUDE.md`, or as `.claude/rules/engineering.md`
and import it from your `CLAUDE.md` with a line `@.claude/rules/engineering.md`). Each rule carries a
one-line why. Project-specific facts (commands, ports, layout) belong in your own `CLAUDE.md`, above
or below the import.

## Generated code: never edit by hand

Edit the source, then regenerate. CI should fail when generated files are stale (a `*-check` target
that regenerates and runs `git diff --exit-code`).

| Generated | Source | Regenerate |
|---|---|---|
| sqlc `*.sql.go` | `db/query/*.sql` + migrations | `make sqlc` |
| protobuf / gRPC / gateway stubs | `proto/**/*.proto` | `make proto` |
| OpenAPI clients / TS types (e.g. `web/src/api/schema.ts`) | the OpenAPI spec | `make openapi` (or `npm run gen:api`) |
| mocks | interfaces | `make mocks` (`go generate ./...`) |

Why: a hand edit is overwritten by the next regeneration, and the stale-check turns CI red for everyone.

## Before you change anything

- **Verify the premise, not only the fix.** Check that the claim behind a fix (in a comment, commit or
  issue) is true in the code before writing it down. Why: a correct mechanism argued from a false
  premise ships the false premise as documentation.
- **Write the failing test before believing the issue.** Watch it fail for the claimed reason. Why: an
  issue's diagnosis is a guess made without the code; the test answers more precisely, and a test
  written after the fix can never fail.
- **Verify live state after a resume.** A summary of earlier work is a snapshot: check `git log`, open
  PRs and CI before acting on anything it calls "pending". Why: parallel sessions move on.
- **Pin the latest stable version** of every tool, runtime and library, checked at the source (release
  pages, registry tags), not from memory. Why: habitual versions are often a year old.

## Git, worktrees, commits

- **One worktree per issue**, off the base branch (`main` unless the repo says otherwise); the main
  checkout stays on the base branch. Why: parallel sessions and agents never step on each other's files.
- **Never `git stash` in a multi-worktree repo.** Save `git diff --binary HEAD` to a patch file, or keep
  a `git stash create` sha. Why: the stash is shared by every worktree; another agent's `pop` takes yours.
- **A branch or PR you did not create in this session may belong to another session**: ask before
  touching it. Why: two sessions pushing one branch destroy each other's work.
- **Run a gate (tests, lint, build) in one command and commit in the next**, after reading its result.
  Why: a commit chained after a gate goes through even when the gate is red. (The `dev-workflow` plugin
  ships a hook that enforces this.)
- **Scan what is staged before committing**: `git add <paths>` by name, then
  `git diff --cached --stat | grep -E 'Bin |\| *[0-9]{4,}'`. Why: stray binaries and build outputs
  get committed blind; `.gitignore` every `cmd/<name>` build output.
- **Take a PR number from `gh pr create` output**, never guess it. Why: a guessed number can act on
  someone else's PR.
- **Rebase conflict: never `--theirs`/`--ours` on a whole file.** Start from one side's file, re-apply
  the other side's hunk, then `git diff origin/main -- <file>`. Why: in a rebase "theirs" is your whole
  commit's file and silently reverts what landed on main meanwhile.
- **Force-push only with `--force-with-lease=<branch>:<sha>`.** Why: a bare force overwrites commits
  you have not seen.
- **No "skip ci" wording anywhere in a commit message.** Why: CI providers match it anywhere and skip
  the run you need.

## Editing files

- **Before deleting a block by a text range, print what is between the markers.** Why: a range delete
  swallows whatever landed between them since you last looked.
- **When Edit keeps failing to match, re-read the file, or rewrite the whole file with Write.** Why:
  retrying a stale match wastes rounds and invites partial edits.
- **Patch code with backslashes or quotes through a file, not an inline heredoc.** Why: shell and
  Python string layers eat escapes and silently corrupt literals.
- **Format only the files you changed** (`gofmt -l <files>`, not a whole directory). Why: a
  directory-wide format sweeps unrelated drift into your diff.
- **Name the directory in every shell call** (absolute paths or `cd <dir> && ...`). Why: the working
  directory persists between calls in some harnesses and not in others; relative commands land in the wrong place.

## Shell pitfalls

- Never mask an exit code with a pipe (`cmd | tail`) or `>/dev/null 2>&1` on a step whose failure
  matters. Why: a failed rebase or test reads as success.
- `grep -c` exits 1 on zero matches and silently stops an `&&` chain.
- zsh: quote globs and URLs with `?`; an unmatched glob aborts the whole command.
- macOS has no `timeout`; bound runs with the tool's own flag (`go test -timeout`, `--testTimeout`).
- Hooks run under the system shell and grep (macOS: bash 3.2, BSD grep): avoid `\b`, `\s`, `-P` there.
- The Go build cache can grow by tens of GB; `go clean -cache` when the disk fills.

## Tests

- **Run every new integration test alone too** (`go test -count=1 -run '^TestX$' ./pkg/`). Why: on a
  shared database a test can pass in the suite only because an earlier test left the row it needs.
- **Compile and vet every build tag** (`go vet -tags integration ./...`). Why: a plain build does not
  compile tagged files, so a changed signature breaks only in CI.
- **Run the suite once, into a file, and read it by its FAIL lines**, not its tail. Run with `-race` if
  CI does. Why: two concurrent runs on one database produce false failures, and the tail hides the first error.
- **Test values that touch a shared database come from a wide random space**: never fixed, never one
  random byte, never the clock. Why: collisions make flakes that only show in CI or with `-count=2`.
- **A test must be able to fail.** If it is green before the fix, strengthen it until it is red. Why:
  a test with no moment it could fail proves nothing.
- **Mutation-check each new guard on logic where a miss is expensive**: remove it, watch its test fail,
  restore; confirm the mutation applied. Why: a guard whose removal moves no test is dead or untested.
- **Integration tests run on the same database major version as production.** Why: a pass on another
  version says nothing about CI.
- **Do not assert on fragments of user-facing copy** when the contract can be expressed structurally.
  Why: a comma fix breaks the test while behaviour is unchanged.

## Design and code

- **Fix the server contract, not the test.** When a test fails on a contract gap, fix the endpoint.
  Why: a test-side workaround hides the gap from every other caller.
- **Fix the whole class, including merged code.** A flagged defect class is evidence about the
  codebase: grep for the shape of the thing and fix every instance. Why: deferring siblings as
  "cosmetic" costs a new issue and PR within the hour.
- **Gate a class at its source**, where its surfaces are created, not at each render site. Why: a gate
  that only some surfaces consult is a wish.
- **Widening a gate turns on every side effect behind it**: list them first.
- **A delete's side effects share the delete's scope** and run on the ids the DELETE returned. Why: a
  narrower DELETE with a wider cleanup silently destroys other users' data.
- **When unsure whether to destroy data, don't.** Why: what stays is visible and fixable; what is
  destroyed disappears silently.
- **A new lock is a lock-order decision**: check its order against every transaction that touches the
  same tables, and re-prove every decision made on the stale read. Why: a visibility fix can become a deadlock.
- **No guards against nothing.** Before turning a review finding into guard + tests + mutants, ask who
  can actually cause it and what happens unguarded. Why: elaborate defences against impossible inputs
  cost more than the failure they prevent.
- **A library issue ships the library**: do not wire it into a downstream module that has its own
  issue. Why: the wiring drags that module's design questions into your PR.
- **External writes happen after the commit**, not inside the DB transaction. Why: an HTTP call or
  queue publish is not rolled back with the transaction.

## Review loop

- **Review every PR adversarially before the first push** (the `pre-push-review` skill and a fresh
  `reviewer` agent). Why: PRs reviewed only after the push take 5-7 rounds; reviewed before, about one.
- **A review agent gets an explicit READ-ONLY instruction**, and you check `git status` after it runs.
  Why: a full-tool agent asked to review will apply, commit and push its own findings.
- **A review whose agents failed is not a clean review.** Why: zero findings from a crashed run looks
  exactly like a pass.
- **Ship rule:** at least two rounds, the last with no MEDIUM or higher; fix real LOWs in the same PR.
  Late rounds with only new LOWs: fix the real ones, write latent ones down, one fresh round, ship.
  Why: "fix every LOW, then two more rounds" never converges.
- **Three rounds of new holes in the idea itself, or a fix that regresses the previous round's fix:
  stop and offer to narrow the change.** Why: heuristics never reach "no MEDIUM" by patching.
- **Finish in the issue.** Review leftovers are fixed in the same PR; a split into new issues is the
  user's call. Why: follow-up issues for leftovers pile up and never close.
- **A red PR on a file it does not touch: check the base branch's CI first**; before reporting any CI
  failure, check whether a newer run passed. Why: you will otherwise debug someone else's breakage or a
  failure that is already history.

## Communication

- After a merge or a long investigation, lead with the bottom line and the next action.
- Show a proposal in full (file:line, now -> after, why) before asking for approval.
- Never describe output you did not look at (a page you did not render, a log you did not read).
