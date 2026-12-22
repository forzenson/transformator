-- Apple Watch data, sent by a Shortcut on the participant's iPhone with a
-- personal key. Only the key's hash is stored.

-- +goose Up
ALTER TABLE users
    ADD COLUMN apple_key_hash bytea UNIQUE,
    ADD COLUMN apple_key_set_at timestamptz,
    ADD COLUMN apple_data_at timestamptz,
    ADD COLUMN apple_time_zone text NOT NULL DEFAULT '';

-- One day's totals; a number the Shortcut does not send stays null.
CREATE TABLE apple_health_days (
    user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    day          date NOT NULL,
    steps        integer,
    distance_m   integer,
    exercise_min integer,
    energy_kcal  integer,
    updated_at   timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, day)
);

-- +goose Down
DROP TABLE apple_health_days;
ALTER TABLE users DROP COLUMN apple_key_hash, DROP COLUMN apple_key_set_at,
    DROP COLUMN apple_data_at, DROP COLUMN apple_time_zone;
