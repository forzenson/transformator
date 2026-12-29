-- A goal past its target date waits for "How did it go?"; with no answer for
-- 14 days it moves to Abandoned by itself, and can come back from there.

-- +goose Up
-- check_in_at: since when the goal waits for the answer. Not the target date:
-- goals long overdue get their 14 days too. expired_at: when it moved to
-- Abandoned unanswered; NULL on goals people abandoned themselves.
ALTER TABLE goals ADD COLUMN check_in_at timestamptz, ADD COLUMN expired_at timestamptz;

-- +goose Down
ALTER TABLE goals DROP COLUMN check_in_at, DROP COLUMN expired_at;
