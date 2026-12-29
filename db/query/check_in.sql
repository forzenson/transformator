-- A goal that is not past its date waits for nothing, whatever moved the date.
-- name: ClearCheckIns :exec
UPDATE goals SET check_in_at = NULL
WHERE status = 'active' AND check_in_at IS NOT NULL
  AND (target_date IS NULL OR target_date >= (now() AT TIME ZONE 'Etc/GMT+12')::date);

-- Active goals whose target date is over everywhere on Earth start waiting for
-- an answer. One in use right now is left for the next run: many rows locked in
-- no agreed order could deadlock with a block.
-- name: StartCheckIns :exec
UPDATE goals SET check_in_at = now() WHERE id IN (
    SELECT id FROM goals WHERE status = 'active' AND check_in_at IS NULL AND target_date < (now() AT TIME ZONE 'Etc/GMT+12')::date
    FOR UPDATE SKIP LOCKED);

-- name: ListUnanswered :many
SELECT id FROM goals WHERE status = 'active' AND check_in_at <= now() - interval '14 days' ORDER BY id;

-- name: LockUnanswered :one
SELECT * FROM goals WHERE id = $1 AND status = 'active' AND check_in_at <= now() - interval '14 days' FOR UPDATE;

-- name: ExpireGoal :exec
UPDATE goals SET status = 'abandoned', expired_at = now(), updated_at = now() WHERE id = $1 AND status = 'active';

-- "Need more time": a later date for a goal past its own, for half the points,
-- rounded up. Also brings back one that moved to Abandoned unanswered. Its
-- owner's to do, and not once either of the two has finished it.
-- name: ExtendGoal :execrows
UPDATE goals SET target_date = sqlc.arg(target_date)::date, points = (points + 1) / 2, status = 'active',
    check_in_at = NULL, expired_at = NULL, updated_at = now()
WHERE id = sqlc.arg(id) AND owner_id = sqlc.arg(owner_id) AND (status = 'active' OR expired_at IS NOT NULL)
  AND owner_done_at IS NULL AND partner_done_at IS NULL
  AND target_date < sqlc.arg(today)::date AND target_date < sqlc.arg(target_date)::date;
