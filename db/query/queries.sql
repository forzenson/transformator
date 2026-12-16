-- name: CreateUser :one
INSERT INTO users (display_name) VALUES ($1) RETURNING *;

-- name: GetUser :one
SELECT * FROM users WHERE id = $1;

-- name: CreateSession :exec
INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3);

-- name: GetSessionUser :one
SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
WHERE s.token_hash = $1 AND s.expires_at > now();

-- name: CreateConversation :one
INSERT INTO conversations (owner_id, title) VALUES ($1, $2) RETURNING *;

-- name: ListConversations :many
SELECT * FROM conversations WHERE owner_id = $1 ORDER BY created_at DESC LIMIT 100;

-- name: GetConversation :one
SELECT * FROM conversations WHERE id = $1 AND owner_id = $2;

-- name: CreateMessage :one
INSERT INTO messages (conversation_id, role, content) VALUES ($1, $2, $3) RETURNING *;

-- name: ListMessages :many
SELECT * FROM messages WHERE conversation_id = $1 ORDER BY created_at;

-- name: CreateGoal :one
INSERT INTO goals (owner_id, folder_id, title, description, target_date, source_message_id)
VALUES ($1, $2, $3, $4, $5, $6) RETURNING *;

-- name: ListGoals :many
SELECT * FROM goals
WHERE owner_id = $1
  AND (sqlc.narg(folder_id)::uuid IS NULL OR folder_id = sqlc.narg(folder_id))
ORDER BY created_at DESC;

-- name: GetGoal :one
SELECT * FROM goals WHERE id = $1 AND owner_id = $2;

-- name: UpdateGoal :one
UPDATE goals SET
    title       = coalesce(sqlc.narg(title), title),
    description = coalesce(sqlc.narg(description), description),
    status      = coalesce(sqlc.narg(status), status),
    target_date = CASE WHEN sqlc.arg(set_target_date)::bool THEN sqlc.narg(target_date)::date ELSE target_date END,
    folder_id   = CASE WHEN sqlc.arg(set_folder_id)::bool THEN sqlc.narg(folder_id)::uuid ELSE folder_id END,
    updated_at  = now()
WHERE id = sqlc.arg(id) AND owner_id = sqlc.arg(owner_id)
RETURNING *;

-- name: DeleteGoal :execrows
DELETE FROM goals WHERE id = $1 AND owner_id = $2;

-- name: CreateFolder :one
INSERT INTO folders (owner_id, name) VALUES ($1, $2) RETURNING *;

-- name: ListFolders :many
SELECT f.*, (SELECT count(*) FROM goals g WHERE g.folder_id = f.id)::int AS goal_count
FROM folders f WHERE f.owner_id = $1 ORDER BY f.name;

-- name: GetFolder :one
SELECT * FROM folders WHERE id = $1 AND owner_id = $2;

-- name: RenameFolder :one
UPDATE folders SET name = $3 WHERE id = $1 AND owner_id = $2 RETURNING *;

-- name: DeleteFolder :execrows
DELETE FROM folders WHERE id = $1 AND owner_id = $2;

-- name: CreateShare :one
INSERT INTO shares (token, owner_id, goal_id, folder_id) VALUES ($1, $2, $3, $4) RETURNING *;

-- name: RevokeShare :execrows
UPDATE shares SET revoked_at = now() WHERE token = $1 AND owner_id = $2 AND revoked_at IS NULL;

-- name: GetActiveShare :one
SELECT * FROM shares WHERE token = $1 AND revoked_at IS NULL;

-- name: GetGoalByID :one
SELECT * FROM goals WHERE id = $1;

-- name: GetFolderByID :one
SELECT * FROM folders WHERE id = $1;

-- name: ListGoalsInFolder :many
SELECT * FROM goals WHERE folder_id = $1 ORDER BY created_at DESC;

-- name: GetFolderByName :one
SELECT * FROM folders WHERE owner_id = $1 AND lower(name) = lower(sqlc.arg(name)) ORDER BY created_at LIMIT 1;

-- name: SetConversationTitleIfEmpty :exec
UPDATE conversations SET title = $2 WHERE id = $1 AND title = '';

-- name: CountGoalsInFolder :one
SELECT count(*)::int FROM goals WHERE folder_id = $1;
