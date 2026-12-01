ALTER TABLE command_journal ADD COLUMN actor_party TEXT NOT NULL DEFAULT '';
ALTER TABLE command_journal ADD COLUMN submitted_at INTEGER NOT NULL DEFAULT 0;
ALTER TABLE command_journal ADD COLUMN command_mac TEXT;
ALTER TABLE command_journal ADD COLUMN result_mac TEXT;
ALTER TABLE sessions ADD COLUMN signature TEXT;
CREATE INDEX IF NOT EXISTS command_actor_created ON command_journal(actor_party,created);
