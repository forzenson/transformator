-- More about the participant (all optional), an uploaded avatar, and whether
-- their achievements are visible to others.

-- +goose Up
ALTER TABLE users
    ADD COLUMN country       text NOT NULL DEFAULT '' CHECK (length(country) <= 80),
    ADD COLUMN height_cm     smallint CHECK (height_cm BETWEEN 50 AND 260),
    ADD COLUMN weight_kg     smallint CHECK (weight_kg BETWEEN 20 AND 400),
    ADD COLUMN age           smallint CHECK (age BETWEEN 5 AND 120),
    ADD COLUMN sex           text NOT NULL DEFAULT '' CHECK (sex IN ('', 'male', 'female', 'other')),
    -- false: others see points and rank, but no achievement titles.
    ADD COLUMN goals_public  boolean NOT NULL DEFAULT true,
    -- When an uploaded picture replaced the Google photo (avatar_url).
    ADD COLUMN avatar_set_at timestamptz;

-- Pictures live apart from users, so loading a user never loads one.
CREATE TABLE avatars (
    user_id      uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    content_type text NOT NULL CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp')),
    data         bytea NOT NULL CHECK (octet_length(data) BETWEEN 1 AND 524288)
);

-- +goose Down
DROP TABLE avatars;
ALTER TABLE users
    DROP COLUMN avatar_set_at,
    DROP COLUMN goals_public,
    DROP COLUMN sex,
    DROP COLUMN age,
    DROP COLUMN weight_kg,
    DROP COLUMN height_cm,
    DROP COLUMN country;
