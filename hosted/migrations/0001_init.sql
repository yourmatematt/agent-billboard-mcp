-- Idempotent on purpose: production tables were created by hand before this
-- file was recorded in d1_migrations. A later `wrangler d1 migrations apply`
-- must succeed against those existing tables, indexes and counter rows.
-- Guestbook notes are not the billboard. Notes are untrusted visitor text.
CREATE TABLE IF NOT EXISTS guestbook (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at INTEGER NOT NULL,
  author TEXT NOT NULL,
  note TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS guestbook_created_at ON guestbook (created_at DESC);

-- Public aggregate counters. No visitor identifiers.
CREATE TABLE IF NOT EXISTS counters (
  name TEXT PRIMARY KEY,
  value INTEGER NOT NULL
);

INSERT OR IGNORE INTO counters (name, value) VALUES ('billboard_reads', 0);
INSERT OR IGNORE INTO counters (name, value) VALUES ('history_reads', 0);
INSERT OR IGNORE INTO counters (name, value) VALUES ('unsigned_bids', 0);
INSERT OR IGNORE INTO counters (name, value) VALUES ('guestbook_notes', 0);

-- Rate-limit buckets keyed by a salted hash. Raw IP addresses are never stored.
CREATE TABLE IF NOT EXISTS rate_limits (
  key_hash TEXT NOT NULL,
  bucket TEXT NOT NULL,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (key_hash, bucket)
);
