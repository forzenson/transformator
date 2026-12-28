-- Who sees a goal: everyone, the owner's friends, or only those who do it.
-- Points count in the Rating either way.

-- +goose Up
ALTER TABLE goals ADD COLUMN visibility text NOT NULL DEFAULT 'everyone'
    CHECK (visibility IN ('everyone', 'friends', 'me'));
-- What a new goal starts with.
ALTER TABLE users ADD COLUMN goal_visibility text NOT NULL DEFAULT 'everyone'
    CHECK (goal_visibility IN ('everyone', 'friends', 'me'));

-- These replace the one switch for all goals. goals_public stays, unused, for
-- the version still running while this one is deployed.
UPDATE users SET goal_visibility = 'me' WHERE NOT goals_public;
UPDATE goals g SET visibility = 'me' FROM users u
WHERE u.id IN (g.owner_id, g.partner_id) AND NOT u.goals_public;

-- Whether viewer may see a goal. The people who do it always may; someone
-- blocked by, or blocking, either of them never.
CREATE FUNCTION can_see_goal(owner uuid, partner uuid, visibility text, viewer uuid) RETURNS boolean LANGUAGE sql STABLE
RETURN viewer = owner OR coalesce(viewer = partner, false) OR (
    NOT is_blocked(owner, viewer) AND NOT is_blocked(partner, viewer)
    AND (visibility = 'everyone' OR (visibility = 'friends' AND are_friends(owner, viewer))));

-- +goose Down
DROP FUNCTION can_see_goal(uuid, uuid, text, uuid);
ALTER TABLE users DROP COLUMN goal_visibility;
ALTER TABLE goals DROP COLUMN visibility;
