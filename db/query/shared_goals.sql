-- An owner's invitation to a friend. No row: they already have a request about this goal.
-- name: InviteToGoal :execrows
INSERT INTO goal_requests (goal_id, user_id, kind)
SELECT g.id, u.id, 'invite' FROM goals g, users u
WHERE g.id = sqlc.arg(goal_id) AND g.owner_id = sqlc.arg(owner_id) AND g.status = 'active' AND g.partner_id IS NULL AND NOT g.parted
  AND u.id = sqlc.arg(invitee) AND are_friends(g.owner_id, u.id)
ON CONFLICT DO NOTHING;

-- A friend's goal that the user may ask to join: they can see it in the
-- Rating, it is in progress and has no partner yet.
-- name: GetJoinable :one
SELECT g.id FROM goals g
WHERE g.id = sqlc.arg(goal_id) AND g.owner_id <> sqlc.arg(user_id) AND g.partner_id IS NULL
  AND g.status = 'active' AND NOT g.parted AND g.points > 0
  AND are_friends(g.owner_id, sqlc.arg(user_id)) AND can_see_goal(g.owner_id, g.partner_id, g.visibility, sqlc.arg(user_id));

-- name: AskToJoinGoal :execrows
INSERT INTO goal_requests (goal_id, user_id, kind) VALUES ($1, $2, 'ask') ON CONFLICT DO NOTHING;

-- Requests between the user and their friends about goals still open to a
-- partner. One the user sent leaves their list when the owner hides the goal.
-- name: ListGoalRequests :many
SELECT q.id, q.kind, q.created_at, g.id AS goal_id, g.owner_id, g.title, g.category, g.points, g.target_date, g.visibility,
       o.id AS other_id, o.display_name AS other_name, o.avatar_url AS other_avatar_url, o.avatar_set_at AS other_avatar_set_at
FROM goal_requests q JOIN goals g ON g.id = q.goal_id
JOIN users o ON o.id = CASE WHEN g.owner_id = sqlc.arg(user_id) THEN q.user_id ELSE g.owner_id END
WHERE (q.user_id = sqlc.arg(user_id) OR g.owner_id = sqlc.arg(user_id))
  AND g.status = 'active' AND g.partner_id IS NULL AND NOT g.parted AND are_friends(g.owner_id, q.user_id)
  AND (g.owner_id = sqlc.arg(user_id) OR q.kind = 'invite'
       OR (g.points > 0 AND can_see_goal(g.owner_id, g.partner_id, g.visibility, sqlc.arg(user_id))))
ORDER BY q.created_at DESC, q.id;

-- The two people a request is about.
-- name: GetGoalRequestPair :one
SELECT g.owner_id, q.user_id FROM goal_requests q JOIN goals g ON g.id = q.goal_id WHERE q.id = $1;

-- Accepts a request made to the user. No row lock on the request: the goal's
-- row decides between two accepts, and the first then deletes both requests.
-- The wait for an answer past the target date starts anew for two.
-- name: AcceptGoalRequest :one
UPDATE goals g SET partner_id = q.user_id, check_in_at = NULL, updated_at = now()
FROM goal_requests q
WHERE q.id = sqlc.arg(id) AND g.id = q.goal_id AND g.status = 'active' AND g.partner_id IS NULL
  AND NOT g.parted AND are_friends(g.owner_id, q.user_id)
  AND ((q.kind = 'invite' AND q.user_id = sqlc.arg(user_id)) OR (q.kind = 'ask' AND g.owner_id = sqlc.arg(user_id)))
RETURNING g.id, q.user_id AS partner_id;

-- name: DeleteGoalRequests :exec
DELETE FROM goal_requests WHERE goal_id = $1;

-- Declines a request, or takes back one's own.
-- name: DeleteGoalRequest :execrows
DELETE FROM goal_requests q USING goals g
WHERE q.id = sqlc.arg(id) AND g.id = q.goal_id AND (q.user_id = sqlc.arg(user_id) OR g.owner_id = sqlc.arg(user_id));

-- The partner, who has not finished, steps out; the goal goes on as its
-- owner's alone, and is done if they have finished it. A request that slipped
-- in while they were accepting goes too.
-- name: LeaveGoal :execrows
WITH gone AS (
    DELETE FROM goal_requests q USING goals g
    WHERE g.id = sqlc.arg(id) AND q.goal_id = g.id AND g.partner_id = sqlc.arg(user_id)::uuid AND g.status = 'active'
)
UPDATE goals t SET partner_id = NULL, updated_at = now(), completed_at = owner_done_at,
    status = CASE WHEN owner_done_at IS NULL THEN 'active' ELSE 'done' END
WHERE t.id = sqlc.arg(id) AND t.partner_id = sqlc.arg(user_id)::uuid AND t.status = 'active' AND t.partner_done_at IS NULL;

-- A goal in progress of the user's, theirs or as a partner, locked.
-- name: LockGoal :one
SELECT * FROM goals
WHERE id = sqlc.arg(id) AND status = 'active' AND (owner_id = sqlc.arg(user_id) OR partner_id = sqlc.arg(user_id))
FOR UPDATE;

-- The partner's own goal when the two part after one of them has finished:
-- done if that was the partner, else still to do. It is seen by no more people
-- than the shared one or the partner's other goals.
-- name: CopyGoalForPartner :one
INSERT INTO goals (owner_id, category, title, description, target_date, points, from_chat, steps, steps_done, created_at,
                   status, completed_at, owner_done_at, parted, parted_from, visibility)
SELECT u.id, g.category, g.title, g.description, g.target_date, g.points, g.from_chat, g.steps, g.steps_done, g.created_at,
       CASE WHEN g.partner_done_at IS NULL THEN 'active' ELSE 'done' END, g.partner_done_at, g.partner_done_at, true, g.id,
       CASE WHEN 'me' IN (g.visibility, u.goal_visibility) THEN 'me'
            WHEN 'friends' IN (g.visibility, u.goal_visibility) THEN 'friends' ELSE 'everyone' END
FROM goals g JOIN users u ON u.id = g.partner_id WHERE g.id = $1
RETURNING id;

-- name: MoveProof :exec
UPDATE proofs SET goal_id = sqlc.arg(new_goal) WHERE goal_id = sqlc.arg(goal_id) AND user_id = sqlc.arg(user_id)::uuid;

-- The goal is its owner's alone again, and done if they have finished it.
-- name: EndPartnership :exec
UPDATE goals SET partner_id = NULL, partner_done_at = NULL, updated_at = now(), completed_at = owner_done_at,
    parted = parted OR owner_done_at IS NOT NULL OR partner_done_at IS NOT NULL,
    status = CASE WHEN owner_done_at IS NULL THEN status ELSE 'done' END
WHERE id = $1;
