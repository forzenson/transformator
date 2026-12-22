-- A goal can be done by two: its owner and one partner. They share the steps
-- and the result, and each gets half of the points (rounded up).

-- +goose Up
ALTER TABLE goals ADD COLUMN partner_id uuid REFERENCES users(id) ON DELETE SET NULL,
    ADD CONSTRAINT goals_partner_is_another CHECK (partner_id <> owner_id);
CREATE INDEX goals_partner_id_idx ON goals (partner_id) WHERE partner_id IS NOT NULL;

-- A proposal to do a goal together, waiting for the other side: an 'invite'
-- from the goal's owner to user_id, or an 'ask' from user_id to the owner.
-- Accepting makes user_id the partner; declining or withdrawing deletes it.
CREATE TABLE goal_requests (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    goal_id    uuid NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
    user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind       text NOT NULL CHECK (kind IN ('invite', 'ask')),
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (goal_id, user_id)
);
CREATE INDEX goal_requests_user_id_idx ON goal_requests (user_id);

-- Who does a goal and the points each of them gets for it.
CREATE VIEW goal_members AS
SELECT id AS goal_id, owner_id AS user_id, status,
       (CASE WHEN partner_id IS NULL THEN points ELSE (points + 1) / 2 END)::int AS points
FROM goals
UNION ALL
SELECT id, partner_id, status, ((points + 1) / 2)::int FROM goals WHERE partner_id IS NOT NULL;

-- +goose Down
DROP VIEW goal_members;
DROP TABLE goal_requests;
ALTER TABLE goals DROP COLUMN partner_id;
