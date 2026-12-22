-- name: SetAppleKey :one
UPDATE users SET apple_key_hash = $2, apple_key_set_at = now(), apple_time_zone = $3
WHERE id = $1 RETURNING *;

-- name: ClearAppleKey :one
UPDATE users SET apple_key_hash = NULL, apple_key_set_at = NULL, apple_data_at = NULL, apple_time_zone = ''
WHERE id = $1 RETURNING *;

-- name: DeleteAppleDays :exec
DELETE FROM apple_health_days WHERE user_id = $1;

-- The key names its owner, and may do nothing but add their data. The row
-- stays locked, so removing the key waits for a day being saved.
-- name: GetUserByAppleKey :one
SELECT * FROM users WHERE apple_key_hash = $1 FOR UPDATE;

-- name: MarkAppleData :exec
UPDATE users SET apple_data_at = now() WHERE id = $1;

-- A later run on the same day replaces its totals.
-- name: PutAppleDay :exec
INSERT INTO apple_health_days (user_id, day, steps, distance_m, exercise_min, energy_kcal)
VALUES ($1, $2, $3, $4, $5, $6)
ON CONFLICT (user_id, day) DO UPDATE SET
    steps        = coalesce(EXCLUDED.steps, apple_health_days.steps),
    distance_m   = coalesce(EXCLUDED.distance_m, apple_health_days.distance_m),
    exercise_min = coalesce(EXCLUDED.exercise_min, apple_health_days.exercise_min),
    energy_kcal  = coalesce(EXCLUDED.energy_kcal, apple_health_days.energy_kcal),
    updated_at   = now();

-- name: DeleteOldAppleDays :exec
DELETE FROM apple_health_days WHERE user_id = $1 AND day < $2;

-- name: ListAppleDays :many
SELECT * FROM apple_health_days WHERE user_id = $1 AND day >= $2 ORDER BY day DESC;
