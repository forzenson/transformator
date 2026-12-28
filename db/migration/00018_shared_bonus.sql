-- A goal done together gives each of the two 1.5 times its points, once both
-- have finished it, each with their own proof.

-- +goose Up
-- When each of the two finished; the goal is done once both have. On the
-- goal's own row, so finishing, editing and leaving decide by one lock.
ALTER TABLE goals ADD COLUMN owner_done_at timestamptz, ADD COLUMN partner_done_at timestamptz,
    -- Shared goals done before this keep what they gave: half to each.
    ADD COLUMN split_points boolean NOT NULL DEFAULT false,
    -- The two parted after one had finished. Both go on with it alone for
    -- good: shared again, it would give the one who finished its points twice.
    ADD COLUMN parted boolean NOT NULL DEFAULT false,
    -- The shared goal a partner's own copy was made from then.
    ADD COLUMN parted_from uuid REFERENCES goals(id) ON DELETE SET NULL;
CREATE INDEX goals_parted_from_idx ON goals (parted_from) WHERE parted_from IS NOT NULL;
UPDATE goals SET split_points = true WHERE partner_id IS NOT NULL AND status = 'done';

-- Whose proof it is; NULL: of a shared goal from before, for both.
ALTER TABLE proofs DROP CONSTRAINT proofs_pkey, ADD COLUMN user_id uuid REFERENCES users(id) ON DELETE CASCADE;
UPDATE proofs p SET user_id = g.owner_id FROM goals g WHERE g.id = p.goal_id AND g.partner_id IS NULL;
CREATE UNIQUE INDEX proofs_goal_id_user_id_idx ON proofs (goal_id, user_id) NULLS NOT DISTINCT;

CREATE OR REPLACE VIEW goal_members AS
SELECT id AS goal_id, owner_id AS user_id, status,
       (CASE WHEN partner_id IS NULL THEN points WHEN split_points THEN (points + 1) / 2 ELSE (points * 3 + 1) / 2 END)::int AS points,
       (partner_id IS NOT NULL AND NOT split_points AND points > 0) AS bonus, owner_done_at AS done_at
FROM goals
UNION ALL
SELECT id, partner_id, status,
       (CASE WHEN split_points THEN (points + 1) / 2 ELSE (points * 3 + 1) / 2 END)::int,
       NOT split_points AND points > 0, partner_done_at
FROM goals WHERE partner_id IS NOT NULL;

-- +goose Down
DROP VIEW goal_members;
CREATE VIEW goal_members AS
SELECT id AS goal_id, owner_id AS user_id, status,
       (CASE WHEN partner_id IS NULL THEN points ELSE (points + 1) / 2 END)::int AS points
FROM goals
UNION ALL
SELECT id, partner_id, status, ((points + 1) / 2)::int FROM goals WHERE partner_id IS NOT NULL;
DELETE FROM proofs p USING goals g WHERE g.id = p.goal_id AND g.status = 'active';
-- One proof per goal: the owner's, if they gave one.
DELETE FROM proofs p USING (
    SELECT DISTINCT ON (q.goal_id) q.goal_id, q.user_id FROM proofs q JOIN goals g ON g.id = q.goal_id
    ORDER BY q.goal_id, q.user_id = g.owner_id DESC NULLS LAST
) keep WHERE keep.goal_id = p.goal_id AND p.user_id IS DISTINCT FROM keep.user_id;
DROP INDEX proofs_goal_id_user_id_idx;
ALTER TABLE proofs DROP COLUMN user_id, ADD PRIMARY KEY (goal_id);
ALTER TABLE goals DROP COLUMN owner_done_at, DROP COLUMN partner_done_at, DROP COLUMN split_points,
    DROP COLUMN parted, DROP COLUMN parted_from;
