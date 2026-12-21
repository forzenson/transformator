-- Which of a goal's steps the participant has ticked, by position; a missing
-- entry counts as not done.

-- +goose Up
ALTER TABLE goals ADD COLUMN steps_done boolean[] NOT NULL DEFAULT '{}';

-- +goose Down
ALTER TABLE goals DROP COLUMN steps_done;
