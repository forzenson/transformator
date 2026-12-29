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
-- xmax is 0 only on a row this statement inserted.
RETURNING sqlc.embed(users), (xmax = 0)::boolean AS created;

-- Text fields change when given; the numbers change when their set_ flag is
-- true (null clears them).
-- name: UpdateProfile :one
UPDATE users SET
    display_name = coalesce(sqlc.narg(display_name), display_name),
    username     = coalesce(sqlc.narg(username), username),
    country      = coalesce(sqlc.narg(country), country),
    city         = coalesce(sqlc.narg(city), city),
    about        = coalesce(sqlc.narg(about), about),
    sex          = coalesce(sqlc.narg(sex), sex),
    goal_visibility = coalesce(sqlc.narg(goal_visibility), goal_visibility),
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

-- Without a visibility it gets what the owner chose for new goals (a trigger).
-- name: CreateGoal :one
INSERT INTO goals (owner_id, category, title, description, target_date, points, source_message_id, from_chat, steps, visibility)
VALUES ($1, $2, $3, $4, $5, $6, $7, $7::uuid IS NOT NULL, coalesce(sqlc.narg(steps)::text[], '{}'),
        sqlc.narg(visibility)::text) RETURNING *;

-- The owner may change who sees a goal at any time, a finished one too.
-- name: SetGoalVisibility :execrows
UPDATE goals SET visibility = sqlc.arg(visibility) WHERE id = sqlc.arg(id) AND owner_id = sqlc.arg(owner_id);

-- Hides every goal of the user's, those they do with someone too.
-- name: HideGoals :exec
UPDATE goals SET visibility = 'me' WHERE owner_id = sqlc.arg(user_id) OR partner_id = sqlc.arg(user_id);

-- The user's goals, their own and those they do with an owner, each with the
-- other person of a shared one.
-- name: ListGoals :many
SELECT sqlc.embed(g), o.id AS other_id, coalesce(o.display_name, '')::text AS other_name,
       coalesce(o.avatar_url, '')::text AS other_avatar_url, o.avatar_set_at AS other_avatar_set_at
FROM goals g LEFT JOIN users o ON o.id = CASE WHEN g.owner_id = sqlc.arg(user_id) THEN g.partner_id ELSE g.owner_id END
WHERE (g.owner_id = sqlc.arg(user_id) OR g.partner_id = sqlc.arg(user_id))
  AND (sqlc.narg(category)::text IS NULL OR lower(g.category) = lower(sqlc.narg(category)))
ORDER BY g.created_at DESC;

-- One spelling per category, ignoring case, as the filter does.
-- name: ListCategories :many
SELECT category FROM (
    SELECT DISTINCT ON (lower(category)) category FROM goals
    WHERE (owner_id = sqlc.arg(user_id) OR partner_id = sqlc.arg(user_id)) AND category <> ''
    ORDER BY lower(category), created_at
) c ORDER BY lower(category);

-- name: GetGoal :one
SELECT sqlc.embed(g), o.id AS other_id, coalesce(o.display_name, '')::text AS other_name,
       coalesce(o.avatar_url, '')::text AS other_avatar_url, o.avatar_set_at AS other_avatar_set_at
FROM goals g LEFT JOIN users o ON o.id = CASE WHEN g.owner_id = sqlc.arg(user_id) THEN g.partner_id ELSE g.owner_id END
WHERE g.id = sqlc.arg(id) AND (g.owner_id = sqlc.arg(user_id) OR g.partner_id = sqlc.arg(user_id));

-- The user's own copy of a goal they did with its owner until the two parted.
-- name: GetPartedCopy :one
SELECT id FROM goals WHERE parted_from = sqlc.arg(id)::uuid AND owner_id = sqlc.arg(user_id);

-- Changing what a scored goal asks for (title, description, deadline) drops
-- its points: they were given for the goal as the coach checked it. Steps are
-- the plan, not the goal: changing or ticking them keeps the points. New ticks
-- must match the number of steps the goal ends up with. A partner changes the
-- steps only. base_steps and base_done are the steps an edit started from: it
-- is refused when the other person changed them meanwhile. What the goal asks
-- for stays once either of the two has finished it.
-- name: UpdateGoal :execrows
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
    check_in_at  = CASE WHEN sqlc.arg(set_target_date)::bool AND sqlc.narg(target_date)::date IS DISTINCT FROM target_date
                        THEN NULL ELSE check_in_at END,
    updated_at   = now()
WHERE id = sqlc.arg(id) AND status = 'active'
  AND (owner_id = sqlc.arg(user_id) OR partner_id = sqlc.arg(user_id) AND
       sqlc.narg(title)::text IS NULL AND sqlc.narg(description)::text IS NULL AND
       sqlc.narg(category)::text IS NULL AND NOT sqlc.arg(set_target_date)::bool)
  AND (owner_done_at IS NULL AND partner_done_at IS NULL OR
       sqlc.narg(title)::text IS NULL AND sqlc.narg(description)::text IS NULL AND
       sqlc.narg(category)::text IS NULL AND NOT sqlc.arg(set_target_date)::bool)
  AND (sqlc.narg(steps_done)::boolean[] IS NULL OR
       cardinality(sqlc.narg(steps_done)::boolean[]) = cardinality(coalesce(sqlc.narg(steps)::text[], steps)))
  AND (sqlc.narg(base_steps)::text[] IS NULL OR sqlc.narg(base_steps)::text[] = steps)
  AND (sqlc.narg(base_done)::boolean[] IS NULL OR sqlc.narg(base_done)::boolean[] =
       ARRAY(SELECT coalesce(steps_done[i], false) FROM generate_subscripts(steps, 1) i ORDER BY i));

-- Ticks or unticks one step, leaving the others: two people may tick at once.
-- step counts from 1 and text is that step as the user saw it.
-- name: TickStep :execrows
UPDATE goals SET
    steps_done = ARRAY(SELECT CASE WHEN i = sqlc.arg(step)::int THEN sqlc.arg(done)::bool ELSE coalesce(steps_done[i], false) END
                       FROM generate_subscripts(steps, 1) i ORDER BY i),
    updated_at = now()
WHERE id = sqlc.arg(id) AND (owner_id = sqlc.arg(user_id) OR partner_id = sqlc.arg(user_id)) AND status = 'active'
  AND steps[sqlc.arg(step)::int] = sqlc.arg(text)::text;

-- Statuses move one way: active to done or to abandoned, and then stay. Only
-- a goal that moved to abandoned unanswered (expired_at) can still be finished.
-- The user has finished the goal. A shared one is done once both have; until
-- then the other person is asked anew.
-- name: CompleteGoal :execrows
UPDATE goals SET
    owner_done_at   = CASE WHEN owner_id = sqlc.arg(user_id) THEN sqlc.arg(done_at)::timestamptz ELSE owner_done_at END,
    partner_done_at = CASE WHEN partner_id = sqlc.arg(user_id) THEN sqlc.arg(done_at)::timestamptz ELSE partner_done_at END,
    status          = CASE WHEN partner_id IS NULL OR owner_done_at IS NOT NULL OR partner_done_at IS NOT NULL THEN 'done' ELSE 'active' END,
    completed_at    = CASE WHEN partner_id IS NULL OR owner_done_at IS NOT NULL OR partner_done_at IS NOT NULL
                           THEN greatest(sqlc.arg(done_at)::timestamptz, owner_done_at, partner_done_at) END,
    check_in_at     = NULL,
    expired_at      = NULL,
    updated_at      = now()
WHERE id = sqlc.arg(id) AND (status = 'active' OR expired_at IS NOT NULL)
  AND ((owner_id = sqlc.arg(user_id) AND owner_done_at IS NULL) OR (partner_id = sqlc.arg(user_id) AND partner_done_at IS NULL));

-- Only the owner may abandon a goal, and not one they have finished.
-- name: AbandonGoal :execrows
UPDATE goals SET status = 'abandoned', updated_at = now()
WHERE id = $1 AND owner_id = $2 AND status = 'active' AND owner_done_at IS NULL;

-- name: InsertProof :exec
INSERT INTO proofs (goal_id, user_id, text, photo, photo_type)
VALUES (sqlc.arg(goal_id), sqlc.arg(user_id)::uuid, sqlc.arg(text), sqlc.arg(photo), sqlc.arg(photo_type));

-- The proofs of a goal, for the people who do it. user_id is NULL on one from
-- before each of the two gave their own.
-- name: ListProofs :many
SELECT p.user_id, p.text, (p.photo IS NOT NULL)::bool AS has_photo FROM proofs p JOIN goals g ON g.id = p.goal_id
WHERE p.goal_id = sqlc.arg(goal_id) AND (g.owner_id = sqlc.arg(user_id) OR g.partner_id = sqlc.arg(user_id));

-- A proof photo, for the people who do the goal or, when it shows in the
-- Rating, those who may see the goal. by: whose it is; the owner's without it.
-- name: GetProofPhoto :one
SELECT p.photo, p.photo_type FROM proofs p
JOIN goals g ON g.id = p.goal_id
WHERE p.goal_id = sqlc.arg(goal_id) AND p.photo IS NOT NULL
  AND (p.user_id IS NULL OR p.user_id = coalesce(sqlc.narg(by)::uuid, g.owner_id))
  AND (g.owner_id = sqlc.arg(viewer) OR g.partner_id = sqlc.arg(viewer) OR
       (g.status = 'done' AND g.points > 0 AND can_see_goal(g.owner_id, g.partner_id, g.visibility, sqlc.arg(viewer))));

-- A goal two people did, or are doing, is not one person's to delete; once
-- abandoned, also unanswered, its owner may.
-- name: DeleteGoal :execrows
DELETE FROM goals WHERE id = $1 AND owner_id = $2 AND (partner_id IS NULL OR status = 'abandoned');

-- name: SetConversationTitleIfEmpty :exec
UPDATE conversations SET title = $2 WHERE id = $1 AND title = '';

-- Rating: every participant with a scored goal, by points earned on done goals.
-- Goals added by hand (0 points) stay private and do not count; a shared goal
-- counts for both, with the bonus for doing it together. hidden: the viewer and the
-- participant do not see each other; they still hold their place.
-- name: ListRating :many
SELECT u.id, u.display_name, u.avatar_url, u.avatar_set_at,
       is_blocked(u.id, sqlc.arg(viewer))::bool AS hidden,
       coalesce(sum(m.points) FILTER (WHERE m.status = 'done'), 0)::int AS points,
       count(*) FILTER (WHERE m.status = 'done')::int AS completed,
       count(*) FILTER (WHERE m.status = 'active')::int AS active
FROM users u JOIN goal_members m ON m.user_id = u.id AND m.points > 0
GROUP BY u.id, u.display_name, u.avatar_url, u.avatar_set_at
ORDER BY points DESC, completed DESC, u.display_name, u.id;

-- A participant's achievements, each with its reaction counts, the viewer's own
-- reaction, the person it is shared with and the viewer's request to share it.
-- Only the goals the viewer may see.
-- name: ListAchievements :many
SELECT g.id, g.title, g.category, m.points, m.bonus::bool AS bonus, g.status, g.target_date, g.completed_at, g.owner_id, g.visibility, g.parted,
       coalesce(p.text, '')::text AS proof_text, coalesce(p.photo IS NOT NULL, false)::bool AS proof_photo,
       (SELECT count(*) FROM reactions r WHERE r.goal_id = g.id AND r.kind = 'up')::int   AS ups,
       (SELECT count(*) FROM reactions r WHERE r.goal_id = g.id AND r.kind = 'poop')::int AS poops,
       coalesce((SELECT r.kind FROM reactions r WHERE r.goal_id = g.id AND r.user_id = sqlc.arg(viewer)), '')::text AS mine,
       o.id AS other_id, coalesce(o.display_name, '')::text AS other_name,
       coalesce(o.avatar_url, '')::text AS other_avatar_url, o.avatar_set_at AS other_avatar_set_at,
       coalesce((SELECT q.kind FROM goal_requests q WHERE q.goal_id = g.id AND q.user_id = sqlc.arg(viewer)), '')::text AS request
FROM goal_members m JOIN goals g ON g.id = m.goal_id
LEFT JOIN users o ON o.id = CASE WHEN g.owner_id = m.user_id THEN g.partner_id ELSE g.owner_id END
LEFT JOIN proofs p ON p.goal_id = g.id AND g.status = 'done' AND (p.user_id IS NULL OR p.user_id = m.user_id)
WHERE m.user_id = sqlc.arg(participant) AND m.status IN ('active', 'done') AND m.points > 0
  AND can_see_goal(g.owner_id, g.partner_id, g.visibility, sqlc.arg(viewer))
ORDER BY g.status = 'done', g.completed_at DESC NULLS LAST, g.created_at DESC;

-- An achievement someone else may react to: scored, in progress or done
-- (not abandoned), not the reactor's own, and visible to them.
-- name: GetReactable :one
SELECT g.id FROM goals g
WHERE g.id = sqlc.arg(goal_id) AND g.status IN ('active', 'done') AND g.points > 0
  AND g.owner_id <> sqlc.arg(reactor) AND g.partner_id IS DISTINCT FROM sqlc.arg(reactor)
  AND can_see_goal(g.owner_id, g.partner_id, g.visibility, sqlc.arg(reactor));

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

-- The participant's scored goals in progress, for the coach, with the points
-- they would get, and their own that expired unanswered: they can still be done or
-- get a new date. A goal added or retitled by hand has 0 points and is left
-- out, so the coach may still create a scored version of it.
-- name: ListOpenGoals :many
SELECT g.title, m.points, g.target_date, (g.expired_at IS NOT NULL)::bool AS expired FROM goal_members m JOIN goals g ON g.id = m.goal_id
WHERE m.user_id = sqlc.arg(user_id) AND (m.status = 'active' OR (g.expired_at IS NOT NULL AND g.owner_id = m.user_id)) AND m.done_at IS NULL AND m.points > 0
ORDER BY g.created_at DESC, g.id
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
