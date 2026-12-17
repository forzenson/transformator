-- One-way statuses: a goal goes from active to done (with proof) or to
-- abandoned, and then stays. Archived goals become abandoned.

-- +goose Up
ALTER TABLE goals DROP CONSTRAINT goals_status_check;
UPDATE goals SET status = 'abandoned' WHERE status = 'archived';
ALTER TABLE goals ADD CONSTRAINT goals_status_check CHECK (status IN ('active', 'done', 'abandoned'));

-- What the participant showed when they finished a goal: a text, maybe a photo.
CREATE TABLE proofs (
    goal_id    uuid PRIMARY KEY REFERENCES goals(id) ON DELETE CASCADE,
    text       text NOT NULL CHECK (length(text) BETWEEN 1 AND 1000),
    photo      bytea CHECK (octet_length(photo) BETWEEN 1 AND 1048576),
    photo_type text NOT NULL DEFAULT '' CHECK (photo_type IN ('', 'image/jpeg', 'image/png', 'image/webp')),
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((photo IS NULL) = (photo_type = ''))
);

-- +goose Down
DROP TABLE proofs;
ALTER TABLE goals DROP CONSTRAINT goals_status_check;
UPDATE goals SET status = 'archived' WHERE status = 'abandoned';
ALTER TABLE goals ADD CONSTRAINT goals_status_check CHECK (status IN ('active', 'done', 'archived'));
