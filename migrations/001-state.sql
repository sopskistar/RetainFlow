CREATE TABLE IF NOT EXISTS sessions (
 id_hash TEXT PRIMARY KEY, role TEXT NOT NULL, user_id TEXT NOT NULL,
 party TEXT NOT NULL, expires INTEGER NOT NULL, created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS login_attempts (at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS command_journal (
 operation_key TEXT PRIMARY KEY, digest TEXT NOT NULL, intent_json TEXT NOT NULL,
 command_json TEXT, begin_offset TEXT, status TEXT NOT NULL,
 result_json TEXT, error_json TEXT, lease_owner TEXT, lease_until INTEGER NOT NULL DEFAULT 0,
 created INTEGER NOT NULL, updated INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS evidence (
 id TEXT PRIMARY KEY, contract_id TEXT NOT NULL, client_party TEXT NOT NULL,
 contractor_party TEXT NOT NULL, uploader_party TEXT NOT NULL, sha256 TEXT NOT NULL,
 mime TEXT NOT NULL, content BLOB NOT NULL, created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS operational_audit (
 id INTEGER PRIMARY KEY AUTOINCREMENT, payload_json TEXT NOT NULL,
 previous_hash TEXT NOT NULL, entry_hash TEXT NOT NULL, created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires);
