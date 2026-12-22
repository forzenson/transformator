-- Everyone else who can sign in and see an invitation. Accounts from the dev
-- sign-in (a name, no way back in) count only while it is on.
-- name: ListPeople :many
SELECT id, display_name, avatar_url, avatar_set_at FROM users
WHERE id <> sqlc.arg(user_id) AND (google_sub IS NOT NULL OR password_hash IS NOT NULL OR sqlc.arg(dev_login)::bool)
ORDER BY lower(display_name), id LIMIT 1000;

-- An owner's invitation. No row: they already have a request about this goal.
-- name: InviteToGoal :execrows
INSERT INTO goal_requests (goal_id, user_id, kind)
SELECT g.id, u.id, 'invite' FROM goals g, users u
WHERE g.id = sqlc.arg(goal_id) AND g.owner_id = sqlc.arg(owner_id) AND g.status = 'active' AND g.partner_id IS NULL
  AND u.id = sqlc.arg(invitee) AND u.id <> g.owner_id
ON CONFLICT DO NOTHING;

-- Someone else's goal that the user may ask to join: they can see it in the
-- Rating, it is in progress, has no partner yet and its owner can sign in to
-- answer.
-- name: GetJoinable :one
SELECT g.id FROM goals g JOIN users u ON u.id = g.owner_id
WHERE g.id = sqlc.arg(goal_id) AND g.owner_id <> sqlc.arg(user_id) AND g.partner_id IS NULL
  AND g.status = 'active' AND g.points > 0 AND u.goals_public
  AND (u.google_sub IS NOT NULL OR u.password_hash IS NOT NULL OR sqlc.arg(dev_login)::bool);

-- name: AskToJoinGoal :execrows
INSERT INTO goal_requests (goal_id, user_id, kind) VALUES ($1, $2, 'ask') ON CONFLICT DO NOTHING;

-- Requests to and from the user about goals still open to a partner. One the
-- user sent leaves their list when the owner hides their goals.
-- name: ListGoalRequests :many
SELECT q.id, q.kind, q.created_at, g.id AS goal_id, g.owner_id, g.title, g.category, g.points, g.target_date,
       o.id AS other_id, o.display_name AS other_name, o.avatar_url AS other_avatar_url, o.avatar_set_at AS other_avatar_set_at
FROM goal_requests q JOIN goals g ON g.id = q.goal_id
JOIN users o ON o.id = CASE WHEN g.owner_id = sqlc.arg(user_id) THEN q.user_id ELSE g.owner_id END
WHERE (q.user_id = sqlc.arg(user_id) OR g.owner_id = sqlc.arg(user_id))
  AND g.status = 'active' AND g.partner_id IS NULL
  AND (g.owner_id = sqlc.arg(user_id) OR q.kind = 'invite' OR (o.goals_public AND g.points > 0))
ORDER BY q.created_at DESC, q.id;

-- Accepts a request made to the user. No row lock on the request: the goal's
-- row decides between two accepts, and the first then deletes both requests.
-- name: AcceptGoalRequest :one
UPDATE goals g SET partner_id = q.user_id, updated_at = now()
FROM goal_requests q
WHERE q.id = sqlc.arg(id) AND g.id = q.goal_id AND g.status = 'active' AND g.partner_id IS NULL
  AND ((q.kind = 'invite' AND q.user_id = sqlc.arg(user_id)) OR (q.kind = 'ask' AND g.owner_id = sqlc.arg(user_id)))
RETURNING g.id, q.user_id AS partner_id;

-- name: DeleteGoalRequests :exec
DELETE FROM goal_requests WHERE goal_id = $1;

-- Declines a request, or takes back one's own.
-- name: DeleteGoalRequest :execrows
DELETE FROM goal_requests q USING goals g
WHERE q.id = sqlc.arg(id) AND g.id = q.goal_id AND (q.user_id = sqlc.arg(user_id) OR g.owner_id = sqlc.arg(user_id));

-- The partner steps out; the goal goes on as its owner's alone. A request that
-- slipped in while they were accepting goes too.
-- name: LeaveGoal :execrows
WITH gone AS (
    DELETE FROM goal_requests q USING goals g
    WHERE g.id = sqlc.arg(id) AND q.goal_id = g.id AND g.partner_id = sqlc.arg(user_id)::uuid AND g.status = 'active'
)
UPDATE goals t SET partner_id = NULL, updated_at = now()
WHERE t.id = sqlc.arg(id) AND t.partner_id = sqlc.arg(user_id)::uuid AND t.status = 'active';
