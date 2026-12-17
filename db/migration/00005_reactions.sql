-- Other participants' reactions to an achievement: one per person, either a
-- big up or a poop. They never change points.

-- +goose Up
CREATE TABLE reactions (
    goal_id    uuid NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
    user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind       text NOT NULL CHECK (kind IN ('up', 'poop')),
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (goal_id, user_id)
);

-- +goose Down
DROP TABLE reactions;
