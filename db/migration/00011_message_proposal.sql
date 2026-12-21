-- +goose Up
-- An assistant message that proposes a goal and asks whether to create it;
-- the app offers Yes / No buttons under it.
ALTER TABLE messages ADD COLUMN proposal boolean NOT NULL DEFAULT false;

-- +goose Down
ALTER TABLE messages DROP COLUMN proposal;
