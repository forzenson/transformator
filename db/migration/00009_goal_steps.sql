-- The coach's first steps for a goal, apart from its description.

-- +goose Up
ALTER TABLE goals ADD COLUMN steps text[] NOT NULL DEFAULT '{}';

-- +goose Down
ALTER TABLE goals DROP COLUMN steps;
