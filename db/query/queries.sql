-- name: CreateUser :one
INSERT INTO users (display_name) VALUES ($1) RETURNING *;

-- name: GetUser :one
SELECT * FROM users WHERE id = $1;

-- name: CreatePasswordUser :one
INSERT INTO users (display_name, email, password_hash)
VALUES (sqlc.arg(display_name), sqlc.arg(email), sqlc.arg(password_hash)) RETURNING *;

-- name: GetPasswordUserByEmail :one
SELECT * FROM users WHERE lower(email) = lower(sqlc.arg(email)) AND password_hash IS NOT NULL;

-- A Google account maps to one user; its email and picture follow Google,
-- the name stays whatever the user set.
-- name: UpsertGoogleUser :one
INSERT INTO users (google_sub, display_name, email, avatar_url)
VALUES (sqlc.arg(google_sub), sqlc.arg(display_name), sqlc.arg(email), sqlc.arg(avatar_url))
ON CONFLICT (google_sub) DO UPDATE SET email = EXCLUDED.email, avatar_url = EXCLUDED.avatar_url
RETURNING *;

-- Text fields change when given; the numbers change when their set_ flag is
-- true (null clears them).
-- name: UpdateProfile :one
UPDATE users SET
    display_name = coalesce(sqlc.narg(display_name), display_name),
    country      = coalesce(sqlc.narg(country), country),
    city         = coalesce(sqlc.narg(city), city),
    about        = coalesce(sqlc.narg(about), about),
    sex          = coalesce(sqlc.narg(sex), sex),
    goals_public = coalesce(sqlc.narg(goals_public), goals_public),
    height_cm    = CASE WHEN sqlc.arg(set_height)::bool THEN sqlc.narg(height_cm)::smallint ELSE height_cm END,
    weight_kg    = CASE WHEN sqlc.arg(set_weight)::bool THEN sqlc.narg(weight_kg)::smallint ELSE weight_kg END,
    age          = CASE WHEN sqlc.arg(set_age)::bool THEN sqlc.narg(age)::smallint ELSE age END
WHERE id = sqlc.arg(id)
RETURNING *;

-- name: PutAvatar :exec
INSERT INTO avatars (user_id, content_type, data) VALUES ($1, $2, $3)
ON CONFLICT (user_id) DO UPDATE SET content_type = EXCLUDED.content_type, data = EXCLUDED.data;

-- name: MarkAvatarSet :one
UPDATE users SET avatar_set_at = now() WHERE id = $1 RETURNING *;

-- name: DeleteAvatar :exec
DELETE FROM avatars WHERE user_id = $1;

-- name: MarkAvatarCleared :one
UPDATE users SET avatar_set_at = NULL WHERE id = $1 RETURNING *;

-- name: GetAvatar :one
SELECT a.content_type, a.data, u.avatar_set_at FROM avatars a JOIN users u ON u.id = a.user_id
WHERE a.user_id = $1;

-- name: SetGarminKey :one
UPDATE users SET garmin_key_enc = $2, garmin_key_last4 = $3, garmin_key_set_at = now(), garmin_key_rejected_at = NULL
WHERE id = $1 RETURNING *;

-- Only the key that was refused: a key saved meanwhile stays good.
-- name: MarkGarminKeyRejected :exec
UPDATE users SET garmin_key_rejected_at = now()
WHERE id = $1 AND garmin_key_enc = $2 AND garmin_key_rejected_at IS NULL;

-- name: ClearGarminKey :one
UPDATE users SET garmin_key_enc = NULL, garmin_key_last4 = '', garmin_key_set_at = NULL, garmin_key_rejected_at = NULL
WHERE id = $1 RETURNING *;

-- name: CreateSession :exec
INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3);

-- name: GetSessionUser :one
SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
WHERE s.token_hash = $1 AND s.expires_at > now();

-- name: CreateConversation :one
INSERT INTO conversations (owner_id, title) VALUES ($1, $2) RETURNING *;

-- name: ListConversations :many
SELECT * FROM conversations WHERE owner_id = $1 AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 100;

-- A chat in Recently deleted is not found here: it takes no messages.
-- name: GetConversation :one
SELECT * FROM conversations WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL;

-- Moves a chat to Recently deleted.
-- name: TrashConversation :execrows
UPDATE conversations SET deleted_at = now() WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL;

-- name: RestoreConversation :one
UPDATE conversations SET deleted_at = NULL
WHERE id = $1 AND owner_id = $2 AND deleted_at > now() - interval '30 days'
RETURNING *;

-- name: ListDeletedConversations :many
SELECT * FROM conversations
WHERE owner_id = $1 AND deleted_at > now() - interval '30 days'
ORDER BY deleted_at DESC LIMIT 100;

-- Deletes a chat in Recently deleted, with its messages, for good; goals
-- created from it stay.
-- name: DeleteConversationForever :execrows
DELETE FROM conversations WHERE id = $1 AND owner_id = $2 AND deleted_at IS NOT NULL;

-- Chats in Recently deleted for 30 days go for good, with their messages.
-- name: PurgeDeletedConversations :execrows
DELETE FROM conversations WHERE deleted_at <= now() - interval '30 days';

-- name: CreateMessage :one
INSERT INTO messages (conversation_id, role, content, proposal) VALUES ($1, $2, $3, $4) RETURNING *;

-- name: ListMessages :many
SELECT * FROM messages WHERE conversation_id = $1 ORDER BY created_at;

-- name: CreateGoal :one
INSERT INTO goals (owner_id, category, title, description, target_date, points, source_message_id, from_chat, steps)
VALUES ($1, $2, $3, $4, $5, $6, $7, $7::uuid IS NOT NULL, coalesce(sqlc.narg(steps)::text[], '{}')) RETURNING *;

-- name: ListGoals :many
SELECT * FROM goals
WHERE owner_id = $1
  AND (sqlc.narg(category)::text IS NULL OR lower(category) = lower(sqlc.narg(category)))
ORDER BY created_at DESC;

-- One spelling per category, ignoring case, as the filter does.
-- name: ListCategories :many
SELECT category FROM (
    SELECT DISTINCT ON (lower(category)) category FROM goals
    WHERE owner_id = $1 AND category <> ''
    ORDER BY lower(category), created_at
) c ORDER BY lower(category);

-- name: GetGoal :one
SELECT * FROM goals WHERE id = $1 AND owner_id = $2;

-- Changing what a scored goal asks for (title, description, deadline) drops
-- its points: they were given for the goal as the coach checked it. Steps are
-- the plan, not the goal: changing or ticking them keeps the points. New ticks
-- must match the number of steps the goal ends up with.
-- name: UpdateGoal :one
UPDATE goals SET
    points       = CASE WHEN
        coalesce(sqlc.narg(title)::text <> title, false) OR
        coalesce(sqlc.narg(description)::text <> description, false) OR
        (sqlc.arg(set_target_date)::bool AND sqlc.narg(target_date)::date IS DISTINCT FROM target_date)
        THEN 0 ELSE points END,
    title        = coalesce(sqlc.narg(title), title),
    description  = coalesce(sqlc.narg(description), description),
    category     = coalesce(sqlc.narg(category), category),
    target_date  = CASE WHEN sqlc.arg(set_target_date)::bool THEN sqlc.narg(target_date)::date ELSE target_date END,
    steps        = coalesce(sqlc.narg(steps)::text[], steps),
    steps_done   = coalesce(sqlc.narg(steps_done)::boolean[], CASE WHEN sqlc.narg(steps)::text[] IS NULL THEN steps_done ELSE '{}' END),
    updated_at   = now()
WHERE id = sqlc.arg(id) AND owner_id = sqlc.arg(owner_id) AND status = 'active'
  AND (sqlc.narg(steps_done)::boolean[] IS NULL OR
       cardinality(sqlc.narg(steps_done)::boolean[]) = cardinality(coalesce(sqlc.narg(steps)::text[], steps)))
RETURNING *;

-- Statuses move one way: active to done or to abandoned, and then stay.
-- name: CompleteGoal :one
UPDATE goals SET status = 'done', completed_at = now(), updated_at = now()
WHERE id = $1 AND owner_id = $2 AND status = 'active'
RETURNING *;

-- name: AbandonGoal :one
UPDATE goals SET status = 'abandoned', updated_at = now()
WHERE id = $1 AND owner_id = $2 AND status = 'active'
RETURNING *;

-- name: InsertProof :exec
INSERT INTO proofs (goal_id, text, photo, photo_type) VALUES ($1, $2, $3, $4);

-- The owner's own proof, for their goal.
-- name: GetProof :one
SELECT p.text, (p.photo IS NOT NULL)::bool AS has_photo FROM proofs p JOIN goals g ON g.id = p.goal_id
WHERE p.goal_id = $1 AND g.owner_id = $2;

-- A proof photo, for its owner or, when it shows in the Rating, anyone.
-- name: GetProofPhoto :one
SELECT p.photo, p.photo_type FROM proofs p
JOIN goals g ON g.id = p.goal_id JOIN users u ON u.id = g.owner_id
WHERE p.goal_id = sqlc.arg(goal_id) AND p.photo IS NOT NULL
  AND (g.owner_id = sqlc.arg(viewer) OR (u.goals_public AND g.status = 'done' AND g.points > 0));

-- name: DeleteGoal :execrows
DELETE FROM goals WHERE id = $1 AND owner_id = $2;

-- name: SetConversationTitleIfEmpty :exec
UPDATE conversations SET title = $2 WHERE id = $1 AND title = '';

-- Rating: every participant with a scored goal, by points earned on done goals.
-- Goals added by hand (0 points) stay private and do not count.
-- name: ListRating :many
SELECT u.id, u.display_name, u.avatar_url, u.avatar_set_at, u.goals_public,
       coalesce(sum(g.points) FILTER (WHERE g.status = 'done'), 0)::int AS points,
       count(*) FILTER (WHERE g.status = 'done')::int AS completed,
       count(*) FILTER (WHERE g.status = 'active')::int AS active
FROM users u JOIN goals g ON g.owner_id = u.id AND g.points > 0
GROUP BY u.id, u.display_name, u.avatar_url, u.avatar_set_at, u.goals_public
ORDER BY points DESC, completed DESC, u.display_name, u.id;

-- An achievement with its reaction counts and the viewer's own reaction.
-- name: ListAchievements :many
SELECT g.id, g.title, g.category, g.points, g.status, g.target_date, g.completed_at,
       coalesce(p.text, '')::text AS proof_text, coalesce(p.photo IS NOT NULL, false)::bool AS proof_photo,
       count(r.user_id) FILTER (WHERE r.kind = 'up')::int   AS ups,
       count(r.user_id) FILTER (WHERE r.kind = 'poop')::int AS poops,
       coalesce(max(r.kind) FILTER (WHERE r.user_id = sqlc.arg(viewer)), '')::text AS mine
FROM goals g LEFT JOIN reactions r ON r.goal_id = g.id LEFT JOIN proofs p ON p.goal_id = g.id
WHERE g.owner_id = sqlc.arg(owner_id) AND g.status IN ('active', 'done') AND g.points > 0
GROUP BY g.id, p.goal_id
ORDER BY g.status = 'done', g.completed_at DESC NULLS LAST, g.created_at DESC;

-- An achievement someone else may react to: scored, in progress or done
-- (not abandoned), not the reactor's own, and its owner shows their goals.
-- name: GetReactable :one
SELECT g.id FROM goals g JOIN users u ON u.id = g.owner_id
WHERE g.id = sqlc.arg(goal_id) AND g.status IN ('active', 'done') AND g.points > 0
  AND g.owner_id <> sqlc.arg(reactor) AND u.goals_public;

-- name: PutReaction :exec
INSERT INTO reactions (goal_id, user_id, kind) VALUES ($1, $2, $3)
ON CONFLICT (goal_id, user_id) DO UPDATE SET kind = EXCLUDED.kind, created_at = now();

-- name: DeleteReaction :exec
DELETE FROM reactions WHERE goal_id = $1 AND user_id = $2;

-- name: CountReactions :one
SELECT count(*) FILTER (WHERE kind = 'up')::int   AS ups,
       count(*) FILTER (WHERE kind = 'poop')::int AS poops,
       coalesce(max(kind) FILTER (WHERE user_id = sqlc.arg(viewer)), '')::text AS mine
FROM reactions WHERE goal_id = sqlc.arg(goal_id);

-- The participant's scored goals in progress, for the coach. A goal added or
-- retitled by hand has 0 points and is left out, so the coach may still
-- create a scored version of it.
-- name: ListOpenGoals :many
SELECT title, points, target_date FROM goals
WHERE owner_id = $1 AND status = 'active' AND points > 0
ORDER BY created_at DESC, id
LIMIT 50;

-- name: DeleteMessage :exec
DELETE FROM messages WHERE id = $1 AND conversation_id = $2;

-- Goals written before goals were kept in English (#23): any Cyrillic left.
-- name: ListGoalsToTranslate :many
SELECT id, owner_id, title, description, category FROM goals
WHERE title ~ '[\u0400-\u04FF]' OR description ~ '[\u0400-\u04FF]' OR category ~ '[\u0400-\u04FF]'
ORDER BY created_at;

-- Writes a translation, only if the goal is as it was read. Points, status
-- and dates stay.
-- name: TranslateGoal :execrows
UPDATE goals SET title = sqlc.arg(new_title), description = sqlc.arg(new_description),
    category = sqlc.arg(new_category), updated_at = now()
WHERE id = sqlc.arg(id) AND owner_id = sqlc.arg(owner_id)
  AND title = sqlc.arg(old_title) AND description = sqlc.arg(old_description) AND category = sqlc.arg(old_category);
