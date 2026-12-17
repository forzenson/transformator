-- Google accounts and personal profiles; a participant's Garmin key, encrypted.

-- +goose Up
ALTER TABLE users
    ADD COLUMN google_sub       text UNIQUE,
    ADD COLUMN email            text NOT NULL DEFAULT '',
    ADD COLUMN avatar_url       text NOT NULL DEFAULT '',
    ADD COLUMN city             text NOT NULL DEFAULT '' CHECK (length(city) <= 80),
    ADD COLUMN about            text NOT NULL DEFAULT '' CHECK (length(about) <= 500),
    -- AES-GCM ciphertext (nonce first) of the key; never sent back in full.
    ADD COLUMN garmin_key_enc   bytea,
    ADD COLUMN garmin_key_last4 text NOT NULL DEFAULT '',
    ADD COLUMN garmin_key_set_at timestamptz;

-- +goose Down
ALTER TABLE users
    DROP COLUMN garmin_key_set_at,
    DROP COLUMN garmin_key_last4,
    DROP COLUMN garmin_key_enc,
    DROP COLUMN about,
    DROP COLUMN city,
    DROP COLUMN avatar_url,
    DROP COLUMN email,
    DROP COLUMN google_sub;
