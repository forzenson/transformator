-- +goose Up
-- A deleted chat waits in Recently deleted for 30 days; then it is purged.
ALTER TABLE conversations ADD COLUMN deleted_at timestamptz;
CREATE INDEX conversations_deleted_at_idx ON conversations (deleted_at) WHERE deleted_at IS NOT NULL;

-- +goose Down
DROP INDEX conversations_deleted_at_idx;
ALTER TABLE conversations DROP COLUMN deleted_at;
