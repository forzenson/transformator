-- A goal remembers that the coach created it even after its chat is deleted
-- (source_message_id is then set to NULL).

-- +goose Up
ALTER TABLE goals ADD COLUMN from_chat boolean NOT NULL DEFAULT false;
UPDATE goals SET from_chat = true WHERE source_message_id IS NOT NULL;

-- +goose Down
ALTER TABLE goals DROP COLUMN from_chat;
