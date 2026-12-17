-- Folders become a category on the goal itself; goals carry points for the
-- Rating, earned when the goal is done.

-- +goose Up
ALTER TABLE goals
    ADD COLUMN category     text NOT NULL DEFAULT '' CHECK (length(category) <= 60),
    ADD COLUMN points       int  NOT NULL DEFAULT 0 CHECK (points BETWEEN 0 AND 100),
    ADD COLUMN completed_at timestamptz;

UPDATE goals g SET category = btrim(left(f.name, 60)) FROM folders f WHERE g.folder_id = f.id;
UPDATE goals SET completed_at = updated_at WHERE status = 'done';

-- Folder links have nothing left to show.
DELETE FROM shares WHERE folder_id IS NOT NULL;
ALTER TABLE shares DROP CONSTRAINT shares_check;
ALTER TABLE shares DROP COLUMN folder_id;
ALTER TABLE shares ALTER COLUMN goal_id SET NOT NULL;

DROP INDEX goals_folder_id_idx;
ALTER TABLE goals DROP COLUMN folder_id;
DROP TABLE folders;

CREATE INDEX goals_completed_idx ON goals (owner_id) WHERE status = 'done';

-- +goose Down
DROP INDEX goals_completed_idx;
CREATE TABLE folders (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id   uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name       text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX folders_owner_id_idx ON folders (owner_id);
ALTER TABLE goals ADD COLUMN folder_id uuid REFERENCES folders (id) ON DELETE SET NULL;
CREATE INDEX goals_folder_id_idx ON goals (folder_id);
ALTER TABLE shares ALTER COLUMN goal_id DROP NOT NULL;
ALTER TABLE shares ADD COLUMN folder_id uuid REFERENCES folders (id) ON DELETE CASCADE;
ALTER TABLE shares ADD CONSTRAINT shares_check CHECK ((goal_id IS NULL) <> (folder_id IS NULL));
-- Categories go back to being folders; deleted folder links stay gone.
INSERT INTO folders (owner_id, name)
SELECT DISTINCT owner_id, category FROM goals WHERE category <> '';
UPDATE goals g SET folder_id = f.id FROM folders f WHERE f.owner_id = g.owner_id AND f.name = g.category;
ALTER TABLE goals DROP COLUMN completed_at, DROP COLUMN points, DROP COLUMN category;
