CREATE TABLE IF NOT EXISTS schedule_state (
  id TEXT PRIMARY KEY CHECK (id = 'active'),
  period_start TEXT NOT NULL CHECK (length(period_start) = 10),
  data TEXT NOT NULL CHECK (json_valid(data)),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  eid TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('employee', 'manager')),
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_expiry_idx ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS sessions_eid_idx ON sessions(eid);

CREATE TABLE IF NOT EXISTS login_attempts (
  ip_hash TEXT NOT NULL,
  bucket INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (ip_hash, bucket)
);
CREATE INDEX IF NOT EXISTS login_attempts_bucket_idx ON login_attempts(bucket);

CREATE TABLE IF NOT EXISTS schedule_revisions (
  revision_id INTEGER PRIMARY KEY AUTOINCREMENT,
  period_start TEXT NOT NULL,
  roster_json TEXT NOT NULL CHECK (json_valid(roster_json)),
  editor_eid TEXT NOT NULL,
  created_at TEXT NOT NULL
);
