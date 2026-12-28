-- Friends: found by username, both sides agree. Only friends do goals
-- together. A block hides two people from each other.

-- +goose Up
-- A made-up username to start with; people choose their own.
ALTER TABLE users ADD COLUMN username text NOT NULL
    DEFAULT 'user_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)
    CHECK (username ~ '^[a-z0-9_]{3,20}$');
CREATE UNIQUE INDEX users_username_idx ON users (username);

-- One row per pair: a request from requester_id until accepted_at is set.
CREATE TABLE friendships (
    requester_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    addressee_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at   timestamptz NOT NULL DEFAULT now(),
    accepted_at  timestamptz,
    PRIMARY KEY (requester_id, addressee_id),
    CHECK (requester_id <> addressee_id)
);
CREATE UNIQUE INDEX friendships_pair_idx
    ON friendships (least(requester_id, addressee_id), greatest(requester_id, addressee_id));
CREATE INDEX friendships_addressee_id_idx ON friendships (addressee_id);

CREATE TABLE blocks (
    blocker_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    blocked_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (blocker_id, blocked_id),
    CHECK (blocker_id <> blocked_id)
);
CREATE INDEX blocks_blocked_id_idx ON blocks (blocked_id);

-- Whether either of the two blocked the other.
CREATE FUNCTION is_blocked(a uuid, b uuid) RETURNS boolean LANGUAGE sql STABLE
RETURN EXISTS (SELECT 1 FROM blocks
    WHERE (blocker_id = a AND blocked_id = b) OR (blocker_id = b AND blocked_id = a));

CREATE FUNCTION are_friends(a uuid, b uuid) RETURNS boolean LANGUAGE sql STABLE
RETURN EXISTS (SELECT 1 FROM friendships
    WHERE accepted_at IS NOT NULL
      AND ((requester_id = a AND addressee_id = b) OR (requester_id = b AND addressee_id = a)))
    AND NOT is_blocked(a, b);

-- Those who already do, or did, a goal together agreed to that: they start as friends.
INSERT INTO friendships (requester_id, addressee_id, accepted_at)
SELECT DISTINCT least(owner_id, partner_id), greatest(owner_id, partner_id), now()
FROM goals WHERE partner_id IS NOT NULL;

-- +goose Down
DROP FUNCTION are_friends(uuid, uuid);
DROP FUNCTION is_blocked(uuid, uuid);
DROP TABLE blocks;
DROP TABLE friendships;
ALTER TABLE users DROP COLUMN username;
