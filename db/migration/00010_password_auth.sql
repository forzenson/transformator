-- Sign-in with an email and a password, beside Google. An email belongs to
-- one password account; Google accounts keep their own email apart.

-- +goose Up
ALTER TABLE users ADD COLUMN password_hash text;
CREATE UNIQUE INDEX users_password_email_idx ON users (lower(email)) WHERE password_hash IS NOT NULL;

-- +goose Down
DROP INDEX users_password_email_idx;
ALTER TABLE users DROP COLUMN password_hash;
