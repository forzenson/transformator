-- name: GetUserByUsername :one
SELECT * FROM users WHERE username = lower(sqlc.arg(username)::text);

-- What the person is to the viewer. hidden: they blocked the viewer.
-- name: GetRelation :one
SELECT (CASE
        WHEN EXISTS (SELECT 1 FROM blocks b WHERE b.blocker_id = sqlc.arg(viewer) AND b.blocked_id = sqlc.arg(person)) THEN 'blocked'
        WHEN are_friends(sqlc.arg(viewer), sqlc.arg(person)) THEN 'friend'
        WHEN EXISTS (SELECT 1 FROM friendships f WHERE f.requester_id = sqlc.arg(viewer) AND f.addressee_id = sqlc.arg(person)) THEN 'outgoing'
        WHEN EXISTS (SELECT 1 FROM friendships f WHERE f.requester_id = sqlc.arg(person) AND f.addressee_id = sqlc.arg(viewer)) THEN 'incoming'
        ELSE 'none' END)::text AS relation,
    EXISTS (SELECT 1 FROM blocks b WHERE b.blocker_id = sqlc.arg(person) AND b.blocked_id = sqlc.arg(viewer))::bool AS hidden;

-- The user's friends and friend requests either way, A to Z, with the points
-- each has earned.
-- name: ListFriendships :many
SELECT u.id, u.username, u.display_name, u.avatar_url, u.avatar_set_at,
       (f.accepted_at IS NOT NULL)::bool AS accepted, (f.requester_id = sqlc.arg(user_id))::bool AS mine,
       coalesce((SELECT sum(m.points) FROM goal_members m WHERE m.user_id = u.id AND m.status = 'done'), 0)::int AS points
FROM friendships f
JOIN users u ON u.id = CASE WHEN f.requester_id = sqlc.arg(user_id) THEN f.addressee_id ELSE f.requester_id END
WHERE sqlc.arg(user_id) IN (f.requester_id, f.addressee_id) AND NOT is_blocked(f.requester_id, f.addressee_id)
ORDER BY lower(u.display_name), u.id;

-- Someone who blocked the user too stays a name: no username, no points.
-- name: ListBlocked :many
SELECT u.id, (CASE WHEN back.blocker_id IS NULL THEN u.username ELSE '' END)::text AS username, u.display_name, u.avatar_url, u.avatar_set_at,
       coalesce((SELECT sum(m.points) FROM goal_members m
                 WHERE m.user_id = u.id AND m.status = 'done' AND back.blocker_id IS NULL), 0)::int AS points
FROM blocks b JOIN users u ON u.id = b.blocked_id
LEFT JOIN blocks back ON back.blocker_id = b.blocked_id AND back.blocked_id = b.blocker_id
WHERE b.blocker_id = sqlc.arg(user_id)
ORDER BY lower(u.display_name), u.id;

-- Held until the transaction ends. What makes two people friends or partners
-- waits for a block between them, and the other way round: neither would see
-- the other's uncommitted rows. Taken before any row lock.
-- name: LockPair :exec
SELECT pg_advisory_xact_lock(hashtextextended(least(a, b)::text || greatest(a, b)::text, 0))
FROM (SELECT sqlc.arg(a)::uuid AS a, sqlc.arg(b)::uuid AS b) pair;

-- No row: there is already a request between the two, or they are friends,
-- or one blocked the other.
-- name: AskToBeFriends :execrows
INSERT INTO friendships (requester_id, addressee_id)
SELECT sqlc.arg(requester_id)::uuid, sqlc.arg(addressee_id)::uuid
WHERE NOT is_blocked(sqlc.arg(requester_id), sqlc.arg(addressee_id)) ON CONFLICT DO NOTHING;

-- Accepts the request requester made to the user.
-- name: AcceptFriend :execrows
UPDATE friendships SET accepted_at = now()
WHERE requester_id = sqlc.arg(requester) AND addressee_id = sqlc.arg(user_id) AND accepted_at IS NULL
  AND NOT is_blocked(requester_id, addressee_id);

-- Ends a friendship, declines a request or takes back one's own.
-- name: DeleteFriendship :execrows
DELETE FROM friendships
WHERE (requester_id = sqlc.arg(user_id) AND addressee_id = sqlc.arg(person))
   OR (requester_id = sqlc.arg(person) AND addressee_id = sqlc.arg(user_id));

-- name: BlockUser :exec
INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2) ON CONFLICT DO NOTHING;

-- name: UnblockUser :exec
DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2;

-- Open proposals between two people to do a goal together.
-- name: DeleteGoalRequestsBetween :exec
DELETE FROM goal_requests q USING goals g
WHERE g.id = q.goal_id
  AND ((g.owner_id = sqlc.arg(user_id) AND q.user_id = sqlc.arg(person)) OR
       (g.owner_id = sqlc.arg(person) AND q.user_id = sqlc.arg(user_id)));

-- The goals the two share that are in progress or can come back, locked, always in the same order.
-- name: LockSharedGoals :many
SELECT * FROM goals
WHERE (status = 'active' OR expired_at IS NOT NULL)
  AND ((owner_id = sqlc.arg(user_id) AND partner_id = sqlc.arg(person)::uuid) OR
       (owner_id = sqlc.arg(person)::uuid AND partner_id = sqlc.arg(user_id)))
ORDER BY id FOR UPDATE;

-- Everyone the user may still add, A to Z: not themselves, not a friend, no
-- block either way, and able to sign in and answer (any_account: all can).
-- Someone with an open request, either way, is always in the list with it.
-- name: ListPeople :many
SELECT u.id, u.display_name, u.avatar_url, u.avatar_set_at,
       (CASE WHEN f.requester_id IS NULL THEN 'none'
             WHEN f.requester_id = sqlc.arg(user_id) THEN 'outgoing'
             ELSE 'incoming' END)::text AS relation
FROM users u
LEFT JOIN friendships f ON (f.requester_id = sqlc.arg(user_id) AND f.addressee_id = u.id)
                        OR (f.requester_id = u.id AND f.addressee_id = sqlc.arg(user_id))
WHERE u.id <> sqlc.arg(user_id) AND f.accepted_at IS NULL AND NOT is_blocked(u.id, sqlc.arg(user_id))
  AND (u.google_sub IS NOT NULL OR u.password_hash IS NOT NULL OR sqlc.arg(any_account)::bool
       OR f.requester_id IS NOT NULL)
ORDER BY lower(u.display_name), u.id;
