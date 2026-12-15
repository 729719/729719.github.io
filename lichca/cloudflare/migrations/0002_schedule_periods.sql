CREATE TABLE IF NOT EXISTS schedule_periods (
  period_start TEXT PRIMARY KEY CHECK (length(period_start) = 10),
  data TEXT NOT NULL CHECK (json_valid(data)),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO schedule_periods (period_start, data, revision, updated_at)
SELECT period_start, data, revision, updated_at
FROM schedule_state
WHERE id = 'active';

CREATE INDEX IF NOT EXISTS schedule_periods_updated_idx ON schedule_periods(updated_at);
