CREATE TABLE IF NOT EXISTS donation_orders (
  reference TEXT PRIMARY KEY,
  amount INTEGER NOT NULL CHECK (amount >= 1000),
  display_name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('pending', 'paid', 'expired')),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  paid_at INTEGER,
  sepay_transaction_id TEXT UNIQUE
);

CREATE INDEX IF NOT EXISTS idx_donation_orders_status_expiry
  ON donation_orders (status, expires_at);

CREATE TABLE IF NOT EXISTS sepay_transactions (
  transaction_id TEXT PRIMARY KEY,
  reference TEXT NOT NULL,
  amount INTEGER NOT NULL,
  received_at INTEGER NOT NULL
);
