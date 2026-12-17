-- When Garmin refused the saved key (expired or deleted); cleared when a new
-- key is saved.

-- +goose Up
ALTER TABLE users ADD COLUMN garmin_key_rejected_at timestamptz;

-- +goose Down
ALTER TABLE users DROP COLUMN garmin_key_rejected_at;
